/**
 * Keeping this browser's cache (cache.ts) and the account's copy on the server in step: the
 * Settings pages' preferences (prefs.ts) and the unsent drafts (drafts.ts).
 *
 * THE ACCOUNT IS THE TRUTH; THE CACHE IS FOR THE FIRST FRAME. On sign-in — a page load with a
 * session, or a login — {@link startAccountSync} reads the account's preferences and drafts and
 * writes them into the cache before the signed-in app renders (the auth provider waits for it),
 * so the theme does not flash and every composer mounts with the account's draft. The server's
 * imported theme packs are read beside them (theme-packs.ts), so a stored pack is linked in the
 * same render that adopts the account's choice of it. The wait is
 * bounded: past {@link SYNC_WAIT_MS} the app renders from the cache as it stands, and drafts that
 * arrive later are not applied over composers already on screen (preferences still are: their
 * providers re-read). From then on an edit is written to the cache at once — typing never waits
 * on the network — and carried to the account a moment later, batched. Of two preferences the
 * last write wins.
 *
 * NOBODY'S WORDS ARE OVERWRITTEN, AND NONE THAT WERE SENT COME BACK. A draft names the writes it
 * contains (versions.ts), and the server alone decides by them (`judgeSave`): it takes a save that
 * contains what is stored, never one with words that were sent or emptied since. Any other it hands
 * back with what it holds; the words of both are joined here (drafts.ts `reconcile`), the open box
 * takes them in (watchDraft), and the result goes up. The account tells the person's pages which
 * drafts have changed (`drafts_changed`): one that shows such a draft reads it once the other side
 * pauses, so that all of them end with the same text and nothing more is sent.
 *
 * AN EDIT THE ACCOUNT HAS NOT ACKNOWLEDGED IS PENDING, and pending survives a reload. A draft says
 * so itself, with the state its edit began at (cache.ts `Unsaved`), so that all windows of the
 * browser see it as it is; the names of preferences stand in a journal
 * (`penguin.syncPending.<user>`). The next sign-in keeps such a value instead of overwriting it
 * with the account's older one, and sends it again. That is what makes "the account wins" safe
 * offline, across a crash, and for a draft too large for the account (which stays pending, and so
 * stays in the one browser it was typed in).
 *
 * THE ONE-TIME IMPORT. Before this, preferences and drafts lived only in the browser. The first
 * sign-in on a browser after the upgrade hands them to the account: its preferences when the
 * account holds none yet (marker `penguin.prefsImported`, one per browser, so a second account
 * signing in on the same browser never receives the first one's), and the user's drafts the
 * account does not have (marker `penguin.draftsImported.<user>`). Both markers are install-scoped
 * (lib/install-scope.ts), so a browser pointed at a wiped data root imports again rather than
 * resetting everything to defaults. Remove the import — the two markers, `importing` in
 * prefs.ts and drafts.ts, and their tests — in 0.3.0 (changelog
 * 2026-10-26-backward-compatibility).
 */
import type {
  DraftsPatchResponse,
  DraftsResponse,
  ServerEvent,
  UiPrefs,
} from "@prismshadow/penguin-server/api";
import {
  DRAFTS_PATCH_MAX_ENTRIES,
  DRAFT_VALUE_MAX_CHARS,
  draftMark,
} from "@prismshadow/penguin-server/api";
import * as api from "../../api/endpoints";
import { ApiError } from "../../api/client";
import { subscribeUserEvents } from "../amsp/user-events";
import {
  emptiedOf,
  noteAccountApplied,
  readCached,
  setDraftUser,
  storedVersions,
  subscribeCachedWrites,
  writeDraft,
  type CachedDraft,
  type Unsaved,
} from "./cache";
import { readThemePacks } from "./theme-packs";
import {
  accountKeyOf,
  cacheKeyOf,
  endedBeyond,
  newHere,
  planDrafts,
  reconcile,
  type AccountDraft,
} from "./drafts";
import { isSending, kindOf } from "./join-drafts";
import { haveAllEnded, holdsWrites, type Versions } from "./versions";
import {
  BACKGROUND_IMAGE,
  BACKGROUND_IMAGE_ID_KEY,
  BACKGROUND_IMAGE_KEY,
  SYNCED_PREFS,
  pendingPrefOfKey,
  planPrefs,
} from "./prefs";
import type { PendingPref } from "./prefs";

