/**
 * This browser's cache of what the account keeps on the server — the Settings pages'
 * preferences and the unsent drafts — and the two signals that tie the cache to the account.
 *
 * The values live where they always did, under their `penguin.*` localStorage keys, because the
 * first frame needs them synchronously: the pre-paint script reads the theme from there, and a
 * composer mounts with its draft from there. What changed is who owns them. The account's copy
 * on the server is the truth; the cache is what this browser last knew of it (sync.ts).
 *
 * So there are two directions, and this module is the seam between them:
 *   - A user edit goes through {@link writeCached} (a preference) or {@link syncedStorage} (a
 *     draft), which write the cache and report the key, so sync.ts can carry it to the account.
 *   - The account's values are written into the cache by sync.ts directly, never through these
 *     two — a value that came from the account must not be reported back to it — and then
 *     {@link noteAccountApplied} tells every holder of an in-memory copy to read the cache again.
 *
 * A leaf: it imports nothing of the app that imports it, so the stores that report through it and the sync
 * module that listens can both import it without a cycle.
 */

import { draftsIn, hasWords, liveOf } from "@prismshadow/penguin-server/api";
import {
  Writer,
  allEnded,
  bothVersions,
  endedVersions,
  versionsOf,
  type Versions,
} from "./versions";

type Listener<T> = (value: T) => void;
/** `isOver`: words of a draft were sent, emptied or deleted with it. */
type WriteListener = (key: string, isOver: boolean) => void;

const writeListeners = new Set<WriteListener>();
const appliedListeners = new Set<Listener<void>>();

/**
 * Hears every cached key a user edit writes or removes: of a draft just before, for another window
 * can answer the words as soon as they are there. Returns the unsubscribe.
 */
export function subscribeCachedWrites(listener: WriteListener): () => void {
  writeListeners.add(listener);
  return () => void writeListeners.delete(listener);
}

function noteWrite(key: string, isOver = false): void {
  for (const listener of [...writeListeners]) listener(key, isOver);
}

/**
 * Writes (or, with null, removes) a cached preference as a user edit. The storage call is made
 * as it is — a full quota or blocked site data throws to the caller, which already decides what
 * a failed write means for its control — and only a write that happened is reported.
 */
export function writeCached(key: string, value: string | null): void {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
  noteWrite(key);
}

/**
 * What the account has yet to be told of a cached draft, kept in the draft itself: every window of
 * the browser, and the page after a reload, goes by the same. A draft without it is as the account
 * has it.
 */
export interface Unsaved {
  /** The draft as the account held it when the edit began, as JSON text; null for none. */
  was: string | null;
  /** Saves without an answer: any of them can have got through. The first and the last one. */
  tried: Array<string | null>;
  /** The writers whose words were sent or emptied since. */
  ended: Versions;
  /** Whose edit it is: the key of a reply's form answers doesn't say. */
  user: string;
}

/** A cached draft: its own JSON text, null when it was emptied or never there. */
export interface CachedDraft {
  json: string | null;
  unsaved?: Unsaved;
}

/** An emptied draft, by the versions that went; one that was deleted along with its conversation. */
const EMPTIED = "emptied";
const FORGOTTEN = "forgotten";
const isRecord = (json: string): boolean =>
  json === "null" || json.startsWith(`{"${EMPTIED}":`) || json.startsWith(`{"${FORGOTTEN}":`);

// Always the last field, or the last entry of a list, where pages of earlier versions pass it by.
// Inside a draft's own strings the quotes are escaped, so that no text can read like it.
const UNSAVED = '"unsaved":{"was":';

/**
 * The draft's text as it is stored, without what is said about it. A page of an earlier version can
 * have added fields behind that, or have sent it to the account along with the draft.
 */
