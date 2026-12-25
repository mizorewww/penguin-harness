/**
 * The cached drafts of one browser and the account's (lib/account-sync/draft-sync.ts), against the
 * server's own rule for them; whole days of it are draft-days.test.ts's.
 *
 * - Given a first sign-in, the browser's own drafts go up, form answers (whose keys name no user)
 *   go, and another user's stay as they are.
 * - Given nothing unsaved, the account wins, also where it holds no draft any more; an edit that
 *   an earlier version had yet to save is joined to it, however late the account can be read.
 * - Given a message that was accepted while the save of its draft was still on its way, its words do
 *   not come back when that save comes and the page is loaded again; what was typed since stays.
 * - Given another device wrote into a draft while a message was leaving it, the save made for the
 *   message does not replace those words.
 * - Given a message that reached the account before the save that was made with it, none of its words
 *   come back.
 * - Given an answer that comes when a later one has settled its save, the next draft is saved.
 * - Given a save that is simply taken, no page is told to read what is cached again.
 * - Given a box that was emptied and begun anew beside another's line, the draft keeps its name, or
 *   that line would stand in it twice.
 * - Given a message has left on the account and in the page, each for itself, both give what is left
 *   the same id.
 * - Given words typed right behind a message, without a space, none of its last word stays with
 *   them, and nothing of them where the page has taken them along.
 * - Given a message too large for a draft of the account, and its page gone before the answer, the
 *   next page asks the server for it: taken, its words leave the box; not taken, they stay.
 * - Given New chat pressed while a message is on its way, and the page gone before the answer, the
 *   parked copy goes with the message, and stays when it was not accepted.
 * - Given the page of a message is loaded again, the mark it left in the draft is there for it to
 *   go on to the conversation, was never on the account, and names no words that the account has
 *   taken out: the next message can begin with the same ones.
 * - Given a page whose first read of the account comes late, it does not go back behind what
 *   another window of the browser has seen since.
 * - Given a message whose answer was lost, its words stay as they are until somebody knows more,
 *   also when the person leaves its page meanwhile and returns.
 * - Given a server that accepted a message and ended before it wrote it down, its words stay in the
 *   box once its page knows, and are on the account again.
 * - Given an older copy of the account was put back, the words here reach it with the next edit.
 * - Given a conversation deleted in this browser, its draft goes without a word to the account:
 *   to any other box it would say that the person had cleared it.
 * - Given an account out of reach, a message does not wait for it.
 *
 * And a box on screen (box-draft.ts):
 *
 * - Words from elsewhere come in beside its own. While it can't show them, what is typed is stored
 *   with them, and they come in later, once.
 * - What is written in the place of a draft that went is not compared with it, also when the answer
 *   about that one comes late: words are never stored without an id.
 * - One that went with its conversation leaves the box its words.
 * - A draft that was sent elsewhere leaves the box, but for a line changed since; one the browser has no room for costs it nothing.
 */
import { accountDrafts } from "@prismshadow/penguin-library-workspace/account-drafts";
import type { DraftRows, UserDraftsStore } from "@prismshadow/penguin-library-auth";
import { idAfter, type DraftsPatchRequest } from "@prismshadow/penguin-server/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  sendUnderWay,
  sendingMark,
  whereArrived,
} from "@prismshadow/penguin-library-session/web/chat/sent-draft";
import { BoxDraft } from "../src/lib/account-sync/box-draft";
import { joinDraft } from "../src/lib/account-sync/join-drafts";
import { subscribeAccountApplied, syncedStorage } from "../src/lib/account-sync/cache";
import {
  DRAFT_FLUSH_MS,
  draftsImportedKey,
  flushAccountSync,
  forgetDraft,
  isDraftKnown,
  leaveDraft,
  startAccountSync,
  stopAccountSync,
  syncPendingKey,
} from "../src/lib/account-sync/sync";
import { Rows } from "./helpers/draft-rows";
import { apiError, json, stubFetch } from "./helpers/fetch";
import type { FetchRequest } from "./helpers/fetch";
import { memoryStorage, stubLocalStorage, type MemoryStorage } from "./helpers/storage";