/** How long the signed-in app waits for the account before it renders from the cache. */
export const SYNC_WAIT_MS = 3000;
/** How long a preference edit waits for company before it is sent. */
export const PREF_FLUSH_MS = 400;
/** How long a draft edit waits for company: drafts change as fast as someone types. */
export const DRAFT_FLUSH_MS = 1000;
/** How long the other side pauses before what it wrote is read into an open box. */
export const DRAFT_READ_MS = 1000;
/** How long a draft is left alone while a message is on its way out of it on another device. */
const SENDING_WAIT_MS = 60_000;
/**
 * How often a draft goes up again without an edit of this page's own. Joining takes one or two; more
 * means that two sides don't agree, which must end in rest and not in asking for ever. The words
 * stay here, unsaved, and go up with the next edit or the next start.
 */
export const DRAFT_ASKS_MAX = 20;
/** Retry delays after a send that did not reach the account, longest last and then repeated. */
const RETRY_MS = [5000, 30000, 120000] as const;

/** This browser has handed its preferences to an account on this data root. */
export const PREFS_IMPORTED_KEY = "penguin.prefsImported";
/** This browser has handed `userId`'s drafts to their account on this data root. */
export const draftsImportedKey = (userId: string): string => `penguin.draftsImported.${userId}`;
/** `userId`'s edits the account has not acknowledged yet. */
export const syncPendingKey = (userId: string): string => `penguin.syncPending.${userId}`;

interface SyncState {
  userId: string;
  /** Preference fields with an unacknowledged edit. */
  prefs: Set<PendingPref>;
  /** The account's draft keys that this page has to save. */
  drafts: Set<string>;
  /** Edits per field, so a send only clears what it carried (an edit during the send stays pending). */
  edits: Map<string, number>;
  /** Saves put off while a message is on its way out of the draft: since when, and until when. */
  putOff: Map<string, { since: number; until: number }>;
  /** Answered saves of a draft since this page last edited it itself (`DRAFT_ASKS_MAX`). */
  asks: Map<string, number>;
  /** Cached drafts written by any window of the browser since the account was last asked. */
  touched: Set<string>;
  /** The drafts the account is being asked for: "all" at the start. What it answers can be older than what it tells meanwhile. */
  asked: string | null;
  /** Drafts that were changed elsewhere and not read here since: the mark of the last change. */
  behind: Map<string, string | null>;
  readTimer: ReturnType<typeof setTimeout> | null;
  /** Whether drafts that arrive now may still be written into the cache (before the app renders). */
  draftsOpen: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  dueAt: number;
  sending: Promise<void> | null;
  again: boolean;
  failures: number;
}

let state: SyncState | null = null;
/**
 * Preferences changed while nobody was signed in — the language or the theme picked on the login
 * page. Whoever signs in next made that choice, so it becomes their pending edit.
 */
const signedOutEdits = new Set<PendingPref>();

// ----------------------------------------------------------------- raw cache access
// The account's values go into the cache through these, never through cache.ts: a value that
// came from the account must not be reported back to it as an edit.

function rawGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function rawSet(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Quota or blocked site data: the cache misses this value and the next sign-in tries again.
  }
}

/** Every cached key and its value. */
function cachedEntries(): Map<string, string> {
  const out = new Map<string, string>();
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      const value = key === null ? null : localStorage.getItem(key);
      if (key !== null && value !== null) out.set(key, value);
    }
  } catch {
    // Unreadable store: nothing cached.
  }
  return out;
}

// ------------------------------------------------------------------------ the journal

/** Preferences alone; `drafts` and `starts` are of pages from before a draft said it itself. */
interface Journal {
  prefs: PendingPref[];
  drafts: string[];
  starts: Record<string, Partial<Unsaved> | undefined>;
}

