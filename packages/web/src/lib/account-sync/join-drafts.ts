/**
 * Joins two states of one draft that began at the same one (join-text.ts), as the values the
 * account keeps: the words by what each side wrote and took away, everything else by who changed
 * it, this side first.
 *
 * A DRAFT IS KNOWN BY ITS ID. A message takes the one it was written in along, and so does emptying
 * the box: what is written then has another id, and can say the same words again. It is never
 * compared with the draft before it, or those words would go with that one.
 *
 * Two kinds are not joined, and this side's stays: the create-organization form and a reply's form
 * answers. Their fields are values, and two halves of a value make none.
 */
import {
  holdsMessage,
  idAfter,
  joinText,
  joinUnknown,
  withoutMessage,
  type JoinedText,
} from "@prismshadow/penguin-server/api";
import { randomHex } from "../random-id";

export type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const fieldsOf = (value: unknown): Fields => (isFields(value) ? value : {});
export const textOf = (box: unknown): string => {
  const { text } = fieldsOf(box);
  return typeof text === "string" ? text : "";
};

/** A value as one text, however its fields are ordered; an empty field counts as none. */
const contentOf = (value: unknown): string =>
  JSON.stringify(value ?? null, (_name, field: unknown) =>
    isFields(field)
      ? Object.fromEntries(
          Object.entries(field)
            .filter(([, inner]) => inner !== undefined && inner !== "")
            .sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : field,
  );
export const isSame = (a: unknown, b: unknown): boolean => contentOf(a) === contentOf(b);

/** Names that either side added and none took away. */
function joinNames(was: unknown, theirs: unknown, mine: unknown): unknown[] {
  const names = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  const [t, m] = [names(theirs), names(mine)];
  const gone = names(was).filter((name) => !t.includes(name) || !m.includes(name));
  return [...new Set([...t, ...m])].filter((name) => !gone.includes(name));
}

/** Whether the words of the message that `mark` stands for are out of the stored draft already. */
const isGone = (stored: unknown, mark: unknown): boolean => {
  const { sentAt, text } = fieldsOf(stored);
  return text === "" && sentAt === fieldsOf(mark).sentAt;
};

/** What is left of the draft `id` after a message, or a draft that nobody has named yet. */
export const nextId = (id: unknown): string =>
  typeof id === "string" ? idAfter(id) : randomHex(16);

/** Whether `now` was begun since, and is not `was` or what a message left of it. */
const isAnother = (was: Fields, now: Fields): boolean =>
  was.id !== undefined && now.id !== undefined && ![was.id, nextId(was.id)].includes(now.id);

/** Whether the message that was going out of `was` has left `theirs`, in which another one can have written. */
export function hasLeft({ id, sending }: Fields, theirs: Fields): boolean {
  if (textOf(sending) === "" || theirs.id === id) return false;
  // Its name tells. Another name still can stand for both drafts, joined before the message went.
  return theirs.id === nextId(id) || !holdsMessage(textOf(theirs), textOf(sending));
}

/** `stored`, the draft that the message of `was` went out of, without that one: it is another draft. */
export const restOf = (was: Fields, stored: Fields): Fields => ({
  ...stored,
  id: nextId(was.id),
  text: withoutMessage(textOf(stored), textOf(was.sending)).text,
  sending: undefined,
});

/**
 * What is stored, without the message that has just left `mine`: another window can have written on
 * behind it, and hears by the draft's new name that the message went.
 */
function withoutSent(was: Fields, theirs: Fields, mine: Fields): Fields {
  const isGone = textOf(was.sending) !== "" && mine.sending === undefined && isAnother(was, mine);
  return isGone && theirs.id === was.id ? restOf(was, theirs) : theirs;
}

/** The words of a box, by what both sides did since `was`. */
function joinWords(was: Fields | undefined, theirs: Fields, mine: Fields): JoinedText {
  if (was === undefined) return joinUnknown(textOf(theirs), textOf(mine));
  // Its message has gone since, from a box that still holds it too.
  const message = textOf(was.sending);
  if (hasLeft(was, theirs)) {
    const before = { ...was, text: withoutMessage(textOf(was), message).text, sending: null };
    // What its sender typed behind the message has another name now, and is still those words.
    const isRest = before.text !== "" && textOf(mine).startsWith(before.text);
    if (isRest && isAnother(was, mine)) return joinText(before.text, textOf(theirs), textOf(mine));
    if (isAnother(was, mine)) return joinWords(before, theirs, mine);
    const own = withoutMessage(textOf(mine), message);
    const { text, place } = joinWords(before, theirs, { ...mine, text: own.text });
    return { text, place: (at) => place(own.place(at)) };
  }
  // Emptying this box took nothing out of one that was begun elsewhere since.
  if (textOf(mine) === "" && isAnother(was, theirs)) return joinText("", textOf(theirs), "");
  if (!isAnother(was, mine)) return joinText(textOf(was), textOf(theirs), textOf(mine));
  const added = joinText(textOf(was), textOf(theirs), "").text.trim();
  return theirs.id === mine.id
    ? joinUnknown(added, textOf(mine))
    : joinText("", added, textOf(mine));
}

/**
 * A draft is named as it is there by now, for both send it under one name. Is none there any more,
 * what the box began since keeps its id, and what is left of the one that went gets the next one.
 * Words without an id would be compared with a message that has gone.
 */
function idOf(was: Fields, theirs: Fields, mine: Fields, text: string): unknown {
  // With words of others in it, it is still their draft, also where this box was emptied since and
  // has begun another one: under a new name, their next line would stand beside this one.
  const isOthers = text !== textOf(mine) && (textOf(mine) === "" || isAnother(was, mine));
  if (isSame(theirs.id, was.id)) return isOthers ? theirs.id : mine.id;
  if (theirs.id !== undefined || text === "") return theirs.id;
  const isNew = isAnother(was, mine) || textOf(was) === "";
  return (isNew ? mine.id : undefined) ?? nextId(was.id);
}

/** A message box's draft. `was` is undefined when nobody can say where the two began. */
export function joinBox(
  was: Fields | undefined,
  stored: Fields,
  mine: Fields,
): { draft: Fields; place: JoinedText["place"] } {
  const before = was ?? {};
  const theirs = withoutSent(before, stored, mine);
  const { text, place } = joinWords(was, theirs, mine);
  const id = idOf(before, theirs, mine, text);
  const joined: Fields = id === undefined ? { text } : { id, text };
  // A path names a folder on its machine only: the two are one value.
  const folder = (box: Fields) => [box.workspace, box.machineId];
  const { workspace, machineId } = isSame(folder(mine), folder(before)) ? theirs : mine;
  if (workspace !== undefined) joined.workspace = workspace;
  if (machineId !== undefined) joined.machineId = machineId;
  for (const name of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    if (["id", "text", "workspace", "machineId"].includes(name)) continue;
    // The mark of an untouched prompt from "Create with AI" goes with the first other word.
    if (name === "aiPrefill" && text !== textOf(mine)) continue;
    const value =
      name === "tookBack" || name === "sentOn"
        ? joinNames(before[name], theirs[name], mine[name])
        : isSame(mine[name], before[name])
          ? theirs[name]
          : mine[name];
    if (name === "sending" && isGone(theirs.sending, value)) {
      joined.sending = theirs.sending;
      continue;
    }
    // Its message has left, or somebody deleted it: a mark alone would be written again and again.
    if (name === "sending" && text === "" && textOf(value) !== "") continue;
    if (value !== undefined && !(Array.isArray(value) && value.length === 0)) joined[name] = value;
  }
  return { draft: joined, place };
}

/** Whether nothing is left in a box that its draft would keep. */
const isEmpty = (box: Fields): boolean =>
  textOf(box) === "" && Object.keys(box).every((name) => ["id", "text"].includes(name));

/** What the draft `key` of the account holds now that it was changed there and here; null: nothing. */
export function joinDraft(key: string, was: unknown, theirs: unknown, mine: unknown): unknown {
  if (/^(org|a2ui):/.test(key)) return mine;
  const box = (value: unknown) =>
    key.startsWith("parked:") ? fieldsOf(fieldsOf(value).draft) : fieldsOf(value);
  const { draft } = joinBox(was === undefined ? undefined : box(was), box(theirs), box(mine));
  if (!key.startsWith("parked:")) return isEmpty(draft) ? null : draft;
  return textOf(draft).trim() === "" ? null : { ...fieldsOf(theirs), ...fieldsOf(mine), draft };
}
