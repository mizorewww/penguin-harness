/**
 * One draft in the message boxes of two windows of one browser (lib/account-sync/box-draft.ts): one
 * sends it while the other is typed in. Every order in which the steps of the two can come is
 * played: the mark, the sender's word and its empty draft, the letters and their saves, and each
 * window hearing what the other one wrote, one write after the other but as late as it likes.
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
const mark = (text: string) => ({ isHere: true, sentAt: "1", text });

/** Plays the steps in the order that `turns` says; returns how many there were to choose from. */
function play(turns: readonly number[], how: "sent" | "account first" | "refused", went: string) {
  const first = { id: "one", text: MESSAGE + went };
  /** What goes out: all that the sender's box holds by then, letters of the other one too. */
  let message = first.text;
  let cached: string | null = JSON.stringify(first);
  /** What each window has yet to hear, in the order it was written. */
  const heard: { a: (string | null)[]; b: (string | null)[] } = { a: [], b: [] };
  const log: string[] = [];
  let isMarkHeard = false;
  let isUnheard = false;
  const write = (from: "a" | "b", draft: Draft | null) => {
    const { text = "", sending } = draft ?? {};
    const json = text === "" && sending === undefined ? null : JSON.stringify(draft);
    if (json === cached) return;
    cached = json;
    heard[from === "a" ? "b" : "a"].push(json);
  };
  const boxOf = (name: "a" | "b") => {
    const draft = new BoxDraft<Draft>({ read: () => cached, write: (d) => write(name, d) }, first);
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
      const json = heard[name].shift()!;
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
            const now = fieldsOf(JSON.parse(cached ?? "null")) as Fields;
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
    const next: [string, () => void][] = [];
    if (sender.length > 0) next.push(["sender", () => sender.shift()!()]);
    if (typist.length > 0) next.push(["typist", () => typist.shift()!()]);
    if (heard.a.length > 0) next.push(["a hears", a.hear]);
    if (heard.b.length > 0) next.push(["b hears", b.hear]);
    if (next.length === 0) break;
    const at = turns[turn] ?? 0;
    choices.push(next.length);
    next[at]![1]();
    log.push(`${next[at]![0]}: ${b.box.text} | ${cached}`);
    if (b.box.isDirty) expect(b.box.text, log.join("\n")).toBe(typed);
    expect(turn).toBeLessThan(60);
  }
  const all = [b.box.text, textOf(JSON.parse(cached ?? "null")), a.box.text];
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
  ["account first", ""],
  ["account first", "abc"],
  ["refused", ""],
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