function readJournal(userId: string): Journal {
  try {
    const { prefs, drafts, starts } = JSON.parse(rawGet(syncPendingKey(userId)) ?? "{}");
    const strings = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
    const known = new Set<string>([BACKGROUND_IMAGE, ...SYNCED_PREFS.map((p) => p.field)]);
    return {
      prefs: strings(prefs).filter((p): p is PendingPref => known.has(p)),
      drafts: strings(drafts),
      starts: starts ?? {},
    };
  } catch {
    return { prefs: [], drafts: [], starts: {} };
  }
}

/** Writes this page's unacknowledged preferences down, and what an earlier page noted of drafts into these. */
function writeJournal(s: SyncState): void {
  const { drafts, starts } = readJournal(s.userId);
  for (const key of drafts) {
    const cacheKey = cacheKeyOf(key, s.userId);
    if (cacheKey === null) continue;
    const { json, unsaved } = cachedDraft(cacheKey);
    // Where that edit began may be written nowhere: then the words of both sides stay.
    const { was = null, tried = [] } = starts[key] ?? {};
    if (!unsaved) store(cacheKey, { json, unsaved: { ...newHere(s.userId), was, tried } });
  }
  const none = s.prefs.size === 0;
  rawSet(
    syncPendingKey(s.userId),
    none ? null : JSON.stringify({ prefs: [...s.prefs], drafts: [] }),
  );
}

/** A page of an earlier version may have written the draft that is about to change here. */
function adoptEdits(s: SyncState): void {
  if (readJournal(s.userId).drafts.length > 0) writeJournal(s);
}

const cachedDraft = (cacheKey: string): CachedDraft => readCached(rawGet(cacheKey));

/** Writes a draft into the cache, not as an edit. */
function store(cacheKey: string, draft: CachedDraft): void {
  state?.touched.add(cacheKey);
  try {
    writeDraft(cacheKey, draft);
  } catch {
    // Quota or blocked site data: what was there stays, and is compared again next time.
  }
}

// ---------------------------------------------------------------------------- edits

function markEdit(s: SyncState, name: string): void {
  s.edits.set(name, (s.edits.get(name) ?? 0) + 1);
}

/** A user edit of a cached key: track it and schedule the send. */
function onCachedWrite(key: string, isOver: boolean): void {
  const pref = pendingPrefOfKey(key);
  if (pref !== null) {
    // A new image makes the cached id a lie until the account answers with the new one.
    if (pref === BACKGROUND_IMAGE) rawSet(BACKGROUND_IMAGE_ID_KEY, null);
    if (state === null) {
      signedOutEdits.add(pref);
      return;
    }
    state.prefs.add(pref);
    markEdit(state, pref);
    writeJournal(state);
    schedule(state, PREF_FLUSH_MS);
    return;
  }
  if (state === null) return;
  const draftKey = accountKeyOf(key, state.userId);
  if (draftKey === null) return;
  adoptEdits(state);
  if (!isTelling) state.asks.delete(draftKey);
  state.drafts.add(draftKey);
  state.touched.add(key);
  state.putOff.delete(draftKey);
  // Nobody types on in what is over, and the page may close: other devices would still show it.
  schedule(state, isOver ? 0 : DRAFT_FLUSH_MS);
}

subscribeCachedWrites(onCachedWrite);

function schedule(s: SyncState, delayMs: number): void {
  const due = Date.now() + delayMs;
  if (s.timer !== null && s.dueAt <= due) return;
  if (s.timer !== null) clearTimeout(s.timer);
  s.dueAt = due;
  s.timer = setTimeout(() => {
    s.timer = null;
    void send(s);
  }, delayMs);
}

// ----------------------------------------------------------------------------- sending

/** Whether a refusal says the request itself is wrong, so sending it again cannot help. */
function refusedForGood(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    err.status >= 400 &&
    err.status < 500 &&
    ![401, 408, 409, 429].includes(err.status)
  );
}

/** Clears the preferences a successful send carried, unless they were edited again meanwhile. */
function settle(s: SyncState, sent: ReadonlyMap<PendingPref, number>): void {
  for (const [name, edits] of sent) if (s.edits.get(name) === edits) s.prefs.delete(name);
  writeJournal(s);
}

