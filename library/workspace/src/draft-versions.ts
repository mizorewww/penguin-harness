/**
 * Which writes a stored draft contains, and by that which of two drafts is the newer one: the one
 * rule by which the server takes a save or hands it back, and a page joins two states of a draft.
 *
 * A draft names each writer whose words are in it, with the number of that writer's last write. A
 * writer belongs to one draft: once that was sent or emptied, its writers have ended, and what is
 * written next has new ones. So the words of a message that went are known by their writers, from
 * whatever window, device or saved state they come, in whatever order.
 */

/** Writer to the number of its last write; below zero for one that ended with a draft before. */
export type Versions = Readonly<Record<string, number>>;

/**
 * Ended writers the server remembers of one draft. Words that a device kept to itself while more
 * than this many have ended look like new ones to it, and come back: rather that than lose new ones.
 */
export const ENDED_MAX = 50;

export type Writes = [writer: string, write: number][];

const isFields = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** `value` as versions, or undefined when it is none. */
export function asVersions(value: unknown): Versions | undefined {
  if (!isFields(value)) return undefined;
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, number] => Number.isInteger(entry[1])),
  );
}

/** The versions named in a stored draft; undefined for one of a page that knows of none. */
export const versionsOf = (draft: unknown): Versions | undefined =>
  isFields(draft) ? asVersions(draft.v) : undefined;

/** The writes of the draft itself, and of the ones that ended before it. */
export const liveOf = (versions: Versions = {}): Writes =>
  Object.entries(versions).filter(([, write]) => write >= 0);
export const endedOf = (versions: Versions = {}): Writes =>
  Object.entries(versions).filter(([, write]) => write < 0);

/** Whether `versions` names writers, and every write of theirs went into a draft with `now`. */
export function holdsWrites(now: Versions = {}, versions: Versions = {}): boolean {
  const live = liveOf(versions);
  return live.length > 0 && live.every(([writer, write]) => Math.abs(now[writer] ?? 0) >= write);
}

/** Whether `versions` names writers, and every write of theirs has ended by `ended`. */
export function haveAllEnded(versions: Versions = {}, ended: Versions = {}): boolean {
  const live = liveOf(versions);
  return live.length > 0 && live.every(([writer, write]) => ended[writer]! <= -Math.max(write, 1));
}

/** The ended writers of the given versions, each by its last write; the ones that ended last. */
export function allEnded(...from: (Versions | undefined)[]): Versions {
  const ended = new Map<string, number>();
  for (const [writer, write] of from.flatMap(endedOf)) {
    const last = Math.min(write, ended.get(writer) ?? 0);
    ended.delete(writer);
    ended.set(writer, last);
  }
  return Object.fromEntries([...ended].slice(-ENDED_MAX));
}

/** The drafts in a stored value: a list of parked ones has one in each entry. */
export const draftsIn = (value: unknown): Record<string, unknown>[] =>
  (Array.isArray(value) ? value.map((entry) => isFields(entry) && entry.draft) : [value]).filter(
    isFields,
  );

export const hasWords = ({ text }: Record<string, unknown>): boolean =>
  typeof text === "string" && text !== "";

/** A save as its page asks for it. */
export interface DraftSave {
  /** The value to store; null for an emptied draft. */
  value: unknown;
  /** The writers that ended with this edit. */
  ended: Versions;
  /** Whether the page names the stored state as the one its edit began at. */
  knows: () => boolean;
}

/**
 * Whether `save` may take the place of `stored`, given the draft's writers that `ended`; and the
 * ones that have ended by then. What a page sent or emptied holds of a save that is handed back
 * too; the ends named in its draft don't, for that draft can hold the only copy of their words.
 *
 * Words of an ended writer never get in. Beyond that a save gets in when it knew what it replaces,
 * contains it, or when all of that was sent. Anything else the page joins to its own first.
 */
export function judgeSave(
  save: DraftSave,
  stored: unknown,
  ended: Versions,
): { isTaken: boolean; ended: Versions } {
  const drafts = draftsIn(save.value);
  const before = allEnded(ended, save.ended);
  const now = allEnded(before, ...drafts.map(versionsOf));
  const carriesEnded = drafts.some((draft) =>
    liveOf(versionsOf(draft)).some(([writer]) => Object.hasOwn(now, writer)),
  );
  const isOver = (draft: Record<string, unknown>) =>
    hasWords(draft) && haveAllEnded(versionsOf(draft), now);
  const held = draftsIn(stored);
  const isKnown = () =>
    stored === null ||
    save.knows() ||
    (held.length > 0 && held.every(isOver)) ||
    holdsWrites(versionsOf(save.value), versionsOf(stored));
  const isTaken = !carriesEnded && isKnown();
  return { isTaken, ended: isTaken ? now : before };
}
