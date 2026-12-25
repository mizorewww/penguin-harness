/**
 * Joins what was typed in two boxes that show the same draft, on two devices or in two windows:
 * both began at `was`, one stands at `theirs` by now and the other at `mine`.
 *
 * A JOIN NEVER CUTS A LINE: every line that comes out is a whole line of one of the two, or one with
 * the words behind it that the other side added. What only one side changed reads as that side has
 * it, and what either side took away is gone. A line that both changed otherwise stands there twice,
 * as each has it. So does one that one side changed and the other
 * took away, sent or rubbed out: it stays as the first has it. Words can be there once too often
 * then; none is lost, and no sentence is torn, for nobody compares single words, which any two
 * sentences can have in common.
 */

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

/** With more lines changed than this, only those before the first and behind the last one stay. */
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

/**
 * Which lines of `a` stay in `b`, and where they stand there: -1 for one that goes. As few change
 * as possible; null when these are more than {@link CHANGED_MAX}. The work grows with the changes
 * and not with the text (Myers, An O(ND) Difference Algorithm).
 */
function keptLines(a: readonly string[], b: readonly string[]): Int32Array | null {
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

/** The lines of a text; an empty one has none. */
const linesOf = (text: string): string[] => (text.trim() === "" ? [] : text.split("\n"));

/** Where each line of `was` stands in `now`, the space around it aside; -1 for one that has gone. */
function placesOf(was: readonly string[], now: readonly string[]): Int32Array {
  const [a, b] = [was, now].map((lines) => lines.map((line) => line.trim())) as [
    string[],
    string[],
  ];
  const kept = keptLines(a, b);
  if (kept !== null) return kept;
  const places = new Int32Array(a.length).fill(-1);
  const most = Math.min(a.length, b.length);
  let start = 0;
  while (start < most && a[start] === b[start]) places[start] = start++;
  for (let end = 1; end <= most - start && a.at(-end) === b.at(-end); end += 1)
    places[a.length - end] = b.length - end;
  return places;
}

/** A line that one side wrote, and where in its text. */
interface NewLine {
  text: string;
  at: number;
}

/** The lines of `now` that are not of the old text, by how many lines of that they stand behind. */
function newLines(now: readonly string[], places: Int32Array): Map<number, NewLine[]> {
  const oldAt = new Map([...places].map((at, i) => [at, i]));
  const lines = new Map<number, NewLine[]>();
  let behind = 0;
  for (const [at, text] of now.entries()) {
    const old = oldAt.get(at);
    if (old !== undefined) behind = old + 1;
    else if (lines.has(behind)) lines.get(behind)!.push({ text, at });
    else lines.set(behind, [{ text, at }]);
  }
  return lines;
}

/** Whether something was put in front of `old`, or taken away there, and nothing else. */
function changesFront(old: string, line: string): boolean {
  const [short, long] = line.length < old.length ? [line, old] : [old, line];
  const at = long.length - short.length;
  return short !== "" && at > 0 && long.endsWith(short) && !cutsWord(long, at);
}

/** One line for two that both sides made of the line `old`; null for two that stay apart. */
function oneOf(their: string, my: string, old: string): string | null {
  const [a, b] = [their.trim(), my.trim()];
  const [short, long] = a.length < b.length ? [their, my] : [my, their];
  // One has written on further than the other.
  if (short.trim().startsWith(old) && long.trim().startsWith(short.trim())) return long;
  // One has changed how it begins, and the other has written on behind it.
  if (b.startsWith(old) && changesFront(old, a)) return their.trimEnd() + b.slice(old.length);
  if (a.startsWith(old) && changesFront(old, b)) return my.trimEnd() + a.slice(old.length);
  return null;
}

/** Where a caret at `column` of `line` stands in what became of that line. */
function columnIn(now: string, line: string, column: number): number {
  const rest = line.length - column;
  if (now.startsWith(line.slice(0, column)) && column > 0) return column;
  if (now.endsWith(line.slice(column)) && now.length >= rest) return now.length - rest;
  return Math.min(column, now.length);
}

/** The lines of which `joined` has fewer than what both sides kept and the one with more of it added. */
function missingLines(
  was: readonly string[],
  theirs: readonly string[],
  mine: readonly string[],
  joined: readonly string[],
): Map<string, number> {
  const [w, t, m, j] = [was, theirs, mine, joined].map((lines) => {
    const counts = new Map<string, number>();
    for (const line of lines) counts.set(line.trim(), (counts.get(line.trim()) ?? 0) + 1);
    return (line: string) => counts.get(line) ?? 0;
  }) as [Count, Count, Count, Count];
  const missing = new Map<string, number>();
  for (const line of new Set(mine.map((line) => line.trim()))) {
    if (line === "") continue;
    const isKept = t(line) >= w(line) && m(line) >= w(line);
    const least = isKept ? Math.max(t(line), m(line)) : t(line) + m(line) - w(line);
    if (j(line) < least) missing.set(line, least - j(line));
  }
  return missing;
}
type Count = (line: string) => number;

export function joinText(was: string, theirs: string, mine: string): JoinedText {
  if (theirs === was || theirs === mine) return { text: mine, place: (at) => at };
  const [a, t, m] = [linesOf(was), linesOf(theirs), linesOf(mine)];
  const [theirPlaces, myPlaces] = [placesOf(a, t), placesOf(a, m)];
  const theirNew = newLines(t, theirPlaces);
  const myNew = newLines(m, myPlaces);
  /** The lines that neither side has as they were. */
  const changed = a.flatMap((line, i) =>
    line.trim() !== "" && theirPlaces[i] === -1 && myPlaces[i] === -1 ? [line.trim()] : [],
  );
  const olds = changed.length > CHANGED_MAX ? [] : changed;
  const oldsOf = (line: string): string[] =>
    olds.filter((old) => line.trim().startsWith(old) || changesFront(old, line.trim()));
  const lines: string[] = [];
  /** Which line of the joined text each of mine is. */
  const mineAt = new Int32Array(m.length).fill(-1);
  /** Lines that are in a longer one now. */
  const merged: string[] = [];
  for (let i = 0; i <= a.length; i += 1) {
    // Written at one place, theirs come first.
    const first = lines.length;
    /** Their new lines here, by what they read and by the old line they were made of. */
    const same = new Map<string, number[]>();
    const madeOf = new Map<string, number[]>();
    for (const { text } of theirNew.get(i) ?? []) {
      const like = text.trim();
      if (like !== "") same.set(like, [...(same.get(like) ?? []), lines.length]);
      for (const old of oldsOf(text)) madeOf.set(old, [...(madeOf.get(old) ?? []), lines.length]);
      lines.push(text);
    }
    const isChanged = lines.length > first;
    /** Theirs that one of mine is in already: two of mine that read alike are two lines. */
    const used = new Set<number>();
    const isFree = (their: number) => !used.has(their);
    for (const { text, at } of myNew.get(i) ?? []) {
      let [to, one] = [same.get(text.trim())?.find(isFree), text];
      for (const old of to === undefined && isChanged ? oldsOf(text) : []) {
        const fits = (their: number) => isFree(their) && oneOf(lines[their]!, text, old) !== null;
        to = madeOf.get(old)?.find(fits);
        if (to === undefined) continue;
        one = oneOf(lines[to]!, text, old)!;
        merged.push(text);
        break;
      }
      if (to !== undefined) used.add(to);
      mineAt[at] = to ?? lines.length;
      lines[mineAt[at]!] = one;
    }
    if (i === a.length || myPlaces[i] === -1) continue;
    if (theirPlaces[i] === -1) {
      // They changed the line that a caret of mine can stand in.
      if (isChanged) mineAt[myPlaces[i]!] = first;
      continue;
    }
    const [their, my] = [t[theirPlaces[i]!]!, m[myPlaces[i]!]!];
    mineAt[myPlaces[i]!] = lines.length;
    lines.push(my === a[i] ? their : my);
  }
  // Which of several like lines is which, nobody can say, least of all where the two have them in
  // another order: one that is missing by their number comes last.
  const missing = missingLines(a, t, m, [...lines, ...merged]);
  for (let at = 0; at < m.length && missing.size > 0; at += 1) {
    const like = m[at]!.trim();
    const count = missing.get(like) ?? 0;
    // The last ones of mine.
    const isLast = count > 0 && m.slice(at).filter((line) => line.trim() === like).length <= count;
    if (!isLast) continue;
    mineAt[at] = lines.length;
    lines.push(m[at]!);
    if (count === 1) missing.delete(like);
    else missing.set(like, count - 1);
  }
  // Theirs has gone, sent or deleted: the empty lines between it and mine go too.
  const isLeft = lines.findIndex((line) => line.trim() !== "");
  const gone = t.length === 0 ? Math.max(0, isLeft) : 0;
  const text = lines.slice(gone).join("\n");
  const place = (at: number): number => {
    if (m.length === 0) return text.length;
    const before = mine.slice(0, at).split("\n");
    const my = before.length - 1;
    let from = my;
    while (from >= 0 && mineAt[from]! < gone) from -= 1;
    if (from < 0) return 0;
    const to = mineAt[from]!;
    const now = lines[to]!;
    const column = from === my ? columnIn(now, m[my]!, before[my]!.length) : now.length;
    return lines.slice(gone, to).reduce((sum, line) => sum + line.length + 1, 0) + column;
  };
  return { text, place };
}

/** What `theirs` and `mine` have in common: whole lines, and how two begin that are mostly alike. */
function commonLines(theirs: string, mine: string): string {
  const words = (text: string) => tokensOf(text).filter((token) => token.trim() !== "").length;
  const alike = (a: string, b: string): number => {
    let [length] = sameEnds(a, b);
    while (length > 0 && (cutsWord(a, length) || cutsWord(b, length))) length -= 1;
    return words(a.slice(0, length)) * 2 > Math.min(words(a), words(b)) ? length : 0;
  };
  const [t, m] = [linesOf(theirs), linesOf(mine)];
  const places = placesOf(t, m);
  let read = 0;
  return t
    .flatMap((line, i) => {
      if (places[i] !== -1) {
        read = places[i]! + 1;
        return [line];
      }
      const next = places.slice(i).find((at) => at !== -1) ?? m.length;
      const at = m.findIndex((my, k) => k >= read && k < next && alike(line, my) > 0);
      if (at === -1) return [];
      read = at + 1;
      return [line.slice(0, alike(line, m[at]!))];
    })
    .join("\n");
}

/** Two texts of which nobody can say where they began: both stay, and what they share is there once. */
export const joinUnknown = (theirs: string, mine: string): JoinedText =>
  joinText(commonLines(theirs, mine), theirs, mine);

const endsLine = (text: string, at: number): boolean => at === text.length || text[at] === "\n";

/**
 * Where `message` stands in `text` in one piece, from the beginning of a line; -1 for nowhere.
 * Another line can begin with the same words, so one that ends with them comes first.
 */
function placeOf(text: string, message: string): number {
  const places: number[] = [];
  for (let at = text.indexOf(message); at !== -1; at = text.indexOf(message, at + 1)) {
    if (at === 0 || text[at - 1] === "\n") places.push(at);
  }
  return (
    places.find((at) => endsLine(text, at + message.length)) ??
    places.find((at) => !cutsWord(text, at + message.length)) ??
    places[0] ??
    -1
  );
}

/** Whether every line of the `message` is still in `text`. */
export function holdsMessage(text: string, message: string): boolean {
  const lines = linesOf(message);
  return placesOf(lines, linesOf(text)).every((at, i) => at !== -1 || lines[i]!.trim() === "");
}

/**
 * `text` without the `message` that was sent from it. In one piece it goes by itself: its sender can
 * have typed on right behind it, without a space or a new line. With lines of others in between, or
 * some of it changed since, only its own lines go.
 */
export function withoutMessage(text: string, message: string): JoinedText {
  if (message === "") return { text, place: (at) => at };
  /** Behind the space at `at`, which stood between the message and what follows it. */
  const next = (at: number) => at + /^[^\S\n]*/.exec(text.slice(at))![0].length;
  let from = placeOf(text, message);
  if (from === -1) {
    // Lines of others stand between its own. Its sender can have typed on behind the last one.
    const last = message.slice(message.lastIndexOf("\n") + 1);
    const at = last.trim() === "" ? -1 : placeOf(text, last);
    const [cut, more] = [at + last.length, next(at + last.length)];
    if (at === -1 || endsLine(text, more)) return joinText(message, "", text);
    const left = joinText(message, "", `${text.slice(0, cut)}\n${text.slice(more)}`);
    const place = (caret: number) =>
      left.place(caret <= cut ? caret : cut + 1 + Math.max(0, caret - more));
    return { ...left, place };
  }
  let to = next(from + message.length);
  if (endsLine(text, to)) {
    // The line goes, and not only what stood in it.
    if (to < text.length) to += 1;
    else if (from > 0) from -= 1;
  }
  const place = (at: number) => (at <= from ? at : from + Math.max(0, at - to));
  return { text: text.slice(0, from) + text.slice(to), place };
}