async function sendPrefs(s: SyncState): Promise<void> {
  const fields = [...s.prefs].filter((f) => f !== BACKGROUND_IMAGE);
  if (fields.length > 0) {
    const sent = new Map(fields.map((f) => [f, s.edits.get(f)!]));
    const patch: Record<string, unknown> = {};
    for (const pref of SYNCED_PREFS) {
      if (!fields.includes(pref.field)) continue;
      const cached = rawGet(pref.key);
      // A value garbled in the cache clears the account's rather than travelling on.
      patch[pref.field] = cached === null ? null : (pref.toAccount(cached) ?? null);
    }
    try {
      await api.putPrefs(patch as UiPrefs);
      settle(s, sent);
    } catch (err) {
      if (!refusedForGood(err)) throw err;
      settle(s, sent);
    }
  }
  if (s.prefs.has(BACKGROUND_IMAGE)) {
    const sent = new Map([[BACKGROUND_IMAGE, s.edits.get(BACKGROUND_IMAGE)!] as const]);
    const image = rawGet(BACKGROUND_IMAGE_KEY);
    try {
      const { imageId } = await api.putBackgroundImage({ image });
      if (rawGet(BACKGROUND_IMAGE_KEY) === image) rawSet(BACKGROUND_IMAGE_ID_KEY, imageId);
      settle(s, sent);
    } catch (err) {
      if (!refusedForGood(err)) throw err;
      settle(s, sent);
    }
  }
}

/** A draft on its way to the account, as it was in the cache then. */
interface Save {
  key: string;
  cacheKey: string;
  json: string | null;
  unsaved: Unsaved;
}

async function sendDrafts(s: SyncState): Promise<void> {
  const now = Date.now();
  const due = [...s.drafts].filter((key) => {
    const wait = s.putOff.get(key);
    if (wait === undefined || wait.until <= now) return true;
    schedule(s, wait.until - now);
    return false;
  });
  for (let at = 0; at < due.length && state === s; at += DRAFTS_PATCH_MAX_ENTRIES)
    await save(s, due.slice(at, at + DRAFTS_PATCH_MAX_ENTRIES));
}

async function save(s: SyncState, keys: string[]): Promise<void> {
  const saves = keys.flatMap((key): Save[] => {
    const cacheKey = cacheKeyOf(key, s.userId) ?? "";
    const { json, unsaved } = cachedDraft(cacheKey);
    // Another window of the browser has saved it, or it has been asked for often enough.
    if (unsaved === undefined || (s.asks.get(key) ?? 0) >= DRAFT_ASKS_MAX) s.drafts.delete(key);
    // Too large for the account: it stays pending, and so stays in this browser.
    else if ((json?.length ?? 0) <= DRAFT_VALUE_MAX_CHARS)
      return [{ key, cacheKey, json, unsaved }];
    return [];
  });
  if (saves.length === 0) return;
  const by = <T>(value: (save: Save) => T) =>
    Object.fromEntries(saves.map((save) => [save.key, value(save)]));
  // Written down before they go: a save can get through and its answer not.
  for (const { cacheKey, json, unsaved } of saves) {
    const tried = [...new Set([...unsaved.tried.slice(0, 1), json])];
    if (tried.join() !== unsaved.tried.join())
      store(cacheKey, { json, unsaved: { ...unsaved, tried } });
  }
  let answer: DraftsPatchResponse | undefined;
  try {
    answer = await api.patchDrafts({
      drafts: by(({ json }) => (json === null ? null : (JSON.parse(json) as unknown))),
      known: by(({ unsaved: { was, tried } }) => [...new Set([was, ...tried].map(draftMark))]),
      ended: by(({ unsaved }) => unsaved.ended),
    });
  } catch (err) {
    if (!refusedForGood(err)) throw err;
    if (state !== s) return;
    // One that the account can't take keeps no other back. It stays in this browser.
    if (saves.length > 1) for (const { key } of saves) await save(s, [key]);
    else s.drafts.delete(saves[0]!.key);
    return;
  }
  // Signed out meanwhile: the drafts say themselves that they are pending.
  if (state !== s) return;
  const { held = {}, ended = {} } = answer ?? {};
  for (const sent of saves) {
    s.asks.set(sent.key, (s.asks.get(sent.key) ?? 0) + 1);
    if (Object.hasOwn(held, sent.key)) {
      const json = held[sent.key] == null ? null : JSON.stringify(held[sent.key]);
      takeIn(s, sent.key, { json, ended: ended[sent.key] ?? {} });
    } else accountTook(s, sent);
  }
}

