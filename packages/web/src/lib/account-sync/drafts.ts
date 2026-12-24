/**
 * The drafts that follow the account, and how a cached draft's localStorage key maps to the key
 * the account files it under.
 *
 * Every draft the Web App keeps is here: the composer's new-conversation draft and each Session's
 * composer (draft-cache.ts), the parked draft conversations (draft-sessions.ts), a company-mode
 * channel's composer (channel-draft.ts), the create-organization form (org-draft.ts) and a
 * reply's form answers in progress (a2ui-drafts.ts). The cache keys carry the user (except the
 * form answers', which carry the Session); the account's keys do not — the server knows whose
 * they are — and name instead what the draft belongs to (`<kind>:<id>`), which is what lets the
 * server drop a draft with its Session or Project.
 *
 * Pure, like prefs.ts: sync.ts does the I/O.
 */
import type { DraftKind } from "@prismshadow/penguin-server/api";
import { draftsIn, liveOf } from "@prismshadow/penguin-server/api";
import {
  readCached,
  settleVersions,
  storedVersions,
  type CachedDraft,
  type Unsaved,
} from "./cache";
import { contentOf, fieldsOf, isSending, joinDrafts, kindOf, textOf } from "./join-drafts";
import { seenIn, standsIn } from "./join-text";
import { allEnded, haveAllEnded, holdsWrites, versionsOf, type Versions } from "./versions";

interface DraftFamily {
  kind: DraftKind;
  /** The cache key prefix of this user's drafts of this kind; the id follows it. */
  prefix(userId: string): string;
}

/**
 * Most specific first: a Session composer's prefix extends the new-conversation one
 * (`penguin.chatDraft.session.<user>.` beside `penguin.chatDraft.<user>.`), and for a user named
 * `session` the shorter one would match a Session's key too.
 */
const FAMILIES: readonly DraftFamily[] = [
  { kind: "session", prefix: (u) => `penguin.chatDraft.session.${u}.` },
  { kind: "chat", prefix: (u) => `penguin.chatDraft.${u}.` },
  { kind: "parked", prefix: (u) => `penguin.chatDrafts.${u}.` },
  { kind: "channel", prefix: (u) => `penguin.channelDraft.${u}.` },
  { kind: "org", prefix: (u) => `penguin.orgCreateDraft.${u}.` },
  { kind: "a2ui", prefix: () => "penguin.a2uiDraft." },
];

/** The account's key for a cached draft of `userId`, or null when the key is not one of theirs. */
export function accountKeyOf(cacheKey: string, userId: string): string | null {
  for (const family of FAMILIES) {
    const prefix = family.prefix(userId);
    if (cacheKey.startsWith(prefix) && cacheKey.length > prefix.length) {
      return `${family.kind}:${cacheKey.slice(prefix.length)}`;
    }
  }
  return null;
}

/** The cache key a draft of the account's is kept under here, or null for a kind this build does not know. */
export function cacheKeyOf(accountKey: string, userId: string): string | null {
  const colon = accountKey.indexOf(":");
  if (colon <= 0) return null;
  const family = FAMILIES.find((f) => f.kind === accountKey.slice(0, colon));
  const id = accountKey.slice(colon + 1);
  return family === undefined || id === "" ? null : family.prefix(userId) + id;
}

/** What the account says of one draft: its JSON text, null for none; and the writers that ended. */
export interface AccountDraft {
  json: string | null;
  ended: Versions;
}

const valueOf = (json: string | null): unknown => (json === null ? null : JSON.parse(json));

/**
 * One side's `value`: without the words of a draft that `all` say is over, and with the ends it
 * knew. Words of an ended writer that still stand in there have not been taken out by that side.
 */
function asSide(value: unknown, known: Versions, all: Versions): unknown {
  if (Array.isArray(value))
    return value
      .filter((entry) => !haveAllEnded(versionsOf(entry?.draft), all))
      .map((entry) => ({ ...entry, draft: asSide(entry?.draft, known, all) }));
  const v = versionsOf(value);
  const gone = haveAllEnded(v, all) ? { text: "" } : {};
  return { ...fieldsOf(value), ...gone, v: { ...known, ...v } };
}

