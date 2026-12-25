/**
 * Joining what was typed in two boxes that show the same draft (src/join-text.ts).
 *
 * - Every line that comes out is a whole line of one side, or one with words behind it that the
 *   other side added: whatever two people do in one text, in English or Chinese.
 * - Everything that either side wrote is there. What one side took away or sent is gone, but for a
 *   line that the other has changed: that one stays whole.
 * - Given both only add lines, then each line is there as often as in the one that has more of it,
 *   also where lines read alike.
 * - A message goes in one piece, with what its sender typed on right behind it staying. The words
 *   that other lines have in common with it stay, with spaces between the words or without.
 * - The caret stays behind the words it stood behind.
 * - Two devices that type at once, each in a line of its own and with a slow line between, end with
 *   the same text: every word of each once, and no save after the last one.
 */
import { describe, expect, it } from "vitest";
import { holdsMessage, joinText, joinUnknown, withoutMessage } from "../src/join-text.js";

const join = (was: string, theirs: string, mine: string) => joinText(was, theirs, mine).text;

describe("joining two texts", () => {
  it.each([
    ["one letter in an empty box", "", "words from A", "x", "words from A\nx"],
    ["only the other side wrote", "x", "words\nx", "x", "words\nx"],
    ["only this side wrote", "x", "x", "xy", "xy"],
    [
      "each in a line of its own",
      "one t\ntwo t",
      "one t\ntwo th",
      "one th\ntwo t",
      "one th\ntwo th",
    ],
    ["one in front, one behind", "one two", "zero one two", "one two three", "zero one two three"],
    ["the front gone, one behind", "one two", "two", "one two three", "two three"],
    ["the front gone, in the same word", "one tw", "tw", "one two three", "two three"],
    ["both behind", "hello", "hello alpha", "hello beta", "hello alpha\nhello beta"],
    ["mine goes on, theirs in a new line", "alp", "alp\nbeta", "alpha one", "alpha one\nbeta"],
    ["both go on, one further", "say al", "say alp", "say alph", "say alph"],
    ["both rewrote one word", "a hello b", "a help b", "a hall b", "a help b\na hall b"],
    ["the same change on both", "ab", "ab c", "ab c", "ab c"],
    ["Chinese behind", "今天", "今天天气好", "今天去哪", "今天天气好\n今天去哪"],
    ["Chinese in front and behind", "天气", "今天天气", "天气很好", "今天天气很好"],
    [
      "words taken away, others mended",
      "I like red apples",
      "I like",
      "I like reddish apples",
      "I like\nI like reddish apples",
    ],
    ["a line taken away, another changed", "one\ntwo", "two", "one\ntwo more", "two more"],
    ["a line taken away that was changed", "one\ntwo", "two", "one more\ntwo", "one more\ntwo"],
    ["not through a pair", "😀", "😀😁", "😀a", "😀😁\n😀a"],
    ["a line that mine has twice", "", "ok", "ok\nfoo\nok", "ok\nfoo\nok"],
    [
      "brackets that read alike",
      "function f() {",
      "function f() {\n}",
      "function f() {\nif (x) {\n}\n}",
      "function f() {\n}\nif (x) {\n}",
    ],
    ["the space around a line aside", "one ", "one\ntwo", "one  ", "one  \ntwo"],
  ])("%s", (_name, was, theirs, mine, joined) => {
    expect(join(was, theirs, mine)).toBe(joined);
  });

  it.each([
    ["nothing", "hello there", "hello there", ""],
    ["a line behind it", "hello there", "hello there\nand there", "and there"],
    [
      "a line that shares words",
      "say hello there",
      "is hello there\nsay hello there",
      "is hello there",
    ],
    ["words behind it", "hello there", "hello there and more", "hello there and more"],
    ["a word of it rewritten", "hello there", "goodbye there", "goodbye there"],
  ])("where all of it has gone, a line changed since stays whole: %s", (_name, was, mine, left) => {
    expect(join(was, "", mine)).toBe(left);
    expect(join(was, mine, "")).toBe(left);
  });

  it.each([
    ["", "words from A", "x|", "words from A\nx|"],
    ["", "words from A", "x|y", "words from A\nx|y"],
    ["mid", "front mid", "mid|", "front mid|"],
    ["mid", "front mid", "m|id", "front m|id"],
    ["mid", "mid behind", "mid|", "mid| behind"],
    ["mid", "one\nmid", "mid|", "one\nmid|"],
    ["alp", "alp\nbeta", "alpha|", "alpha|\nbeta"],
    ["one\ntwo", "two", "one\nt|wo", "t|wo"],
    ["one\ntwo", "one", "one\ntwo|", "one|"],
    ["hello", "", "hello|\nx", "|x"],
    ["one two", "two", "one two three|", "two three|"],
  ])("keeps the caret: %j, %j, %j", (was, theirs, marked, wanted) => {
    const at = marked.indexOf("|");
    const { text, place } = joinText(was, theirs, marked.replace("|", ""));
    const caret = place(at);
    expect(`${text.slice(0, caret)}|${text.slice(caret)}`).toBe(wanted);
  });
});