/** The account has taken `sent`. What was typed here since began at that. */
function accountTook(s: SyncState, { key, cacheKey, json, unsaved: before }: Save): void {
  s.putOff.delete(key);
  hasRead(s, key, json);
  const { json: now, unsaved } = cachedDraft(cacheKey);
  if (unsaved === undefined) return void s.drafts.delete(key);
  const ended = endedBeyond(unsaved.ended, before.ended);
  if (now === json && Object.keys(ended).length === 0) {
    s.drafts.delete(key);
    return store(cacheKey, { json });
  }
  // Another window can have heard already that the account took a later one.
  const { was } = unsaved;
  const isLater =
    was === before.was ||
    holdsWrites(storedVersions(json), storedVersions(was)) ||
    haveAllEnded(storedVersions(was), before.ended);
  store(cacheKey, {
    json: now,
    unsaved: isLater ? { ...unsaved, was: json, tried: [], ended } : unsaved,
  });
}

/** This page knows that the account held `json`: another change can have been told of before. */
function hasRead(s: SyncState, key: string, json: string | null): void {
  if (s.behind.get(key) === draftMark(json)) s.behind.delete(key);
  else if (behindOnScreen(s).includes(key)) readSoon(s, DRAFT_READ_MS);
}

/** The account holds `theirs` of the draft `key`, changed elsewhere: its words join the ones here. */
function takeIn(s: SyncState, key: string, theirs: AccountDraft): void {
  const cacheKey = cacheKeyOf(key, s.userId);
  if (cacheKey === null) return;
  const now = Date.now();
  const since = s.putOff.get(key)?.since ?? now;
  const { json: before, unsaved } = cachedDraft(cacheKey);
  if (unsaved === undefined) {
    // Another window has settled it, with an answer that may be newer than this one.
    s.drafts.delete(key);
    s.behind.set(key, null);
    if (behindOnScreen(s).includes(key)) readSoon(s, 0);
    return;
  }
  const isLate = now - since >= SENDING_WAIT_MS;
  const joined = reconcile(key, { json: before, unsaved }, theirs, isLate);
  if (joined === undefined) {
    // The device that sends says so when it is done; asking again is for one that is gone.
    const wait = isLate ? RETRY_MS[1] : RETRY_MS[0];
    s.putOff.set(key, { since, until: now + wait });
    schedule(s, wait);
    return;
  }
  s.putOff.delete(key);
  hasRead(s, key, theirs.json);
  if (joined.unsaved === undefined) s.drafts.delete(key);
  else {
    s.drafts.add(key);
    schedule(s, 0);
  }
  store(cacheKey, joined);
  if (joined.json !== before) tellOfAccount(key, cacheKey, before, joined.json, theirs.ended);
}

// ------------------------------------------------------------------ changed elsewhere

/** A cached draft was changed by another device or another window. */
export interface DraftChange {
  from: "account" | "window";
  /** What the cache held until then. */
  before: string | null;
  /**
   * Its words were sent or deleted, and nothing of it is left: the versions that went, if known. Of
   * a draft that is there: the writers whose words are over, which it need not name itself.
   */
  gone: Versions | boolean;
}

/** The account's draft `key` took the place of `before` in the cache. */
function tellOfAccount(
  key: string,
  cacheKey: string,
  before: string | null,
  json: string | null,
  ended: Versions = {},
  isUnnamed = false,
): void {
  const isAnyOver = Object.keys(ended).length > 0;
  const gone = json !== null ? isAnyOver && ended : isUnnamed || (storedVersions(before) ?? true);
  tellWatchers(key, cacheKey, { from: "account", before, gone });
}

const watchers = new Map<string, Set<(change: DraftChange) => void>>();
/** While boxes take a change in: what they store then is no edit of the person's. */
let isTelling = false;

function tellWatchers(key: string, cacheKey: string, change: DraftChange): void {
  // The list of parked drafts has a copy in memory.
  if (kindOf(key) === "parked") noteAccountApplied();
  isTelling = true;
  try {
    for (const listener of [...(watchers.get(cacheKey) ?? [])]) listener(change);
  } finally {
    isTelling = false;
  }
}