function split(stored: string): [json: string, unsaved?: Unsaved] {
  if (!stored.includes(UNSAVED)) return [stored];
  const value = JSON.parse(stored) as Fields | Fields[];
  if (Array.isArray(value)) {
    const left = value.filter((entry) => entry.unsaved === undefined);
    return [JSON.stringify(left), value.find((entry) => entry.unsaved)?.unsaved as Unsaved];
  }
  const { unsaved, ...draft } = value;
  return [JSON.stringify(draft), unsaved as Unsaved];
}

export function readCached(stored: string | null): CachedDraft {
  if (stored === null) return { json: null };
  const [json, unsaved] = split(stored);
  return { json: isRecord(json) ? null : json, ...(unsaved && { unsaved }) };
}

/** `json` with `unsaved` in it. */
function withUnsaved(json: string, unsaved: Unsaved | undefined): string {
  if (unsaved === undefined) return json;
  const { was, tried, ended, user } = unsaved;
  const field = `"unsaved":${JSON.stringify({ was, tried, ended, user })}`;
  const isList = json.startsWith("[");
  const comma = json.length > 2 ? "," : "";
  return json.slice(0, -1) + comma + (isList ? `{${field}}]` : `${field}}`);
}

/**
 * Whether `stored` is a draft that was sent or emptied: the versions that went with it, or true
 * when it doesn't say, as with a page that knows of none.
 */
export function emptiedOf(stored: string | null): Versions | boolean {
  if (stored === "null") return true;
  if (stored === null || !stored.startsWith(`{"${EMPTIED}":`)) return false;
  return versionsOf({ v: (JSON.parse(stored) as Record<string, unknown>)[EMPTIED] }) ?? true;
}

type Fields = Record<string, unknown>;

const parsed = (json: string | null): unknown => {
  try {
    return JSON.parse(json ?? "null");
  } catch {
    return null;
  }
};

/** The versions in a stored draft's text. */
export const storedVersions = (json: string | null): Versions | undefined =>
  versionsOf(parsed(json));

/** Writes `draft` as the cached one. A full quota throws. */
export function writeDraft(key: string, { json, unsaved }: CachedDraft): void {
  if (json !== null) return localStorage.setItem(key, withUnsaved(split(json)[0], unsaved));
  emptyDraft(key, EMPTIED, unsaved);
}

/**
 * The other windows of this browser hear that a draft was emptied from the value it has then: one
 * that only goes away has lost its conversation, and a page that still shows its words keeps them.
 * A page of an earlier version knows the plain "null" alone. The value stays until the account has
 * heard of it as well.
 */
function emptyDraft(key: string, as: string, unsaved: Unsaved | undefined): void {
  const stored = localStorage.getItem(key);
  const { json } = readCached(stored);
  const gone = emptiedOf(stored);
  const went = storedVersions(json) ?? (typeof gone === "object" ? gone : {});
  if (json !== null && as === EMPTIED) {
    if (liveOf(went).length > 0) localStorage.setItem(key, JSON.stringify({ [as]: went }));
    localStorage.setItem(key, "null");
  }
  if (unsaved === undefined) localStorage.removeItem(key);
  else localStorage.setItem(key, withUnsaved(JSON.stringify({ [as]: went }), unsaved));
}

const writer = new Writer();

/**
 * `next` as it goes into the cache in the place of `before`, and the draft's writers that have
 * `ended` by then: a draft without its words has ended, and words that no living writer stands for,
 * or that changed under the same writes, have a new one. So what a draft holds can be told from its
 * versions alone, whoever wrote it.
 */