describe("a text whose message was sent", () => {
  const ASKS = "first asks the pilot";
  it.each([
    ["typed on behind it", `${ASKS} and more`, ASKS, "and more"],
    ["typed on without a space", `${ASKS}and more`, ASKS, "and more"],
    ["another's line behind", `${ASKS}and\nother asks the crew`, ASKS, "and\nother asks the crew"],
    [
      "another's line in front",
      `other asks the crew\n${ASKS}and`,
      ASKS,
      "other asks the crew\nand",
    ],
    ["only another's line left", "other asks the crew", ASKS, "other asks the crew"],
    ["a short one, said elsewhere too", "it is ok by me\nok", "ok", "it is ok by me"],
    ["a short one that begins another line", "okay by me\nok", "ok", "okay by me"],
    ["a short one, gone already", "it is ok by me", "ok", "it is ok by me"],
    ["a short one typed on", "okokay then", "ok", "okay then"],
    ["Chinese", "今天先看潮汐表\n潮汐表今天还没更新", "今天先看潮汐表", "潮汐表今天还没更新"],
    ["Chinese typed on", "今天先看潮汐表潮汐表", "今天先看潮汐表", "潮汐表"],
    ["another's line in its middle", "one\nother\ntwo", "one\ntwo", "other"],
    ["the same, and typed on", "one\nother\ntwoand", "one\ntwo", "other\nand"],
    [
      "another's in its middle, a line of it changed",
      "one more\nother\ntwo",
      "one\ntwo",
      "one more\nother",
    ],
  ])("keeps every other word: %s", (_name, text, message, left) => {
    expect(withoutMessage(text, message).text.trim()).toBe(left);
  });

  it("keeps the caret behind what was typed on", () => {
    for (const [text, message] of [
      ["sentand on", "sent"],
      ["other\nsentand on", "sent"],
      ["one\nother\ntwoand on", "one\ntwo"],
    ] as const) {
      const left = withoutMessage(text, message);
      expect(left.text.slice(0, left.place(text.length - 3)).endsWith("and")).toBe(true);
    }
  });

  it("still has it with others' lines in between, and not once a line of it has gone", () => {
    expect(holdsMessage("one\nother\ntwo", "one\n\ntwo")).toBe(true);
    expect(holdsMessage("one\nother", "one\ntwo")).toBe(false);
    expect(holdsMessage("okay by me", "ok")).toBe(false);
  });
});

/** Numbers that are the same at every run (mulberry32). */
function numbers(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("two people who change one text", () => {
  const ENGLISH = ["red apples", "the server is down", "please today", "the meeting", "ok", ""];
  const CHINESE = ["今天天气很好", "我们去看海", "今天先看潮汐", "潮汐", ""];
  it.each([
    ["English", ENGLISH, " "],
    ["Chinese", CHINESE, ""],
  ])("get whole lines, and lose none (%s)", (_name, lines, space) => {
    const next = numbers(7);
    const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)]!;
    const change = (text: string, tag: string): string => {
      const all = text.split("\n");
      const at = Math.floor(next() * all.length);
      const old = all[at]!;
      const now = pick([
        [`${old}${space}${tag}`],
        [`${tag}${space}${old}`],
        [old, tag],
        [tag, old],
        [tag],
        [],
      ]);
      return [...all.slice(0, at), ...now, ...all.slice(at + 1)].join("\n");
    };
    const linesOf = (text: string) => text.split("\n").map((line) => line.trim());
    for (let i = 0; i < 5_000; i += 1) {
      const was = Array.from({ length: 1 + Math.floor(next() * 4) }, () => pick(lines)).join("\n");
      const theirs = change(change(was, "T1"), "T2");
      const mine = change(change(was, "M1"), "M2");
      const joined = join(was, theirs, mine);
      const told = JSON.stringify({ was, theirs, mine, joined });
      const known = linesOf(`${theirs}\n${mine}`);
      for (const line of linesOf(joined)) {
        const isWhole = known.some(
          (one) => line === one || (one !== "" && (line.startsWith(one) || line.endsWith(one))),
        );
        expect(isWhole, `${line} in ${told}`).toBe(true);
      }
      // Each tag was written once: it is there as long as its side has it.
      for (const tag of ["T1", "T2"]) if (theirs.includes(tag)) expect(joined, told).toContain(tag);
      for (const tag of ["M1", "M2"]) if (mine.includes(tag)) expect(joined, told).toContain(tag);
    }
  });
});