/**
 * Hears that another device or another window of this browser changed the cached draft `cacheKey`,
 * which its box is about to show. Returns the unsubscribe.
 */
export function watchDraft(cacheKey: string, listener: (change: DraftChange) => void): () => void {
  const listeners = watchers.get(cacheKey) ?? new Set();
  watchers.set(cacheKey, listeners);
  listeners.add(listener);
  const key = state === null ? null : accountKeyOf(cacheKey, state.userId);
  if (state !== null && key !== null && state.behind.has(key)) readSoon(state, 0);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) watchers.delete(cacheKey);
  };
}

/** The drafts on screen that were changed elsewhere since they were read. */
const behindOnScreen = (s: SyncState): string[] =>
  [...s.behind.keys()].filter((key) => watchers.has(cacheKeyOf(key, s.userId) ?? ""));

function readSoon(s: SyncState, delayMs: number): void {
  if (s.readTimer !== null) clearTimeout(s.readTimer);
  s.readTimer = setTimeout(() => {
    s.readTimer = null;
    void readBehind(s);
  }, delayMs);
}

async function readBehind(s: SyncState): Promise<void> {
  let isWaiting = false;
  for (const key of behindOnScreen(s)) {
    const cacheKey = cacheKeyOf(key, s.userId);
    if (cacheKey === null) continue;
    const mark = s.behind.get(key) ?? null;
    s.behind.delete(key);
    // By the time of the answer the account can have that edit, and the note of it is gone.
    adoptEdits(s);
    s.touched.delete(cacheKey);
    const cached = rawGet(cacheKey);
    s.asked = key;
    const answer = await api.getDrafts(key).catch(() => null);
    s.asked = null;
    if (state !== s) return;
    // A draft of one's own to save meanwhile: the account answers that with what it holds.
    if (s.drafts.has(key)) continue;
    // What another window wrote can be here before word of it.
    if (answer === null || s.touched.has(cacheKey) || rawGet(cacheKey) !== cached) {
      if (!s.behind.has(key)) s.behind.set(key, mark);
      // The answer can be older than what is here by now.
      if (answer !== null) readSoon(s, DRAFT_READ_MS);
      continue;
    }
    const value = answer.drafts[key];
    // Neither there nor emptied: dropped with its conversation, or to make room.
    if (value === undefined && answer.emptied?.includes(key) !== true) continue;
    // A message is on its way out of it; once that is over, the draft changes again. Its device
    // may be gone: then it is taken in with its mark, as a save does (joinWithAccount).
    if (isSending(value)) {
      const now = Date.now();
      const since = s.putOff.get(key)?.since ?? now;
      if (now - since < SENDING_WAIT_MS) {
        s.putOff.set(key, { since, until: now });
        if (!s.behind.has(key)) s.behind.set(key, mark);
        isWaiting = true;
        continue;
      }
    }
    s.putOff.delete(key);
    const json = value === undefined ? null : JSON.stringify(value);
    const { json: before, unsaved } = cachedDraft(cacheKey);
    if (unsaved !== undefined) {
      // Another window of this browser has an edit of it to save.
      if (![unsaved.was, ...unsaved.tried, before].includes(json))
        takeIn(s, key, { json, ended: answer.ended?.[key] ?? {} });
      continue;
    }
    if (before === json) continue;
    store(cacheKey, { json });
    // Emptied by a page that names nobody: whose words those were, the box knows better.
    const isOver = haveAllEnded(storedVersions(before), answer.ended?.[key]);
    tellOfAccount(key, cacheKey, before, json, answer.ended?.[key], !isOver);
  }
  if (isWaiting && s.readTimer === null) readSoon(s, RETRY_MS[0]);
}

