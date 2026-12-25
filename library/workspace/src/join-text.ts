/**
 * Joins what was typed in two boxes that show the same draft, on two devices or in two windows:
 * both began at `was`, one stands at `theirs` by now and the other at `mine`.
 *
 * What either side wrote stays, and what either side took away is gone. Everything goes by whole
 * words, so none comes out that nobody wrote. Where both wrote at the same place, theirs comes first
 * and mine on a line of its own; where both rewrote the same word, or two side by side, both
 * versions stand whole.
 *
 * WHERE A TEXT GOES, sent or rubbed out, and the other side has changed it, only whole lines of it
 * go, and the beginning of a line that was written on. Two sentences have words in common by chance,
 * and those of the other side are nobody's to take: a line that can't be told stays whole. A word
 * too many is a small fault, a lost one is not.
 */

/** `[from, to)` of the old text became `put`. */
interface Edit {
  from: number;
  to: number;
  put: string;
}

/** Where a place in one text stands in another. */
export type Place = (at: number) => number;

export interface JoinedText {
  text: string;
  /** Where a caret at `at` in `mine` stands in `text`: behind the same words as before. */
  place: Place;
}

/** Written without spaces between the words, so each character counts as one. */
const UNSPACED = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}";
const IN_WORD = new RegExp(`^(?![${UNSPACED}])[\\p{L}\\p{M}\\p{N}_]`, "u");
/** What an emoji of several signs goes on with: a colour, a form, a further one tied to it. */
const EMOJI_MORE = "\\p{Emoji_Modifier}|\\uFE0F|\\u200D";
const EMOJI = `\\p{Extended_Pictographic}(?:${EMOJI_MORE}\\p{Extended_Pictographic})*`;
const IN_EMOJI = new RegExp(`^(?:${EMOJI_MORE})`, "u");
const TOKENS = new RegExp(
  `${EMOJI}|(?:(?![${UNSPACED}])[\\p{L}\\p{M}\\p{N}_])+|\\s+|[\\s\\S]`,
  "gu",
);

/** With more words changed than this, the stretch from the first to the last is one change. */
const CHANGED_MAX = 400;

const isHan = (text: string, at: number): boolean => {
  const code = text.charCodeAt(at);
  return code >= 0x4e00 && code <= 0x9fff;
};

/** The words of `text` and what stands between them, in order. */
function tokensOf(text: string): string[] {
  const tokens: string[] = [];
  let at = 0;
  while (at < text.length) {
    // Most of a Chinese text: no need to look for more.
    if (isHan(text, at)) {
      tokens.push(text[at]!);
      at += 1;
      continue;
    }
    let to = at + 1;
    while (to < text.length && !isHan(text, to)) to += 1;
    for (const token of text.slice(at, to).match(TOKENS) ?? []) tokens.push(token);
    at = to;
  }
  return tokens;
}

const inWord = (text: string, at: number) => IN_WORD.test(text.slice(at, at + 2));

const isLowSurrogate = (text: string, at: number): boolean =>
  (text.charCodeAt(at) & 0xfc00) === 0xdc00;

/** Whether a cut at `at` would go through a word or an emoji. */
const cutsWord = (text: string, at: number): boolean =>
  at > 0 &&
  at < text.length &&
  (isLowSurrogate(text, at) ||
    text[at - 1] === "\u200D" ||
    IN_EMOJI.test(text.slice(at, at + 2)) ||
    (inWord(text, at - 1) && inWord(text, at)));

/** How much of both texts is the same at the start, and behind that at the end. */
function sameEnds(a: string, b: string): [start: number, end: number] {
  const most = Math.min(a.length, b.length);
  let start = 0;
  while (start < most && a.charCodeAt(start) === b.charCodeAt(start)) start += 1;
  if (isLowSurrogate(a, start) || isLowSurrogate(b, start)) start -= start > 0 ? 1 : 0;
  let end = 0;
  while (
    end < most - start &&
    a.charCodeAt(a.length - 1 - end) === b.charCodeAt(b.length - 1 - end)
  ) {
    end += 1;
  }
  if (end > 0 && isLowSurrogate(a, a.length - end)) end -= 1;
  return [start, end];
}

/** Whether nothing but space stands there, and no new line. */
const isSpace = (text: string): boolean => text.trim() === "" && !text.includes("\n");

/** Whether words were put in the place of others; one that was only gone on with is still the same. */
const rewrites = (old: string, put: string) =>
  old.trim() !== "" && put.trim() !== "" && !put.startsWith(old);

/** `a` and `b` in a row, their words kept apart. */
const row = (a: string, b: string): string =>
  a !== "" && b !== "" && inWord(a, a.length - 1) && inWord(b, 0) ? `${a} ${b}` : a + b;

