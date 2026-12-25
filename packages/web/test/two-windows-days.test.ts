/**
 * One draft in the message boxes of two windows of one browser, used at random
 * (lib/account-sync/box-draft.ts): letters, a letter less, all of it cleared, undone, typed again
 * and sent. What a window writes, the other one hears a few milliseconds later. The orders around
 * one letter and one message are in two-windows.test.ts.
 *
 * - Given one person who types in one window, also back to an earlier text at once, the other one
 *   shows the same and writes nothing. So it is once they go on in the other window.
 * - Given a message is on its way: a window that hears of it late does not empty its draft, and what
 *   is typed behind it in both windows is there once.
 * - Given both windows are typed in at the same time, they come to rest with the same text, after
 *   no more writes than there were saves, and with every letter that nobody took away.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BoxDraft } from "../src/lib/account-sync/box-draft";

type Draft = { id?: string; text?: string; sending?: { sentAt: string; text: string } };

const HEARS_MS = 5;
const SAVE_MS = 300;
const QUIET_MS = 10_000;

beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }));
afterEach(() => void vi.useRealTimers());

const textIn = (json: string | null): string =>
  json === null ? "" : ((JSON.parse(json) as Draft).text ?? "");

/** More writes than any of these days has: two windows that write against each other. */
const WRITES_MAX = 400;

/** `late`: how late a window hears; `readsLate`: it reads an older copy until then, as Chrome may. */
function browser({
  late = () => HEARS_MS,
  readsLate = false,
}: { late?: (name: "a" | "b") => number; readsLate?: boolean } = {}) {
  let stored: string | null = null;
  let ids = 0;
  let writes = 0;
  const windowOf = (name: "a" | "b") => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let typedAt = -Infinity;
    let copy: string | null = null;
    /** What this window has yet to hear, its own writes among them, in the order they were made. */
    const waiting: { from: "a" | "b"; json: string | null }[] = [];
    let last = 0;
    const hearOne = () => {
      const { from, json } = waiting.shift()!;
      if (from === name) return;
      if (!waiting.some((one) => one.from === name)) copy = json;
      it.hear(json);
    };
    const draft = new BoxDraft<Draft>(
      {
        read: () => (readsLate ? copy : stored),
        write: (now) => {
          const json = !now.text && now.sending === undefined ? null : JSON.stringify(now);
          if (json === (readsLate ? copy : stored)) return;
          stored = copy = json;
          it.writes += 1;
          writes += 1;
          if (writes > WRITES_MAX) throw new Error("the windows write against each other");
          for (const one of [a, b]) one.tell({ from: name, json });
        },
      },
      { text: "" },
    );
    const it = {
      text: "",
      id: `${name}0`,
      writes: 0,
      saves: 0,
      sending: undefined as Draft["sending"],
      save: () => {
        if (timer !== null) clearTimeout(timer);
        timer = null;
        const { id, text, sending } = it;
        const both = draft.save({ id, text, ...(sending ? { sending } : {}) }, (next) => {
          const isQuiet = Date.now() - typedAt >= QUIET_MS;
          return it.sending === undefined && (isQuiet || it.text.endsWith(next));
        });
        [it.text, it.id] = [both.text ?? "", both.id ?? `${name}${(ids += 1)}`];
      },
      tell: (one: (typeof waiting)[number]) => {
        waiting.push(one);
        last = Math.max(last, Date.now() + late(name));
        setTimeout(() => {
          if (waiting.length > 0 && waiting[0] === one) hearOne();
        }, last - Date.now());
      },
      /** Its window comes to the front, and hears all that it had yet to. */
      wake: () => {
        while (waiting.length > 0) hearOne();
        last = Date.now();
      },
      hear: (json: string | null) => {
        draft.hear(json);
        if (timer === null) it.save();
      },
      type: (text: string) => {
        it.text = text;
        if (text === "") it.id = `${name}${(ids += 1)}`;
        typedAt = Date.now();
        if (timer !== null) clearTimeout(timer);
        timer = setTimeout(() => {
          it.saves += 1;
          it.save();
        }, SAVE_MS);
      },
      mark: () => {
        it.sending = { sentAt: `${name}${(ids += 1)}`, text: it.text };
        it.saves += 2;
        it.save();
      },
      /** The message is taken, or refused; what was typed behind it stays. */
      answer: (isTaken: boolean): string => {
        const { text } = it.sending!;
        it.sending = undefined;
        if (isTaken) {
          it.text = it.text.startsWith(text) ? it.text.slice(text.length) : it.text;
          it.id = `${name}${(ids += 1)}`;
        }
        it.save();
        return text;
      },
      send: (takenAfter: number) => {
        it.mark();
        vi.advanceTimersByTime(takenAfter);
        it.answer(true);
      },
      /** What is typed is saved as the box is left. */
      leave: () => {
        if (timer !== null) it.save();
      },
      /** Nobody has typed for a while, or the box was left: what waited comes in. */
      rest: () => {
        typedAt = -Infinity;
        if (draft.isBehind) it.save();
      },
    };
    return it;
  };
  const a = windowOf("a");
  const b = windowOf("b");
  return { a, b, stored: () => textIn(stored), writes: () => writes };
}

/** Numbers that are the same for the same seed (mulberry32). */
function dice(seed: number): (most: number) => number {
  let state = seed;
  return (most) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % most;
  };
}