function onUserEvent(event: ServerEvent): void {
  const s = state;
  if (s === null) return;
  if (event.type === "resync_required") {
    for (const cacheKey of watchers.keys()) {
      const key = accountKeyOf(cacheKey, s.userId);
      if (key !== null) s.behind.set(key, null);
    }
  } else if (event.type === "drafts_changed") {
    for (const [key, mark] of Object.entries(event.drafts)) {
      const cacheKey = cacheKeyOf(key, s.userId);
      if (cacheKey === null) continue;
      const { json, unsaved } = cachedDraft(cacheKey);
      const isAsked = s.asked === key || s.asked === "all";
      // This page's own save, or another window's of this browser. Once one is on its way, the
      // state from before it is a change as well.
      const { was = json, tried = [] } = unsaved ?? {};
      const known = [json, ...(tried.length > 0 ? tried : [was])];
      if (!isAsked && known.some((state) => draftMark(state) === mark)) continue;
      if (s.drafts.has(key) && s.putOff.delete(key)) schedule(s, 0);
      s.behind.set(key, mark);
    }
  } else return;
  if (behindOnScreen(s).length > 0) readSoon(s, DRAFT_READ_MS);
}

subscribeUserEvents(onUserEvent);

/** Another window of this browser wrote a cached draft, which a box here may show. */
function onOtherWindow({ key: cacheKey, oldValue, newValue }: StorageEvent): void {
  if (state === null || cacheKey === null) return;
  state.touched.add(cacheKey);
  const key = accountKeyOf(cacheKey, state.userId);
  if (key === null || !watchers.has(cacheKey)) return;
  const gone = emptiedOf(newValue);
  // Only taken out of the cache, as a page of an earlier version does: the box stores it again.
  const [{ json: before }, { json }] = [readCached(oldValue), readCached(newValue)];
  // What the account has heard of it is nothing to a box.
  if (gone === false && json === before) return;
  tellWatchers(key, cacheKey, { from: "window", before, gone });
}

/** Sends every pending edit; a failure that may pass is retried later, with backoff. */
function send(s: SyncState): Promise<void> {
  if (s.sending !== null) {
    s.again = true;
    return s.sending;
  }
  s.sending = (async () => {
    try {
      await sendPrefs(s);
      await sendDrafts(s);
      s.failures = 0;
    } catch (err) {
      // Signed out underneath (401): the journal keeps the edits for the next sign-in.
      if (err instanceof ApiError && err.status === 401) return;
      if (state !== s) return;
      schedule(s, RETRY_MS[Math.min(s.failures, RETRY_MS.length - 1)]!);
      s.failures += 1;
    } finally {
      s.sending = null;
    }
    if (s.again && state === s) {
      s.again = false;
      await send(s);
    }
  })();
  return s.sending;
}

// ---------------------------------------------------------------------------- reading

/**
 * Writes the account's preferences into the cache. Resolves once the account's background image
 * is in too, when the cached one was not it, so the first screen a new browser shows already has
 * the image (the caller's wait bounds this like the reads).
 */
function applyPrefs(s: SyncState, account: UiPrefs): Promise<void> {
  const plan = planPrefs(
    account,
    { getItem: rawGet },
    {
      importing: rawGet(PREFS_IMPORTED_KEY) === null,
      pending: s.prefs,
    },
  );
  for (const [key, value] of plan.cache) rawSet(key, value);
  if (plan.image === "drop") {
    rawSet(BACKGROUND_IMAGE_KEY, null);
    rawSet(BACKGROUND_IMAGE_ID_KEY, null);
  }
  for (const field of plan.upload) {
    s.prefs.add(field);
    markEdit(s, field);
  }
  rawSet(PREFS_IMPORTED_KEY, "1");
  writeJournal(s);
  noteAccountApplied();
  return plan.image === "fetch" ? fetchImage(s) : Promise.resolve();
}

/** The account's image, fetched only when the one cached here is not it. */
async function fetchImage(s: SyncState): Promise<void> {
  try {
    const { image, imageId } = await api.getBackgroundImage();
    // Signed out meanwhile, or an image picked here since: neither may be overwritten.
    if (state !== s || s.prefs.has(BACKGROUND_IMAGE)) return;
    rawSet(BACKGROUND_IMAGE_KEY, image);
    rawSet(BACKGROUND_IMAGE_ID_KEY, image === null ? null : imageId);
    noteAccountApplied();
  } catch {
    // Not this time: the cached image stays, and the next sign-in compares again.
  }
}