/** The ones of `ended` that `known` doesn't have. */
export const endedBeyond = (ended: Versions, known: Versions): Versions =>
  Object.fromEntries(Object.entries(ended).filter(([name, write]) => !(known[name]! <= write)));

const sendingOf = (value: unknown): unknown => fieldsOf(value).sending;

/** Whether the words of the state `json` are part of what the account has, or had until they were sent. */
function reached(json: string | null, theirs: AccountDraft): boolean {
  if (json === theirs.json) return true;
  const [live, held] = [liveOf(storedVersions(json)), storedVersions(theirs.json)];
  // A page that names no writers wrote the account's: a text that stands in it is one it went on from.
  if (json !== null && theirs.json !== null && held === undefined)
    return standsIn(textOf(valueOf(json)), textOf(valueOf(theirs.json)));
  const last = (name: string) =>
    Math.max(...[held, theirs.ended].map((side) => Math.abs(side?.[name] ?? 0)));
  return live.length > 0 && live.every(([name, write]) => last(name) >= write);
}

/**
 * What the cached draft `mine`, which the account has not taken yet, becomes by what the account
 * holds: the same text when that is what the edit began at or contains, else the words of both. Its
 * `unsaved` is missing once there is nothing left to save.
 *
 * Undefined while a message is on its way out of the account's, for it is about to take its words
 * along; `waited` takes them in all the same, with the mark: that device may be gone, and the page
 * that shows the draft asks the server what became of it. One on its way from here takes only its
 * own words out of the joined text once it has gone.
 *
 * Words are compared by the last state that both sides had. A save can have got through and its
 * answer not; of those only the first and the last are remembered (`Unsaved.tried`), and only
 * {@link ENDED_MAX} writers that ended. Beyond that, words that were sent can come back once, and so
 * they can when two devices send the same draft within the second. None are lost for it.
 */
export function reconcile(
  key: string,
  mine: CachedDraft & { unsaved: Unsaved },
  theirs: AccountDraft,
  waited = false,
): CachedDraft | undefined {
  const { was, tried, ended, user } = mine.unsaved;
  const all = allEnded(theirs.ended, ended);
  const settled = (json: string | null, over: Versions): CachedDraft => {
    const left = endedBeyond(over, theirs.ended);
    if (json === theirs.json && Object.keys(left).length === 0) return { json };
    return { json, unsaved: { was: theirs.json, tried: [], ended: left, user } };
  };
  const [kind, my] = [kindOf(key), valueOf(mine.json)];
  // Of these the last save wins.
  if (kind === "org" || kind === "a2ui") return settled(mine.json, ended);
  const isStale = draftsIn(my).some((draft) =>
    liveOf(versionsOf(draft)).some(([name]) => Object.hasOwn(theirs.ended, name)),
  );
  const isKnown = [was, ...tried].includes(theirs.json);
  if (!isStale && (isKnown || holdsWrites(storedVersions(mine.json), storedVersions(theirs.json))))
    return settled(mine.json, ended);
  const their = valueOf(theirs.json);
  // A mark this edit has taken out of the draft is one whose message is known to be over.
  const mark = JSON.stringify(sendingOf(their));
  const isOver =
    !isSending(my) &&
    [was, ...tried].some((json) => JSON.stringify(sendingOf(valueOf(json))) === mark);
  if (isSending(their) && !waited && !isOver) return undefined;
  // An answer from before that state, or a draft that was dropped since: nothing of it was taken away.
  const isUnnamed = liveOf(storedVersions(was)).length === 0;
  const states = [...(isUnnamed ? [] : [was]), ...tried];
  let base = valueOf(states.findLast((json) => reached(json, theirs)) ?? (isUnnamed ? was : null));
  // Of a page that names nobody only the words say what it had seen, and of nothing but them.
  if (theirs.json !== null && kind !== "parked" && storedVersions(theirs.json) === undefined) {
    const texts = [was, ...tried].map((json) => textOf(valueOf(json)));
    base = { ...fieldsOf(valueOf(was)), text: seenIn(texts, textOf(their)) };
  }
  const joined = joinDrafts(kind, base, asSide(their, theirs.ended, all), asSide(my, ended, all));
  const next = settleVersions(joined === null ? null : JSON.stringify(joined), theirs.json, all);
  const isTheirs =
    joined !== null &&
    contentOf(fieldsOf(joined)) === contentOf(fieldsOf(their)) &&
    JSON.stringify(sendingOf(joined)) === JSON.stringify(sendingOf(their)) &&
    liveOf(storedVersions(next.json)).every(([name]) => name in (versionsOf(their) ?? {}));
  return settled(isTheirs ? theirs.json : next.json, next.ended);
}