it.each([
  [400, ["ab", "", "ab"]],
  [400, ["ab", "abc", ""]],
  [1_200, ["写给妈妈的信", "", "写给妈妈的信", "写给妈妈的信，"]],
  [400, ["hello", "hello wrld", "hello"]],
  [400, ["hello", "hello wrld", "hello", "hello world"]],
  [400, ["ok", "SEND", "ok"]],
  [400, ["ok", "SEND", "n", ""]],
])("the idle window follows, %i ms apart: %j", (gap, texts) => {
  const { a, b, stored } = browser();
  for (const text of texts) {
    if (text === "SEND") a.send(100);
    else a.type(text);
    vi.advanceTimersByTime(gap);
    const now = text === "SEND" ? "" : text;
    expect([a.text, stored(), b.text]).toEqual([now, now, now]);
  }
  vi.advanceTimersByTime(QUIET_MS);
  expect([a.text, stored(), b.text]).toEqual([a.text, a.text, a.text]);
  expect(b.writes).toBe(0);
});

it("a person who uses one window at a time finds in both what they typed", () => {
  for (let seed = 1; seed <= 1000; seed += 1) {
    const roll = dice(seed);
    const { a, b, stored } = browser();
    const log: string[] = [];
    for (let turn = 0; turn < 3; turn += 1) {
      const [here, there] = turn % 2 === 0 ? [a, b] : [b, a];
      const idle = there.writes;
      const before = [here.text];
      for (let step = 0; step < 12; step += 1) {
        const what = roll(7);
        if (what === 0 && here.text !== "") {
          here.send(20 + roll(400));
          log.push("send");
        } else {
          const text = [
            here.text.slice(0, -1),
            "",
            before.at(-2) ?? "",
            before[roll(before.length)]!,
          ][what - 1];
          here.type(text ?? here.text + "abcd"[roll(4)]!);
          log.push(JSON.stringify(here.text));
        }
        before.push(here.text);
        const typed = here.text;
        vi.advanceTimersByTime(roll(3) === 0 ? 50 : 310 + roll(1_500));
        expect(here.text, `seed ${seed}: ${log.join(" ")}`).toBe(typed);
      }
      // Over to the other window, as fast as a hand is.
      vi.advanceTimersByTime(SAVE_MS + HEARS_MS);
      here.rest();
      vi.advanceTimersByTime(500);
      const all = [here.text, stored(), there.text];
      expect(all, `seed ${seed}: ${log.join(" ")}`).toEqual(Array(3).fill(here.text));
      expect(there.writes - idle, `seed ${seed}: ${log.join(" ")}`).toBe(0);
    }
  }
});

it("a window that hears late that a message is going does not empty its draft", () => {
  let stored: string | null = null;
  const draft = new BoxDraft<Draft>(
    { read: () => stored, write: (now) => void (stored = now.text ? JSON.stringify(now) : null) },
    { text: "" },
  );
  const sending = { sentAt: "2", text: "M2" };
  const wrote = [
    { id: "one", text: "x" },
    { id: "one", text: "xy" },
    null,
    { id: "two", text: "M2" },
    { id: "two", text: "M2", sending },
  ].map((one) => (one === null ? null : JSON.stringify(one)));
  // What is stored is further than what it hears.
  stored = wrote.at(-1)!;
  let box: Draft = { id: "b", text: "" };
  for (const json of wrote) {
    draft.hear(json);
    box = draft.save(box, () => true);
  }
  expect([box.text, textIn(stored)]).toEqual(["M2", "M2"]);
});

it("what is typed behind a message, then in the other window, is there once", () => {
  const { a, b, stored } = browser();
  a.type("M");
  vi.advanceTimersByTime(700);
  a.mark();
  a.type("Mab");
  vi.advanceTimersByTime(700);
  b.type(`${b.text}c`);
  vi.advanceTimersByTime(700);
  a.answer(true);
  vi.advanceTimersByTime(QUIET_MS);
  a.rest();
  b.rest();
  vi.advanceTimersByTime(700);
  expect([a.text, stored(), b.text]).toEqual(["abc", "abc", "abc"]);
});

it("two windows typed in at once come to rest with every letter that nobody took away", () => {
  for (let seed = 1; seed <= 1000; seed += 1) {
    const roll = dice(seed);
    const { a, b, stored, writes } = browser();
    const log: string[] = [];
    const standing = new Set<string>();
    let next = 0x4e00;
    for (let step = 0; step < 16; step += 1) {
      const [name, one] = roll(2) === 0 ? (["a", a] as const) : (["b", b] as const);
      const before = one.text;
      const what = roll(8);
      if (what === 0) one.type("");
      else if (what === 1) one.type(before.slice(0, -1));
      else {
        const letter = String.fromCharCode((next += 1));
        standing.add(letter);
        one.type(before + letter);
      }
      for (const letter of before) if (!one.text.includes(letter)) standing.delete(letter);
      log.push(`${name} ${JSON.stringify(one.text)}`);
      vi.advanceTimersByTime(roll(3) === 0 ? roll(20) : roll(900));
    }
    for (let time = 0; time < 4; time += 1) {
      vi.advanceTimersByTime(QUIET_MS);
      a.rest();
      b.rest();
    }
    const why = `seed ${seed}: ${log.join(" · ")}`;
    expect([a.text, b.text], why).toEqual([stored(), stored()]);
    expect(
      [...standing].filter((letter) => !stored().includes(letter)),
      why,
    ).toEqual([]);
    // Each save is one write, and is answered by one at most, with the words of both.
    expect(writes(), why).toBeLessThanOrEqual(2 * (a.saves + b.saves) + 2);
  }
});