export function settleVersions(
  next: string | null,
  before: string | null,
  ended: Versions,
): { json: string | null; ended: Versions } {
  const [now, was] = [parsed(next), parsed(before)];
  const olds = new Map(entriesOf(was));
  let all = ended;
  for (const [id, draft] of entriesOf(now)) {
    const old = olds.get(id);
    const oldV = versionsOf(old);
    // One that names none was made from the draft it takes the place of.
    const v = versionsOf(draft) ?? oldV;
    olds.delete(id);
    const isOver = old !== undefined && hasWords(old) && !hasWords(draft);
    const over = isOver ? allEnded(...[oldV, v].map((had) => endedVersions(had ?? {}))) : {};
    all = allEnded(all, over);
    const own = bothVersions(v, all);
    const live = liveOf(own);
    const isSame = JSON.stringify(live) === JSON.stringify(liveOf(oldV));
    if (hasWords(draft) && (live.length === 0 || (isSame && old!.text !== draft.text)))
      draft.v = writer.next(own);
    else if (Object.keys(own).length > 0) draft.v = own;
  }
  // What has gone from a list, or altogether.
  for (const old of olds.values()) all = allEnded(all, endedVersions(versionsOf(old) ?? {}));
  const isPlain = next === null || draftsIn(now).every((draft) => !("v" in draft));
  return { json: isPlain ? next : JSON.stringify(now), ended: all };
}

/** The drafts of a stored value by the entry they stand in; a box has one. */
const entriesOf = (value: unknown): Array<[id: unknown, draft: Fields]> =>
  Array.isArray(value)
    ? value.flatMap((entry) =>
        draftsIn([entry]).map((draft): [unknown, Fields] => [entry.id, draft]),
      )
    : draftsIn(value).map((draft) => ["", draft]);
/** Whose drafts are edited here, by sync.ts; null while nobody is signed in. */
let user: string | null = null;
export const setDraftUser = (userId: string | null): void => void (user = userId);

/** A draft as someone here has it now: `next`, or null once it was sent, emptied or `forgotten`. */
function edit(key: string, next: string | null, as = EMPTIED): void {
  if (readCached(localStorage.getItem(key)).json === next) return;
  noteWrite(key);
  const stored = localStorage.getItem(key);
  const { json: before, unsaved } = readCached(stored);
  const gone = emptiedOf(stored);
  const known = unsaved?.ended ?? (typeof gone === "object" ? gone : {});
  const { json, ended } = settleVersions(next, before, known);
  if (Object.keys(ended).some((name) => !Object.hasOwn(known, name))) noteWrite(key, true);
  if (user === null) return writeDraft(key, { json, unsaved });
  const own = unsaved?.user === user ? unsaved : { was: before, tried: [], user };
  if (json === null) return emptyDraft(key, as, { ...own, ended });
  try {
    writeDraft(key, { json, unsaved: { ...own, ended } });
  } catch {
    // No room for where the edit began: without that, words can come twice, but none are lost.
    writeDraft(key, { json, unsaved: { was: null, tried: [], ended, user } });
  }
}

/** Forgets the draft of something that was deleted; see {@link emptyDraft}. */
export function forgetCachedDraft(key: string): void {
  try {
    edit(key, null, FORGOTTEN);
  } catch {
    // Blocked site data: there is no draft either.
  }
}

/**
 * The storage the draft modules read and write through: `localStorage`, with every write and
 * removal that changes something reported: a page writes its draft on many occasions, and one that
 * says what is there already is no edit. Resolved on each call rather than captured, because merely
 * touching `localStorage` throws where site data is blocked — the callers already catch that.
 *
 * An emptied draft reads as what {@link emptiedOf} knows, until the account has heard of it.
 */
export const syncedStorage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = {
  getItem: (key) => {
    const stored = localStorage.getItem(key);
    return stored === null ? null : split(stored)[0];
  },
  setItem: (key, value) => edit(key, value),
  removeItem: (key) => edit(key, null),
};

/**
 * Hears that the account's values were just written into this browser's cache: anything holding
 * a copy of a cached value in memory reads it again. Returns the unsubscribe.
 */
export function subscribeAccountApplied(listener: () => void): () => void {
  appliedListeners.add(listener);
  return () => void appliedListeners.delete(listener);
}

/** Called by sync.ts after it wrote the account's values into the cache. */
export function noteAccountApplied(): void {
  for (const listener of [...appliedListeners]) listener();
}