const KEY = "session:s1";
const CACHE = "penguin.chatDraft.session.ann.s1";

describe("the drafts of a browser and the account's", () => {
  let store: MemoryStorage;
  let account: ReturnType<typeof accountDrafts>;
  let rows: Rows;
  let isAway: boolean;
  /** Messages the server took, by their keys. */
  let taken: Set<string>;
  /** Answers instead of the server, when it returns something. */
  let before: (req: FetchRequest) => Response | Promise<Response> | undefined;

  const answer = (req: FetchRequest): Response => {
    if (isAway) return apiError(503, "unavailable");
    if (req.path === "/api/me/prefs") return json({ prefs: {} });
    if (req.path.startsWith("/api/sessions/s1/sent/")) {
      const isTaken = taken.has(req.path.split("/").at(-1)!);
      return json({ keptMs: 1, ...(isTaken ? { taken: { sessionId: "s1" } } : {}) });
    }
    if (req.path !== "/api/me/drafts") return apiError(404, "not_found");
    if (req.method === "PATCH") return json(account.patch("ann", req.body as never));
    return json(account.read("ann", Object.fromEntries(req.query) as { browser: string }));
  };
  const held = () => (account.read("ann", { browser: "x" }) as { drafts: object }).drafts;
  const cached = (key = CACHE) => JSON.parse(store.getItem(key) ?? "null") as unknown;
  const type = (text: string) => syncedStorage.setItem(CACHE, JSON.stringify({ text }));
  /** The page is gone at once, and the next one opens. */
  const reload = async () => {
    stopAccountSync();
    await startAccountSync("ann");
    await vi.advanceTimersByTimeAsync(DRAFT_FLUSH_MS);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    isAway = false;
    taken = new Set();
    before = () => undefined;
    rows = new Rows();
    const change = (_user: string, work: (rows: DraftRows) => unknown) => work(rows);
    account = accountDrafts({ change } as unknown as UserDraftsStore, () => {});
    store = stubLocalStorage(memoryStorage({ [draftsImportedKey("ann")]: "1" }));
    stubFetch((req) => before(req) ?? answer(req));
  });
  afterEach(() => {
    stopAccountSync();
    vi.useRealTimers();
  });

  it("hands the account the browser's own at the first sign-in", async () => {
    store.removeItem(draftsImportedKey("ann"));
    store.setItem(CACHE, '{"text":"typed here"}');
    store.setItem("penguin.a2uiDraft.s1:b", '{"v":1,"at":1,"state":{}}');
    store.setItem("penguin.chatDraft.bob.p", '{"text":"bob\'s"}');
    await reload();
    expect(held()).toEqual({ [KEY]: { text: "typed here" } });
    expect(cached("penguin.a2uiDraft.s1:b")).toBeNull();
    expect(cached("penguin.chatDraft.bob.p")).toEqual({ text: "bob's" });
  });

  it("goes by the account where nothing is unsaved, and joins what is", async () => {
    account.patch("ann", { drafts: { [KEY]: { text: "from the phone" } } });
    store.setItem(CACHE, '{"text":"old words"}');
    store.setItem("penguin.chatDraft.ann.p", '{"text":"sent weeks ago"}');
    store.setItem("penguin.chatDraft.session.ann.s2", '{"text":"never saved"}');
    store.setItem(syncPendingKey("ann"), '{"prefs":[],"drafts":["session:s2"]}');
    // At first the account is out of reach.
    isAway = true;
    await reload();
    expect(cached()).toEqual({ text: "old words" });
    isAway = false;
    await reload();
    expect(cached()).toEqual({ text: "from the phone" });
    expect(cached("penguin.chatDraft.ann.p")).toBeNull();
    expect(held()).toEqual({
      [KEY]: { text: "from the phone" },
      "session:s2": { text: "never saved" },
    });
    expect(store.getItem(syncPendingKey("ann"))).toBeNull();
  });

  it("does not bring the words of a message back with a save that was late", async () => {
    await reload();
    type("hello");
    await flushAccountSync();
    type("hello world");
    // The save of the draft hangs, and the message goes out without waiting any longer.
    let late: DraftsPatchRequest | undefined;
    before = (req) => {
      if (req.method !== "PATCH") return undefined;
      late = req.body as DraftsPatchRequest;
      return new Promise(() => {});
    };
    const leaving = leaveDraft(CACHE, "hello world");
    await vi.advanceTimersByTimeAsync(3_000);
    const query = new URLSearchParams(leaving.query);
    const [browser, name] = [query.get("browser")!, query.get("try")!];
    account.sent("ann", { key: KEY, browser, try: name });
    type("hello world and more");
    stopAccountSync();
    before = () => undefined;
    expect(account.patch("ann", { ...late! })).toMatchObject({
      saved: { [KEY]: { isTaken: false } },
    });

    await reload();
    expect(cached()).toMatchObject({ text: "and more" });
    expect(held()).toMatchObject({ [KEY]: { text: "and more" } });
  });

  it("leaves nothing of what was typed right behind a message and has gone along", async () => {
    await reload();
    type("hello");
    await flushAccountSync();
    type("helloand mo");
    const leaving = leaveDraft(CACHE, "hello");
    const query = new URLSearchParams(leaving.query);
    const [browser, name] = [query.get("browser")!, query.get("try")!];
    account.sent("ann", { key: KEY, browser, try: name });
    expect(held()).toMatchObject({ [KEY]: { text: "and mo" } });
    // The page goes to the conversation, with all that its box holds.
    syncedStorage.removeItem(CACHE);
    leaving.end();
    // The answer that the message went, then the save without the rest.
    await flushAccountSync();
    await vi.advanceTimersByTimeAsync(DRAFT_FLUSH_MS);
    expect([cached(), held()]).toEqual([null, {}]);
  });

  it.each([true, false])(
    "asks for a message too large for a draft (taken: %j)",
    async (isTaken) => {
      await reload();
      const text = "word ".repeat(60_000).trim();
      type(text);
      const leaving = leaveDraft(CACHE, text);
      const query = new URLSearchParams(leaving.query);
      expect(query.get("draft")).toBe(KEY);
      leaving.postedTo({ sessionId: "s1", messageKey: "m1" });
      if (isTaken) taken.add("m1");
      await reload();
      expect((cached() as { text: string } | null)?.text).toBe(isTaken ? undefined : text);
    },
  );

  it.each([true, false])("parks a message on its way (accepted: %j)", async (isAccepted) => {
    await reload();
    const [slot, list] = ["penguin.chatDraft.ann.p", "penguin.chatDrafts.ann.p"];
    const draft = { id: "one", text: "hello" };
    syncedStorage.setItem(slot, JSON.stringify(draft));
    const query = new URLSearchParams(leaveDraft(slot, "hello").query);
    syncedStorage.setItem(list, JSON.stringify([{ id: "draft-1", savedAt: "2026", draft }]));
    syncedStorage.removeItem(slot);
    const [browser, name] = [query.get("browser")!, query.get("try")!];
    if (isAccepted) account.sent("ann", { key: "chat:p", browser, try: name });
    await reload();
    const texts = JSON.stringify([held(), cached(list), cached(slot)]).match(/hello/g) ?? [];
    // On the account and in this browser's list, or nowhere.
    expect(texts).toHaveLength(isAccepted ? 0 : 2);
  });

  it("does not replace the words of another device with a save begun before they were known", async () => {
    await reload();
    type("one");
    await flushAccountSync();
    const { states } = account.read("ann", { browser: "phone" }) as {
      states: Record<string, object>;
    };
    const save = { key: KEY, draft: { text: "one\nfrom the phone" }, at: states[KEY], try: "p" };
    account.patch("ann", { browser: "phone", saves: [save] } as never);
    // The save of the next letters has gone out as the message is sent, and is refused for the phone's.
    let release = () => {};
    before = (req) => {
      if (req.method !== "PATCH") return undefined;
      before = () => undefined;
      return new Promise((resolve) => (release = () => resolve(answer(req))));
    };
    type("one more");
    const saved = flushAccountSync();
    await vi.advanceTimersByTimeAsync(0);
    const leaving = leaveDraft(CACHE, "one more");
    release();
    await vi.advanceTimersByTimeAsync(0);
    const query = new URLSearchParams(leaving.query);
    expect(held()).toMatchObject({ [KEY]: { text: "one more\nfrom the phone" } });
    account.sent("ann", { key: KEY, browser: query.get("browser")!, try: query.get("try")! });
    leaving.end();
    await saved;
    expect(held()).toMatchObject({ [KEY]: { text: "from the phone" } });
  });

  it("lets a message go before its save has arrived, and brings none of its words back", async () => {
    await reload();
    type("hel");
    await flushAccountSync();
    type("hello");
    let arrive = () => {};
    before = (req) => {
      if (req.method !== "PATCH") return undefined;
      before = () => undefined;
      return new Promise((resolve) => (arrive = () => resolve(answer(req))));
    };
    const leaving = leaveDraft(CACHE, "hello");
    const query = new URLSearchParams(leaving.query);
    account.sent("ann", { key: KEY, browser: query.get("browser")!, try: query.get("try")! });
    leaving.end();
    arrive();
    await vi.advanceTimersByTimeAsync(2 * DRAFT_FLUSH_MS);
    expect([cached(), held()]).toEqual([null, {}]);
  });

  it("keeps the name of a draft in which another's line stands, however this box began", () => {
    const was = { id: "a", text: "" };
    const theirs = { id: "a", text: "from the phone" };
    const mine = { id: "b", text: "typed" };
    expect(joinDraft(KEY, was, theirs, mine)).toEqual({ id: "a", text: "from the phone\ntyped" });
    expect(joinDraft(KEY, was, was, mine)).toEqual(mine);
  });

  it("tells the pages only of what has changed here", async () => {
    await reload();
    const told = vi.fn();
    const stop = subscribeAccountApplied(told);
    type("hello");
    await flushAccountSync();
    await vi.advanceTimersByTimeAsync(DRAFT_FLUSH_MS);
    expect(told).not.toHaveBeenCalled();
    const { states } = account.read("ann", { browser: "phone" }) as {
      states: Record<string, object>;
    };
    const save = { key: KEY, draft: { text: "hello\nthere" }, at: states[KEY], try: "p" };
    account.patch("ann", { browser: "phone", saves: [save] } as never);
    type("hello again");
    await flushAccountSync();
    expect(told).toHaveBeenCalled();
    stop();
  });

  it("goes on saving after an answer that nobody waited for any more", async () => {
    await reload();
    type("hello");
    await flushAccountSync();
    let arrive = () => {};
    before = (req) => {
      if (req.method !== "PATCH") return undefined;
      before = () => undefined;
      return new Promise((resolve) => (arrive = () => resolve(answer(req))));
    };
    const leaving = leaveDraft(CACHE, "hello");
    const { browser = "", try: name = "" } = Object.fromEntries(new URLSearchParams(leaving.query));
    account.sent("ann", { key: KEY, browser, try: name });
    // Another window of the browser has read by now that the message has gone, and let go of it.
    const { drafts, states } = account.read("ann", { browser }) as unknown as Record<
      string,
      Record<string, object>
    >;
    const seen = { at: states![KEY], was: drafts![KEY] ?? null };
    store.setItem(`penguin.draftSeen.ann.${KEY}`, JSON.stringify(seen));
    store.removeItem(CACHE);
    arrive();
    await vi.advanceTimersByTimeAsync(0);
    leaving.end();
    type("the next one");
    await flushAccountSync();
    await vi.advanceTimersByTimeAsync(DRAFT_FLUSH_MS);
    expect(held()).toMatchObject({ [KEY]: { text: "the next one" } });
  });

  it("names what a message left as the account does", async () => {
    await reload();
    const write = (text: string) =>
      syncedStorage.setItem(CACHE, JSON.stringify({ id: "one", text }));
    write("fix");
    const query = new URLSearchParams(leaveDraft(CACHE, "fix").query);
    write("fix\nand more");
    await reload();
    account.sent("ann", { key: KEY, browser: query.get("browser")!, try: query.get("try")! });
    const { [KEY]: left } = held() as Record<string, { id: string; text: string }>;
    expect(left).toEqual({ id: idAfter("one"), text: "and more" });
    await reload();
    expect(cached()).toEqual(left);
  });

  it("keeps the mark of a message in this browser, without the words that are gone", async () => {
    await reload();
    const mark = { isHere: true, sentAt: "2026-12-24", text: "fix", to: "s1" };
    const write = (text: string) =>
      syncedStorage.setItem(CACHE, JSON.stringify({ id: "one", text, sending: mark }));
    write("fix");
    const query = new URLSearchParams(leaveDraft(CACHE, "fix").query);
    expect(held()).toEqual({ [KEY]: { id: "one", text: "fix" } });
    write("fix this too");
    account.sent("ann", { key: KEY, browser: query.get("browser")!, try: query.get("try")! });
    await reload();
    expect(cached()).toMatchObject({ text: "this too", sending: { ...mark, text: "" } });
    expect(held()).toMatchObject({ [KEY]: { text: "this too" } });
    expect(JSON.stringify(held())).not.toContain("sending");
  });

  it("does not go back to an account's answer that is older than what the browser knows", async () => {
    await reload();
    type("w1");
    await flushAccountSync();
    const old = account.read("ann", { browser: store.getItem("penguin.browser")! });
    type("w1 w2");
    await flushAccountSync();
    before = (req) => {
      if (req.path !== "/api/me/drafts" || req.method !== "GET") return undefined;
      before = () => undefined;
      return json(old);
    };
    await reload();
    expect(cached()).toMatchObject({ text: "w1 w2" });
    expect(held()).toMatchObject({ [KEY]: { text: "w1 w2" } });
  });

  it.each([true, false])("keeps the words of a message its server lost: %j", async (isMissing) => {
    await reload();
    syncedStorage.setItem(CACHE, JSON.stringify({ id: "one", text: "hello" }));
    const leaving = leaveDraft(CACHE, "hello");
    const query = new URLSearchParams(leaving.query);
    account.sent("ann", { key: KEY, browser: query.get("browser")!, try: query.get("try")! });
    leaving.end({ isMissing });
    await vi.advanceTimersByTimeAsync(2 * DRAFT_FLUSH_MS);
    if (!isMissing) return void expect([cached(), held()]).toEqual([null, {}]);
    expect(cached()).toMatchObject({ text: "hello" });
    expect(held()).toMatchObject({ [KEY]: { text: "hello" } });
  });

  it.each([true, false])(
    "holds a message until the page knows (it is lost: %j)",
    async (isLost) => {
      await reload();
      syncedStorage.setItem(CACHE, JSON.stringify({ id: "one", text: "hello" }));
      const sent = { sentAt: new Date().toISOString(), text: "hello", skills: [], attachments: [] };
      const sending = sendUnderWay(sent, CACHE);
      const query = new URLSearchParams(await sending.draft);
      account.sent("ann", { key: KEY, browser: query.get("browser")!, try: query.get("try")! });
      sending.end(null, true);

      // Its server is away, and the person leaves.
      const mark = sendingMark(sent, { key: "m", body: "hello", after: 0 });
      let isThere = true;
      before = (req) => {
        if (req.path.startsWith("/api/sessions/")) throw new TypeError("Failed to fetch");
        return undefined;
      };
      const left = whereArrived(mark, "s1", () => isThere);
      await vi.advanceTimersByTimeAsync(1_000);
      isThere = false;
      await vi.advanceTimersByTimeAsync(10 * DRAFT_FLUSH_MS);
      expect(await left).toBe("unknown");
      expect(cached()).toMatchObject({ text: "hello" });

      if (!isLost) taken.add("m");
      before = (req) => {
        if (req.path.endsWith("/messages")) return json({ messages: [] });
        return req.path.endsWith("/sent/m") && isLost ? json({ keptMs: 0 }) : undefined;
      };
      await whereArrived(mark, "s1");
      await vi.advanceTimersByTimeAsync(2 * DRAFT_FLUSH_MS);
      if (!isLost) return void expect([cached(), held()]).toEqual([null, {}]);
      expect(cached()).toMatchObject({ text: "hello" });
      expect(held()).toMatchObject({ [KEY]: { text: "hello" } });
    },
  );

  it("joins an account that went back to an earlier day, instead of waiting for it for ever", async () => {
    await reload();
    type("w1");
    await flushAccountSync();
    const putBack = rows.copy();
    for (const text of ["w1 w2", "w1 w2 w3"]) {
      type(text);
      await flushAccountSync();
    }
    putBack();
    type("w1 w2 w3 w4");
    await flushAccountSync();
    await vi.advanceTimersByTimeAsync(5 * DRAFT_FLUSH_MS);
    expect(held()).toMatchObject({ [KEY]: { text: "w1 w2 w3 w4" } });
  });

  it("forgets the draft of a deleted conversation, and tells nobody that it was cleared", async () => {
    await startAccountSync("ann");
    type("hello");
    await vi.advanceTimersByTimeAsync(DRAFT_FLUSH_MS);
    const saved = held();
    expect(saved).toMatchObject({ [KEY]: { text: "hello" } });
    type("hello world");
    forgetDraft(CACHE);
    expect(isDraftKnown(CACHE)).toBe(false);
    await vi.advanceTimersByTimeAsync(DRAFT_FLUSH_MS * 2);
    expect(cached()).toBeNull();
    // The server drops it with the conversation (session-deletion.ts).
    expect(held()).toEqual(saved);
    type("written again");
    expect(isDraftKnown(CACHE)).toBe(true);
  });

  it("lets a message go when the account can't be reached", async () => {
    await reload();
    type("hello");
    isAway = true;
    const leaving = leaveDraft(CACHE, "hello");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(new URLSearchParams(leaving.query).get("try")).toMatch(/^\w{16}$/);
    // It was refused: the words are a draft like any other.
    leaving.end();
    isAway = false;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(held()).toEqual({ [KEY]: { text: "hello" } });
  });
});

