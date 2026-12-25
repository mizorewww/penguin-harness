/**
 * One draft in the message boxes of two windows of one browser (lib/account-sync/box-draft.ts): one
 * sends it while the other is typed in. Every order in which the steps of the two can come is
 * played: the mark, the sender's word and its empty draft, the letters and their saves, and each
 * window hearing what the other one wrote, one write after the other but as late as it likes: until
 * then it reads what was stored before, and can write that back.
 *
 * - Whatever the order, the message leaves the other box, and each letter typed there stays, once.
 * - While a box holds a letter that is not saved, it reads what was typed in it.
 * - So it is with letters that the sender's box had taken in, and that went with the message.
 * - So it is when the account takes the message out before its window does.
 * - Given the message is refused, all of it stays, with the letters behind it.
 * - Given the message has gone before the other window heard that it was going, which takes a window
 *   that hangs, words can be left over there; no letter is lost.
 */
import { expect, it } from "vitest";
import { BoxDraft } from "../src/lib/account-sync/box-draft";
import { fieldsOf, nextId, textOf, type Fields } from "../src/lib/account-sync/join-drafts";

type Draft = { id?: string; text?: string; sending?: { sentAt: string; text: string } };

const MESSAGE = "看潮汐表，";
type Name = "a" | "b";
const mark = (text: string) => ({ isHere: true, sentAt: "1", text });

/** Plays the steps in the order that `turns` says; returns how many there were to choose from. */
function play(turns: readonly number[], how: "sent" | "account first" | "refused", went: string) {
  const first = { id: "one", text: MESSAGE + went };
  /** What goes out: all that the sender's box holds by then, letters of the other one too. */
  let message = first.text;
  /** What the browser holds; what each window reads can be older, until it has heard of the rest. */
  let stored: string | null = JSON.stringify(first);
  const reads = { a: stored, b: stored } as Record<Name, string | null>;
  /** The writes each window has yet to hear of, its own ones too, in the order they were made. */
  const heard: Record<Name, { from: Name; json: string | null }[]> = { a: [], b: [] };
  /** The next write of the other window; one that comes before an own write does not undo that. */
  const next = (name: Name): string | null => {
    for (;;) {
      const { from, json } = heard[name].shift()!;
      if (from === name) continue;
      if (!heard[name].some((one) => one.from === name)) reads[name] = json;
      return json;
    }
  };
  const isBehind = (name: Name) => heard[name].some(({ from }) => from !== name);
  const log: string[] = [];
  let isMarkHeard = false;
  let isUnheard = false;
  const write = (from: Name, draft: Draft | null) => {
    const { text = "", sending } = draft ?? {};
    const json = text === "" && sending === undefined ? null : JSON.stringify(draft);
    if (json === reads[from]) return;
    stored = reads[from] = json;
    heard.a.push({ from, json });
    heard.b.push({ from, json });
  };
  const boxOf = (name: Name) => {
    const draft = new BoxDraft<Draft>(
      { read: () => reads[name], write: (d) => write(name, d) },
      first,
    );
    const box = {
      text: first.text,
      id: "one",
      sending: undefined as Draft["sending"],
      isDirty: false,
    };
    const save = () => {
      box.isDirty = false;
      const { text, id, sending } = box;
      const both = draft.save(
        { id, text, ...(sending === undefined ? {} : { sending }) },
        () =>
          // A message that is on its way stays in its box, and nothing comes in beside it.
          name === "b" || box.sending === undefined,
      );
      [box.text, box.id] = [both.text ?? "", both.id ?? `${name}-new`];
    };
    const hear = () => {
      const json = next(name);
      if (name === "b" && json?.includes("sending")) isMarkHeard = true;
      draft.hear(json);
      if (!box.isDirty) save();
    };
    return { box, save, hear };
  };
  const [a, b] = [boxOf("a"), boxOf("b")];
  let typed = first.text;
  const type = (letter: string) => () => {
    b.box.text += letter;
    b.box.isDirty = true;
    typed = b.box.text;
  };
  const save = () => void (b.box.isDirty && b.save());
  const typist = [type("d"), save, type("e"), save];
  const sender = [
    () => {
      message = a.box.text;
      a.box.sending = mark(message);
      a.save();
    },
    ...(how === "account first"
      ? [
          () => {
            isUnheard = !isMarkHeard;
            const now = fieldsOf(JSON.parse(reads.a ?? "null")) as Fields;
            const rest = textOf(now).slice(message.length);
            write("a", { id: nextId(now.id), text: rest, sending: mark("") });
          },
        ]
      : []),
    () => {
      a.box.sending = undefined;
      isUnheard ||= !isMarkHeard;
      if (how !== "refused") [a.box.text, a.box.id] = ["", "a-new"];
      a.save();
    },
  ];
  const choices: number[] = [];
  for (let turn = 0; ; turn += 1) {
    const steps: [string, () => void][] = [];
    if (sender.length > 0) steps.push(["sender", () => sender.shift()!()]);
    if (typist.length > 0) steps.push(["typist", () => typist.shift()!()]);
    if (isBehind("a")) steps.push(["a hears", a.hear]);
    if (isBehind("b")) steps.push(["b hears", b.hear]);
    if (steps.length === 0) break;
    const at = turns[turn] ?? 0;
    choices.push(steps.length);
    steps[at]![1]();
    log.push(`${steps[at]![0]}: ${b.box.text} | ${stored}`);
    if (b.box.isDirty) expect(b.box.text, log.join("\n")).toBe(typed);
    expect(turn, log.join("\n")).toBeLessThan(60);
  }
  const all = [b.box.text, textOf(JSON.parse(stored ?? "null")), a.box.text];
  const left = how === "refused" ? `${first.text}de` : `${first.text}de`.slice(message.length);
  if (isUnheard)
    expect(
      all.every((text) => text.endsWith(left)),
      log.join("\n"),
    ).toBe(true);
  else expect(all, log.join("\n")).toEqual([left, left, left]);
  return choices;
}

it.each([
  ["sent", ""],
  ["sent", "abc"],
  ["account first", "abc"],
  ["refused", "abc"],
] as const)("a message %s, with the letters %j in it", (how, went) => {
  let turns: number[] = [];
  let played = 0;
  for (;;) {
    const choices = play(turns, how, went);
    played += 1;
    // The next order: the last turn that had another choice takes it.
    turns = choices.map((_most, at) => turns[at] ?? 0);
    while (turns.length > 0 && turns.at(-1)! + 1 >= choices[turns.length - 1]!) turns.pop();
    if (turns.length === 0) break;
    turns[turns.length - 1]! += 1;
  }
  expect(played).toBeGreaterThan(100);
});