/**
 * Which words of `a` stay in `b`, and where they stand there: -1 for one that goes. As few change
 * as possible; null when these are more than {@link CHANGED_MAX}. The work grows with the changes
 * and not with the text (Myers, An O(ND) Difference Algorithm).
 */
function keptWords(a: readonly string[], b: readonly string[]): Int32Array | null {
  /** How far into `a` each diagonal has come, `CHANGED_MAX + 1` being the one both start on. */
  const reach = new Int32Array(2 * CHANGED_MAX + 3);
  const mid = CHANGED_MAX + 1;
  const steps: Int32Array[] = [];
  const comesFromAbove = (row: Int32Array, center: number, k: number, d: number) =>
    k === -d || (k !== d && row[center + k - 1]! < row[center + k + 1]!);
  for (let d = 0; d <= CHANGED_MAX; d += 1) {
    // What the last step has reached, for the way back.
    steps.push(reach.slice(mid - d - 1, mid + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = comesFromAbove(reach, mid, k, d) ? reach[mid + k + 1]! : reach[mid + k - 1]! + 1;
      while (x < a.length && x - k < b.length && a[x] === b[x - k]) x += 1;
      reach[mid + k] = x;
      if (x < a.length || x - k < b.length) continue;
      const kept = new Int32Array(a.length).fill(-1);
      for (let step = d, on = k; step >= 0; step -= 1) {
        const row = steps[step]!;
        const above = comesFromAbove(row, step + 1, on, step);
        const from = step === 0 ? 0 : row[step + 1 + (above ? on + 1 : on - 1)]! + (above ? 0 : 1);
        for (; x > from; x -= 1) kept[x - 1] = x - 1 - on;
        if (step === 0) break;
        on += above ? 1 : -1;
        x = row[step + 1 + on]!;
      }
      return kept;
    }
  }
  return null;
}

/** The changes that make `now` of `was`, in order, each of whole words. */
function editsOf(was: string, now: string): Edit[] {
  if (was === now) return [];
  let [start, end] = sameEnds(was, now);
  while (cutsWord(was, start) || cutsWord(now, start)) start -= 1;
  while (end > 0 && (cutsWord(was, was.length - end) || cutsWord(now, now.length - end))) end -= 1;
  const [old, put] = [was.slice(start, was.length - end), now.slice(start, now.length - end)];
  const whole = [{ from: start, to: was.length - end, put }];
  if (old === "" || put === "") return whole;
  const a = tokensOf(old);
  const b = tokensOf(put);
  const kept = keptWords(a, b);
  if (kept === null) return whole;
  const edits: Edit[] = [];
  let at = start;
  let open: Edit | null = null;
  /** What stands between the change before and the next one, when that is only space. */
  let gap = "";
  const close = () => {
    if (open !== null) edits.push(open);
    open = null;
    gap = "";
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && kept[i] === j) {
      // Words rewritten side by side are one change: with one of them gone, the space is too. Two
      // lines are not.
      const isBeside = open !== null && gap === "" && isSpace(a[i]!);
      if (isBeside && rewrites(was.slice(open!.from, open!.to), open!.put)) gap = a[i]!;
      else close();
      at += a[i]!.length;
      i += 1;
      j += 1;
      continue;
    }
    open ??= { from: at, to: at, put: "" };
    if (gap !== "") {
      open.put += gap;
      open.to = at;
      gap = "";
    }
    if (i < a.length && kept[i] === -1) {
      at += a[i]!.length;
      open.to = at;
      i += 1;
    } else {
      open.put += b[j]!;
      j += 1;
    }
  }
  close();
  return edits;
}

/** `was` from `from` to `to` with `edits` made in it. */
function madeIn(was: string, from: number, to: number, edits: readonly Edit[]): string {
  let text = "";
  let read = from;
  for (const edit of edits) {
    text += was.slice(read, edit.from) + edit.put;
    read = edit.to;
  }
  return text + was.slice(read, to);
}

/** Both wrote at one place: what stands there now, and where in it `mine` begins. */
function bothAt(theirs: string, mine: string, mineFirst: boolean): [text: string, mineAt: number] {
  if (theirs === "") return [mine, 0];
  if (mine === "" || mine === theirs) return [theirs, 0];
  const [first, second] = mineFirst ? [mine, theirs] : [theirs, mine];
  const next = second.replace(/^[ \t]+/, "");
  const line = first.endsWith("\n") || next.startsWith("\n") ? "" : "\n";
  const skipped = second.length - next.length;
  return [first + line + next, mineFirst ? 0 : first.length + line.length - skipped];
}

/** A stretch of a text that stands in another one: from `a` there to `b` here. */
interface Stretch {
  a: number;
  b: number;
  length: number;
}

