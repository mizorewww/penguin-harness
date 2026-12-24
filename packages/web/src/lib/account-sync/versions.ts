/**
 * Which writes a stored draft contains: for each page that wrote it, the number of its last write
 * whose words are in there. Two windows of a browser can write the same draft without having seen
 * each other's text; by this a page tells words that were taken away from words that the writer
 * never saw, whatever came first.
 *
 * A draft ends when it is emptied. What is written next is another one, by new writers, and names
 * the ended writes below zero: the same words typed again are new ones, while a writer who hasn't
 * heard of the end still counts them above zero. Ended writes have a room of their own. However
 * many there are, they take none from the draft's own, and say nothing of a write they don't name.
 */
import {
  allEnded,
  endedOf,
  liveOf,
  type Versions,
  type Writes,
} from "@prismshadow/penguin-server/api";
import { randomHex } from "../random-id";

export {
  allEnded,
  haveAllEnded,
  holdsWrites,
  versionsOf,
  type Versions,
  liveOf,
} from "@prismshadow/penguin-server/api";

/** Pages a draft remembers: the ones that wrote it last. */
const PAGES_MAX = 8;

const versionsWith = (ended: Writes, live: Writes): Versions =>
  Object.fromEntries([...ended.slice(-PAGES_MAX), ...live.slice(-PAGES_MAX)]);

/**
 * What a text joined from both contains: ended for one of them is ended, with every write of it
 * that either has seen. So a page that still writes on in the old draft knows its last words here.
 */
export function bothVersions(a: Versions = {}, b: Versions = {}): Versions {
  const lives = [...liveOf(a), ...liveOf(b)];
  const ended = new Map(Object.entries(allEnded(a, b)));
  const live = new Map<string, number>();
  for (const [page, write] of lives) {
    const end = ended.get(page);
    if (end !== undefined) {
      ended.delete(page);
      ended.set(page, Math.min(end, -write));
      continue;
    }
    const last = Math.max(write, live.get(page) ?? 0);
    // The ones that wrote last stand last.
    live.delete(page);
    live.set(page, last);
  }
  return versionsWith([...ended], [...live]);
}

/** `versions` once their draft was emptied. */
export const endedVersions = (versions: Versions): Versions =>
  versionsWith(
    [
      ...endedOf(versions),
      ...liveOf(versions).map(([page, write]): Writes[number] => [page, -Math.max(write, 1)]),
    ],
    [],
  );

/**
 * Whether the writer of a draft with the versions `a` knew everything one with `b` holds, and of
 * its end. Everyone knows of an end but those who go on with what has ended.
 */
export function contains(a: Versions, b: Versions): boolean {
  if (endedOf(b).some(([page]) => a[page]! >= 0)) return false;
  const live = liveOf(b);
  // A full list has forgotten who wrote before the pages it names, but not who wrote last.
  const isFull = liveOf(a).length >= PAGES_MAX;
  return live.every(([page, write], at) =>
    Object.hasOwn(a, page) ? Math.abs(a[page]!) >= write : isFull && at < live.length - 1,
  );
}

/** Whether `a` and `b` hold a write in common that `was` did not. */
export const shareWrites = (was: Versions = {}, a: Versions = {}, b: Versions = {}): boolean =>
  liveOf(a).some(([page, write]) => Math.min(write, b[page] ?? 0) > Math.abs(was[page] ?? 0));

/**
 * Long enough that no two writers ever draw the same one: a draft would take the words of one for
 * the other's. With a letter first: an object lists names that are whole numbers before all others.
 */
const newName = (): string => `w${randomHex(16)}`;

/** One who writes drafts: each box of each page is its own, and a new one for each draft. */
export class Writer {
  private name = newName();
  private writes = 0;

  /** `versions` with a new write; by a new name when what this one wrote is no part of them. */
  next(versions: Versions): Versions {
    if (this.writes > 0 && !(versions[this.name]! > 0)) {
      this.name = newName();
      this.writes = 0;
    }
    this.writes += 1;
    const others = liveOf(versions).filter(([page]) => page !== this.name);
    return versionsWith(endedOf(versions), [...others, [this.name, this.writes]]);
  }
}