describe("a box and the draft stored for it", () => {
  let stored: string | null;
  let shown: string;
  let canShow: boolean;
  let hasRoom: boolean;
  const box = (text: string) => {
    shown = text;
    stored = JSON.stringify({ id: "a", text });
    const write = (draft: object) => {
      if (hasRoom) stored = JSON.stringify(draft);
    };
    return new BoxDraft<{ id?: string; text?: string }>(
      { read: () => stored, write },
      { id: "a", text },
    );
  };
  const show = (text: string) => {
    if (canShow) shown = text;
    return canShow;
  };
  const text = () => (JSON.parse(stored ?? "{}") as { text?: string }).text;

  beforeEach(() => {
    canShow = hasRoom = true;
  });

  it("takes in the words of another window, also when it can't show them at once", () => {
    const one = box("hello");
    stored = '{"id":"a","text":"hello\\nfrom elsewhere"}';
    canShow = false;
    expect(one.save({ id: "a", text: "hello world" }, show).text).toBe("hello world");
    expect(text()).toBe("hello world\nfrom elsewhere");
    expect(one.isBehind).toBe(true);
    canShow = true;
    expect(one.save({ id: "a", text: "hello world on" }, show).text).toBe(shown);
    expect(shown).toBe("hello world on\nfrom elsewhere");
    expect(text()).toBe(shown);
  });

  it("empties with a draft that was sent elsewhere, but for a line changed since", () => {
    const one = box("hello");
    stored = null;
    expect(one.save({ id: "a", text: "hello\nand more" }, show).text).toBe("and more");
    expect(text()).toBe("and more");
    stored = null;
    expect(one.save({ id: "a", text: "and more words" }, show).text).toBe("and more words");
  });

  it("keeps the words that the next draft has in common with the one that went", () => {
    const one = box("fix the bug");
    stored = null;
    expect(one.save({ id: "b", text: "fix the tests" }, show)?.text).toBe("fix the tests");
    const two = box("fix the bug");
    stored = '{"id":"a","text":"fix the bug\\nfrom elsewhere"}';
    const both = two.save({ id: "b", text: "fix the tests" }, show)?.text;
    expect(both?.split("\n").sort()).toEqual(["fix the tests", "from elsewhere"]);
  });

  it.each(["fix the bug", "fix the tests"])("keeps %j, written at once after a message", (next) => {
    const sent = { id: "a", text: "fix the bug" };
    const one = box(sent.text);
    one.save({ id: "b", text: "" }, show);
    // A conversation's emptied box leaves nothing.
    stored = null;
    one.save({ id: "b", text: next }, show);
    expect(JSON.parse(stored!)).toEqual({ id: "b", text: next });
    expect(joinDraft(KEY, sent, null, JSON.parse(stored!))).toMatchObject({ text: next });
  });

  it("takes nothing out of a draft that was begun elsewhere when this one is emptied", () => {
    const was = { id: "a", text: "fix the bug" };
    const next = { id: "b", text: "fix the tests" };
    expect(joinDraft(KEY, was, next, { text: "" })).toEqual(next);
    // What a message left of the draft is known by its name, and goes with the rest.
    const all = { id: "a", text: "fix the bug\nand more" };
    expect(joinDraft(KEY, all, { id: idAfter("a"), text: "and more" }, { text: "" })).toBeNull();
  });

  it("names what is left in a box whose message another window sent", () => {
    const one = box("fix the bug");
    stored = null;
    const left = one.save({ id: "a", text: "fix the bug\nand more" }, show);
    expect(left).toMatchObject({ id: expect.any(String), text: "and more" });
    expect(left.id).not.toBe("a");
  });

  it.each([
    ["fix the bug", "and th", "and the te", "sts"],
    // A short one comes again in what follows it.
    ["a", "and th", "and the te", "sts"],
    ["ok", "okay th", "okay the", "n"],
    ["好", "好的，就", "好的，就这", "样"],
  ])("keeps what was typed right behind %j once, when only that has gone", (sent, left, to, on) => {
    box("");
    const sending = { sentAt: "2026-12-24", text: sent };
    const write = (draft: object) => void (stored = JSON.stringify(draft));
    const was = { id: "a", text: sent + left, sending };
    const one = new BoxDraft<{ id?: string; text?: string }>({ read: () => stored, write }, was);
    let caret = 0;
    const place = (text: string, at: (caret: number) => number) => {
      [shown, caret] = [text, at((sent + to).length)];
      return true;
    };
    stored = JSON.stringify({ id: "b", text: left });
    one.save({ ...was, text: sent + to + on }, place);
    expect([shown, text(), caret]).toEqual([to + on, to + on, to.length]);
  });

  it("does not put the words back into the mark of a message once they are out", () => {
    const one = box("fix");
    const sending = { sentAt: "2026-12-24", text: "fix" };
    stored = JSON.stringify({ id: "b", text: "", sending: { ...sending, text: "" } });
    one.save({ id: "a", text: "fix", sending: { ...sending, to: "s1" } } as object, show);
    expect(JSON.parse(stored)).toMatchObject({ text: "", sending: { text: "" } });
  });

  it("keeps the words of a draft that went with its conversation", () => {
    box("hello");
    let isKnown = true;
    const write = (draft: object) => void (stored = JSON.stringify(draft));
    const slot = { read: () => stored, write, isKnown: () => isKnown };
    const one = new BoxDraft<{ id?: string; text?: string }>(slot, { id: "a", text: "hello" });
    stored = null;
    isKnown = false;
    expect(one.save({ id: "a", text: "hello and more" }, show)?.text).toBe("hello and more");
    expect(text()).toBe("hello and more");
  });

  it("keeps the words that the browser has no room for", () => {
    const one = box("");
    stored = null;
    hasRoom = false;
    expect(one.save({ id: "a", text: "hello" }, show)?.text).toBe("hello");
    expect(one.isStored).toBe(false);
    hasRoom = true;
    expect(one.save({ id: "a", text: "hello world" }, show)?.text).toBe("hello world");
    expect(text()).toBe("hello world");
  });
});