describe("a long text", () => {
  const long = Array.from({ length: 3_000 }, (_, i) => `line ${i} of it`);
  it("stands once when both write in it at several places", () => {
    const at = (changes: Record<number, string>) =>
      long.map((line, i) => changes[i] ?? line).join("\n");
    expect(join(at({}), at({ 0: "theirs", 2_000: "theirs too" }), at({ 9: "mine" }))).toBe(
      at({ 0: "theirs", 9: "mine", 2_000: "theirs too" }),
    );
  });

  it("keeps both when most of it was written anew", () => {
    const was = long.join("\n");
    const mine = was.replaceAll("line", "row");
    expect(join(was, was, mine)).toBe(mine);
    expect(join(was, `${was}\nlater`, mine)).toContain("later");
    expect(join(was, `${was}\nlater`, mine)).toContain("row 2999 of it");
  });
});

describe("two devices that type at once", () => {
  /** One device: its box and caret, and the account's text as it last knew it. */
  interface Device {
    text: string;
    caret: number;
    known: string;
    words: string[];
    typing: string;
    saving: boolean;
  }

  it.each(Array.from({ length: 300 }, (_, seed) => seed))("end with the same text (%i)", (seed) => {
    const next = numbers(seed + 1);
    const chinese = seed % 3 === 0;
    const started = seed % 2 === 0 ? "" : chinese ? "开头的话" : "words at the start";
    let account = started;
    let saves = 0;
    let now = 0;
    const due: { at: number; run: () => void }[] = [];
    const later = (ms: number, run: () => void) => due.push({ at: now + ms, run });
    const device = (name: string): Device => ({
      text: started,
      caret: started.length,
      known: started,
      words: Array.from({ length: 12 }, (_, i) =>
        chinese
          ? `${name === "a" ? "甲" : "乙"}${"一二三四五六七八九十百千"[i]}`
          : `${name}${i}word`,
      ),
      typing: "",
      saving: false,
    });
    const devices = [device("a"), device("b")] as const;
    const take = (d: Device, theirs: string) => {
      const { text, place } = joinText(d.known, theirs, d.text);
      d.caret = place(d.caret);
      d.text = text;
      d.known = theirs;
    };
    const other = (d: Device) => (d === devices[0] ? devices[1] : devices[0]);
    // A save goes out, is compared at the account, and its answer comes back.
    const save = (d: Device) => {
      if (d.saving || d.text === d.known) return;
      d.saving = true;
      saves += 1;
      const [sent, from] = [d.text, d.known];
      const line = 100 + next() * 400;
      later(line, () => {
        const held = account !== from && account !== sent ? account : null;
        if (held === null && account !== sent) {
          account = sent;
          const to = other(d);
          later(line, () => {
            if (!to.saving && to.text === to.known) take(to, account);
          });
        }
        later(line, () => {
          d.saving = false;
          if (held !== null) take(d, held);
          else d.known = sent;
          save(d);
        });
      });
    };
    for (const d of devices) {
      let t = next() * 200;
      for (const word of d.words) {
        for (const letter of chinese ? word : `${word} `) {
          t += 30 + next() * 120;
          later(t, () => {
            d.text = d.text.slice(0, d.caret) + letter + d.text.slice(d.caret);
            d.caret += 1;
            later(300 + next() * 1000, () => save(d));
          });
        }
      }
    }
    let lastKey = 0;
    while (due.length > 0) {
      due.sort((x, y) => x.at - y.at);
      const step = due.shift()!;
      now = step.at;
      step.run();
      lastKey = now;
      expect(saves).toBeLessThan(400);
    }
    expect(lastKey).toBeLessThan(60_000);
    const [a, b] = devices;
    expect(a.text).toBe(account);
    expect(b.text).toBe(account);
    for (const word of [...a.words, ...b.words]) {
      expect(account.split(word).length - 1, `${word} in ${JSON.stringify(account)}`).toBe(1);
    }
  });
});