/** The lines of `text` without the space around them, and where they begin. */
const linesOf = (text: string): { at: number; line: string }[] => {
  let next = 0;
  return text.split("\n").map((whole) => {
    const at = next + whole.length - whole.trimStart().length;
    next += whole.length + 1;
    return { at, line: whole.trim() };
  });
};

/**
 * What stays of `was` in `now` by whole lines, in order; and of a line that `begins` another one,
 * by how much of it.
 */
function keptLines(
  was: string,
  now: string,
  begins: (old: string, line: string) => number,
): Stretch[] {
  const [a, b] = [linesOf(was), linesOf(now)];
  // Two empty lines are not the same one.
  const namesOf = (lines: typeof a, side: string) =>
    lines.map(({ line }, i) => (line === "" ? `${side}\n${i}` : line));
  const same = keptWords(namesOf(a, "a"), namesOf(b, "b")) ?? new Int32Array(a.length).fill(-1);
  const kept: Stretch[] = [];
  let read = 0;
  for (const [i, { at, line }] of a.entries()) {
    let j = same[i]!;
    let length = line.length;
    if (j === -1 && line !== "") {
      const next = same.slice(i).find((k) => k !== -1) ?? b.length;
      j = b.findIndex((one, k) => k >= read && k < next && begins(line, one.line) > 0);
      length = j === -1 ? 0 : begins(line, b[j]!.line);
    }
    if (j === -1) continue;
    kept.push({ a: at, b: b[j]!.at, length });
    read = j + 1;
  }
  return kept;
}

/** The changes that make `now` of `was`, of which `kept` stays. */
function editsAround(was: string, now: string, kept: readonly Stretch[]): Edit[] {
  const edits: Edit[] = [];
  let [from, read] = [0, 0];
  for (const { a, b, length } of [...kept, { a: was.length, b: now.length, length: 0 }]) {
    const put = now.slice(read, b);
    if (a > from || put !== "") edits.push({ from, to: a, put });
    [from, read] = [a + length, b + length];
  }
  return edits;
}

/** How much of `old` a line keeps that goes on with it, up to a whole word; 0 for another line. */
function goesOn(old: string, line: string): number {
  if (!line.startsWith(old)) return 0;
  let { length } = old;
  while (length > 0 && (cutsWord(line, length) || cutsWord(old, length))) length -= 1;
  return length;
}

/** The changes from `was` to `now` where the other side has nothing left of `was`. */
const editsByLine = (was: string, now: string): Edit[] =>
  editsAround(was, now, keptLines(was, now, goesOn));

/** What `theirs` and `mine` have in common, by whole lines, and the beginnings of lines. */
function commonLines(theirs: string, mine: string): string {
  const words = (text: string) => tokensOf(text).filter((token) => token.trim() !== "").length;
  /** Two lines that begin alike are one when that is most of the shorter one. */
  const alike = (a: string, b: string): number => {
    let [length] = sameEnds(a, b);
    while (length > 0 && (cutsWord(a, length) || cutsWord(b, length))) length -= 1;
    return words(a.slice(0, length)) * 2 > Math.min(words(a), words(b)) ? length : 0;
  };
  return keptLines(theirs, mine, alike)
    .map(({ a, length }) => theirs.slice(a, a + length))
    .join("\n");
}

/** Two texts of which nobody can say where they began: both stay, and what they share is there once. */
export const joinUnknown = (theirs: string, mine: string): JoinedText =>
  joinText(commonLines(theirs, mine), theirs, mine);

/**
 * Where `message` stands in `text` in one piece, from the beginning of a line; -1 for nowhere.
 * Another line can begin with the same words, so one that ends with them comes first.
 */
function placeOf(text: string, message: string): number {
  const places: number[] = [];
  for (let at = text.indexOf(message); at !== -1; at = text.indexOf(message, at + 1)) {
    if (at === 0 || text[at - 1] === "\n") places.push(at);
  }
  const ends = (at: number) => at + message.length;
  return (
    places.find((at) => ends(at) === text.length || text[ends(at)] === "\n") ??
    places.find((at) => !cutsWord(text, ends(at))) ??
    places[0] ??
    -1
  );
}

/**
 * Whether `text` still has the `message`. `isNew`: the text goes by another name since, and what is
 * left of it can begin with a word that begins like a short message.
 */
export function holdsMessage(text: string, message: string, isNew: boolean): boolean {
  const at = placeOf(text, message);
  return at !== -1 && !(isNew && cutsWord(text, at + message.length));
}

/** Whether a line of `left` begins with the last word of `message`: another one's, which stayed. */
export function keepsLastWord(left: string, message: string): boolean {
  const word = tokensOf(message.trimEnd()).at(-1) ?? "";
  return word !== "" && linesOf(left).some(({ line }) => line.startsWith(word));
}