/** `before`: what was cached when the account was asked. */
function applyDrafts(
  s: SyncState,
  { drafts: account, emptied, ended }: DraftsResponse,
  before: Map<string, string>,
): void {
  const now = cachedEntries();
  const plan = planDrafts(account, now, {
    userId: s.userId,
    importing: rawGet(draftsImportedKey(s.userId)) === null,
    emptied,
    ended,
    isNewer: (key) => s.touched.has(key) || (now.get(key) ?? null) !== (before.get(key) ?? null),
  });
  for (const [cacheKey, draft, isGone] of plan.cache) {
    if (draft.json === null && !draft.unsaved && !isGone) rawSet(cacheKey, null);
    else store(cacheKey, draft);
  }
  for (const key of plan.upload) s.drafts.add(key);
  for (const key of plan.behind) s.behind.set(key, null);
  rawSet(draftsImportedKey(s.userId), "1");
  noteAccountApplied();
}

// ------------------------------------------------------------------------- lifecycle

/**
 * Brings the cache in step with `userId`'s account and starts carrying edits to it. Resolves once
 * both reads are applied or {@link SYNC_WAIT_MS} has passed, whichever is first, to whether the
 * session still stands: false when a read was refused as signed out (401), so the caller does not
 * adopt a user the client has just signed out. Never rejects.
 */
export async function startAccountSync(userId: string): Promise<boolean> {
  stopAccountSync();
  const journal = readJournal(userId);
  const s: SyncState = {
    userId,
    prefs: new Set([...journal.prefs, ...signedOutEdits]),
    drafts: new Set(),
    edits: new Map([...journal.prefs, ...signedOutEdits].map((field) => [field, 0])),
    putOff: new Map(),
    asks: new Map(),
    touched: new Set(),
    asked: "all",
    behind: new Map(),
    readTimer: null,
    draftsOpen: true,
    timer: null,
    dueAt: 0,
    sending: null,
    again: false,
    failures: 0,
  };
  signedOutEdits.clear();
  state = s;
  setDraftUser(userId);
  writeJournal(s);
  const before = cachedEntries();
  for (const [cacheKey, stored] of before) {
    const key = accountKeyOf(cacheKey, userId);
    if (key !== null && readCached(stored).unsaved?.user === userId) s.drafts.add(key);
  }

  // A read that fails, or answers with something malformed, leaves the cache as it is: the app
  // renders from it, and the next sign-in tries again.
  let signedOut = false;
  const failed = (err: unknown): void => {
    if (err instanceof ApiError && err.status === 401) signedOut = true;
  };
  const prefsRead = api
    .getPrefs()
    .then((res) => (state === s ? applyPrefs(s, res.prefs) : undefined))
    .catch(failed);
  const draftsRead = api
    .getDrafts()
    .then((res) => {
      if (state === s && s.draftsOpen) applyDrafts(s, res, before);
    })
    .catch(failed);
  // The server's list, not the account's: it never fails the sign-in, and a failed read leaves
  // the cached list standing.
  const themesRead = readThemePacks();
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all([prefsRead, draftsRead, themesRead]),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, SYNC_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
  s.draftsOpen = false;
  s.asked = null;
  if (signedOut) {
    if (state === s) stopAccountSync();
    return false;
  }
  if (state === s && (s.prefs.size > 0 || s.drafts.size > 0)) schedule(s, 0);
  return true;
}

/** Sends what is pending now (before signing out, or when the page is hidden). Never rejects. */
export async function flushAccountSync(): Promise<void> {
  const s = state;
  if (s === null) return;
  if (s.timer !== null) {
    clearTimeout(s.timer);
    s.timer = null;
  }
  await send(s);
}

/** Stops carrying edits (signed out). The journal stays, for this account's next sign-in here. */
export function stopAccountSync(): void {
  if (state !== null && state.timer !== null) clearTimeout(state.timer);
  if (state !== null && state.readTimer !== null) clearTimeout(state.readTimer);
  state = null;
  setDraftUser(null);
}

if (typeof document !== "undefined") {
  // Leaving the tab: what is pending goes now rather than after its debounce. The journal
  // covers a page that closes before the send lands.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flushAccountSync();
  });
}
if (typeof window !== "undefined") {
  window.addEventListener("online", () => void flushAccountSync());
  window.addEventListener("storage", onOtherWindow);
}