export interface DraftsPlan {
  /** Cache writes: key → the draft; `gone`: it was sent or deleted elsewhere. */
  cache: Array<[key: string, draft: CachedDraft, gone: boolean]>;
  /** Account keys whose cached draft goes up: an import, or edits the account has not acknowledged. */
  upload: string[];
  /** The ones that changed here while the account was asked: its answer can be older than that. */
  behind: string[];
}

/**
 * Reconciles this browser's cached drafts of `userId` with the account's.
 *
 * - A draft with an edit the account has not acknowledged keeps the cached text and goes up again.
 *   If the account's was changed elsewhere since that edit began, both are joined first
 *   ({@link reconcile}), so the box opens with the words of both.
 * - A draft that the account took, and holds no more without saying that its writers ended, was
 *   written over by a page of an earlier version: its words stay beside that page's.
 * - Otherwise the account wins: its drafts are cached, and a cached draft it does not hold was
 *   sent or deleted elsewhere, so it goes — unless `importing` (this browser has never handed
 *   this account its drafts), in which case it goes up instead, once. Form answers are left out
 *   of that: their cache keys carry no user, so on a browser two accounts share the one signing
 *   in first would be handed the other's answers. They go like any draft the account lacks.
 */
export function planDrafts(
  account: Readonly<Record<string, unknown>>,
  cached: ReadonlyMap<string, string>,
  options: {
    userId: string;
    importing: boolean;
    /** Drafts that were sent or deleted, as the account remembers them. */
    emptied?: readonly string[];
    ended?: Readonly<Record<string, Versions>>;
    /** Whether a cached draft was written since the account was asked. */
    isNewer?: (cacheKey: string) => boolean;
  },
): DraftsPlan {
  const { userId, importing, emptied = [], ended = {}, isNewer = () => false } = options;
  const plan: DraftsPlan = { cache: [], upload: [], behind: [] };
  const drafts = [...cached].map(([cacheKey]) => [accountKeyOf(cacheKey, userId), cacheKey]);
  const held = Object.keys(account).map((key) => [key, cacheKeyOf(key, userId)]);
  for (const [key, cacheKey] of new Map([...held, ...drafts] as Array<[string, string]>)) {
    if (!key || !cacheKey) continue;
    const text = cached.get(cacheKey) ?? null;
    const { json: mine, unsaved: edited } = readCached(text);
    const isEmptied = emptied.includes(key);
    const json = Object.hasOwn(account, key) ? JSON.stringify(account[key]) : null;
    // One that the account knows nothing of was dropped, or has never been there.
    const isThere = json !== null || isEmptied;
    const theirs = { json, ended: ended[key] ?? {} };
    const isNamed = liveOf(storedVersions(mine)).length > 0;
    const isOverwritten = !edited && isThere && isNamed && !reached(mine, theirs);
    const unsaved = isOverwritten ? newHere(userId) : edited;
    if (isNewer(cacheKey)) {
      plan.behind.push(key);
      if (unsaved?.user === userId) plan.upload.push(key);
    } else if (unsaved?.user === userId) {
      const next = isThere ? reconcile(key, { json: mine, unsaved }, theirs) : undefined;
      if (next !== undefined && (next.json !== mine || next.unsaved?.was !== edited?.was))
        plan.cache.push([cacheKey, next, isEmptied]);
      if (next === undefined || next.unsaved) plan.upload.push(key);
    } else if (json === null && importing && mine !== null && !key.startsWith("a2ui:")) {
      plan.cache.push([cacheKey, { json: mine, unsaved: newHere(userId) }, false]);
      plan.upload.push(key);
    } else if (json !== text) plan.cache.push([cacheKey, { json }, isEmptied]);
  }
  return plan;
}

/** What is unsaved of a draft the account knows nothing of. */
export const newHere = (user: string): Unsaved => ({ was: null, tried: [], ended: {}, user });