/**
 * `text` without the `message` that was sent from it. That goes in one piece, from where it begins a
 * line; in a text that has it in one piece no more, its whole lines go.
 *
 * What the sender typed on right behind it, without a space, is no part of its last word. `isOther`:
 * another one was in the middle of that word, and it stays whole.
 */
export function withoutMessage(text: string, message: string, isOther = false): JoinedText {
  if (message === "") return { text, place: (at) => at };
  const at = placeOf(text, message);
  let { length } = message;
  while (isOther && at !== -1 && length > 0 && cutsWord(text, at + length)) length -= 1;
  const here =
    at === -1 ? editsByLine(message, text) : editsAround(message, text, [{ a: 0, b: at, length }]);
  return joinEdits(message, [{ from: 0, to: message.length, put: "" }], here, true);
}

export function joinText(was: string, theirs: string, mine: string): JoinedText {
  if (theirs === was || theirs === mine) return { text: mine, place: (at) => at };
  const [areGone, isGone] = [theirs.trim() === "", mine.trim() === ""];
  const there = isGone ? editsByLine(was, theirs) : editsOf(was, theirs);
  const here = areGone ? editsByLine(was, mine) : editsOf(was, mine);
  return joinEdits(was, there, here, areGone);
}

/** The changes of both sides made in `was`; `areGone`: theirs took all of it away. */
function joinEdits(
  was: string,
  there: readonly Edit[],
  here: readonly Edit[],
  areGone: boolean,
): JoinedText {
  let text = "";
  /** Stretches of `mine` and where they stand in `text`. */
  const stretches: { from: number; length: number; at: number }[] = [];
  let read = 0;
  let mineRead = 0;
  const add = (piece: string): number => {
    text = row(text, piece);
    return text.length - piece.length;
  };
  const keep = (to: number) => {
    if (to === read) return;
    stretches.push({ from: mineRead, length: to - read, at: add(was.slice(read, to)) });
    mineRead += to - read;
    read = to;
  };
  let t = 0;
  let m = 0;
  while (t < there.length || m < here.length) {
    const from = Math.min(there[t]?.from ?? Infinity, here[m]?.from ?? Infinity);
    keep(from);
    // Everything that meets here, from both sides.
    let to = from;
    const theirs: Edit[] = [];
    const mine: Edit[] = [];
    const isRewritten = (edits: readonly Edit[]) =>
      edits.some((edit) => rewrites(was.slice(edit.from, edit.to), edit.put));
    const meets = (edit: Edit | undefined, others: readonly Edit[]): edit is Edit =>
      edit !== undefined &&
      (edit.from < to ||
        (edit.from === to &&
          ((to === from && edit.to >= to) ||
            (edit.put !== "" && others.some(({ put }) => put !== "")))) ||
        (isRewritten([edit]) && isRewritten(others) && isSpace(was.slice(to, edit.from))));
    for (;;) {
      const their = there[t];
      const my = here[m];
      if (meets(their, mine)) {
        theirs.push(their);
        to = Math.max(to, their.to);
        t += 1;
      } else if (meets(my, theirs)) {
        mine.push(my);
        to = Math.max(to, my.to);
        m += 1;
      } else break;
    }
    const versionOf = (edits: readonly Edit[]) =>
      isRewritten(theirs) && isRewritten(mine)
        ? madeIn(was, from, to, edits)
        : edits.reduce((text, { put }) => row(text, put), "");
    let their = versionOf(theirs);
    const my = versionOf(mine);
    // The same word with more letters: one of them is enough.
    const changes = (edits: readonly Edit[]) => edits.some((edit) => edit.to > edit.from);
    if (their !== "" && changes(theirs) && changes(mine) && my.startsWith(their)) their = my;
    const [firstOfTheirs, firstOfMine] = [theirs[0]?.from ?? from, mine[0]?.from ?? from];
    const [put, mineAt] = bothAt(
      their,
      my,
      firstOfMine < firstOfTheirs ||
        (firstOfMine === firstOfTheirs && their.startsWith("\n") && !my.startsWith("\n")),
    );
    const myLength = madeIn(was, from, to, mine).length;
    stretches.push({ from: mineRead, length: my.length, at: add(put) + mineAt });
    mineRead += myLength;
    read = to;
  }
  keep(was.length);

  // Theirs has gone, sent or deleted: the space that stood between it and mine goes too.
  const start = areGone ? text.length - text.trimStart().length : 0;
  const place = (at: number) => {
    const stretch =
      stretches.find(({ from, length }) => length > 0 && at <= from + length) ??
      stretches[stretches.length - 1]!;
    const within = Math.min(Math.max(0, at - stretch.from), stretch.length);
    return Math.min(Math.max(0, stretch.at + within - start), text.length - start);
  };
  return { text: text.slice(start), place };
}