it("has no line fewer times than both kept it and one added it, in whatever order", () => {
  let state = 11;
  const next = (n: number) => (state = (state * 48_271) % 2_147_483_647) % n;
  const some = () => Array.from({ length: next(6) }, () => ["ok", "}", "a", "b"][next(4)]!);
  for (let i = 0; i < 20_000; i += 1) {
    const [was, theirs, mine] = [some(), some(), some()];
    const joined = join(was.join("\n"), theirs.join("\n"), mine.join("\n"));
    for (const line of ["ok", "}", "a", "b"]) {
      const [w, t, m, j] = [was, theirs, mine, joined.split("\n")].map(
        (lines) => lines.filter((one) => one === line).length,
      ) as [number, number, number, number];
      const least = t >= w && m >= w ? Math.max(t, m) : t + m - w;
      expect(j, JSON.stringify([was, theirs, mine, joined])).toBeGreaterThanOrEqual(least);
    }
  }
});

it("has each line as often as the side with more of it, when both only add", () => {
  let state = 7;
  const next = (n: number) => (state = (state * 48_271) % 2_147_483_647) % n;
  const LINES = ["ok", "}", "ok then", "then", "", "今天", "今天去"];
  const some = (n: number) => Array.from({ length: next(n + 1) }, () => LINES[next(LINES.length)]!);
  for (let i = 0; i < 20_000; i += 1) {
    const was = some(4);
    const more = () => [...some(2), ...was.flatMap((line) => [line, ...some(2)])];
    const [theirs, mine] = [more().join("\n"), more().join("\n")];
    const joined = join(was.join("\n"), theirs, mine);
    const count = (text: string, word: string) =>
      text.split(/\s+/).filter((one) => one === word).length;
    for (const word of new Set([theirs, mine].join("\n").split(/\s+/).filter(Boolean))) {
      const least = Math.max(count(theirs, word), count(mine, word));
      expect(
        count(joined, word),
        JSON.stringify([was, theirs, mine, joined]),
      ).toBeGreaterThanOrEqual(least);
    }
  }
});

describe("two texts of which nobody knows where they began", () => {
  const join = (theirs: string, mine: string) => joinUnknown(theirs, mine).text;

  it("have what they share once, and stay whole beside each other when that is little", () => {
    expect(join("so ant1 ant2 bee1", "so ant1 ant2 ant3")).toBe(
      "so ant1 ant2 bee1\nso ant1 ant2 ant3",
    );
    expect(join("all\nthe same\nof it", "all\nof it")).toBe("all\nthe same\nof it");
    expect(join("box one, older", "box one, older and typed on")).toBe(
      "box one, older and typed on",
    );
    expect(join("I like the grey cat", "see the big dog run now")).toBe(
      "I like the grey cat\nsee the big dog run now",
    );
    expect(join("one asks the pilot", "two asks the crew")).toBe(
      "one asks the pilot\ntwo asks the crew",
    );
  });
});

it("keeps an emoji of several signs whole when one side changes it and the other writes beside it", () => {
  const [light, dark] = ["\u{1F44B}\u{1F3FB}", "\u{1F44B}\u{1F3FF}"];
  const family = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}";
  const bigger = `${family}\u200D\u{1F466}`;
  for (const [was, changed] of [
    [light, dark],
    [family, bigger],
    [bigger, family],
    ["\u{1F44B}", light],
  ] as const) {
    const { text } = joinText(`hi ${was}`, `hi ${changed}`, `hi ${was} you`);
    expect(text).toContain(changed);
    expect(text).toContain("you");
    expect(joinText(`hi ${was}`, `hi ${was}there`, `hi ${changed}`).text).toContain(changed);
  }
});
