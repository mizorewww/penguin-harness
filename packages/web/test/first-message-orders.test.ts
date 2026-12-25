// @vitest-environment jsdom
/**
 * A first message out of New chat while typing goes on, every request held on its way there and on
 * its way back, and let go in many orders: the page (chat/body/draft-view.tsx) and its account sync
 * against the server's own rule for drafts (library/workspace, account-drafts.ts).
 *
 * - Given any of those orders, the words typed since are the new conversation's draft, and New chat
 *   is empty: on the account, in this browser, and after a reload.
 * - Given a word being composed, none of its letters are saved, also when another device sends the
 *   message in front of it meanwhile. The confirmed word is saved once, behind that message. Given
 *   the page ends before that, the words in front of it are saved.
 */
import { afterEach, expect, it, vi } from "vitest";
import { accountDrafts } from "@prismshadow/penguin-library-workspace/account-drafts";
import type { DraftRows, UserDraftsStore } from "@prismshadow/penguin-library-auth";
import { S } from "../src/lib/strings";
import { flushAccountSync, startAccountSync, stopAccountSync } from "../src/lib/account-sync/sync";
import {
  draftKey,
  loadDraft,
  sessionDraftKey,
} from "@prismshadow/penguin-library-session/web/chat/draft-cache";
import { endTyping } from "@prismshadow/penguin-library-session/web/chat/type-ahead";
import { ADMIN_ME } from "./helpers/admin-settings";
import { whereIs } from "./helpers/agent-app";
import {
  compose,
  button,
  click,
  hasButton,
  run,
  settle,
  type,
  unmountAll,
  waitFor,
} from "./helpers/dom";
import { Rows } from "./helpers/draft-rows";
import { draftWorld, mountDraft, PROJECT_ID } from "./helpers/draft-world";
import { json, type FetchRequest } from "./helpers/fetch";

// The page's socket is the test's to drive, as in draft-send.test.ts.
vi.mock("../test/socket-stand-in", async (importActual) => {
  const actual = await importActual<typeof import("../src/api/socket")>();
  const { socketWorld } = await import("./helpers/api-socket-world");
  return { ...actual, apiSocket: socketWorld.apiSocket };
});

const USER = ADMIN_ME.user.userId;
const MESSAGE = "first asks the pilot";

afterEach(async () => {
  stopAccountSync();
  endTyping(() => true);
  await unmountAll();
  localStorage.clear();
  sessionStorage.clear();
});

/** The same row of numbers under 1 for the same seed. */
const numbers = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
  return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
};

/** The box's save, which waits a moment, and then the account's. */
async function saved() {
  await run(() => new Promise((resolve) => setTimeout(resolve, 400)));
  await run(() => flushAccountSync());
}

/** New chat with `text` typed and on the account, whose requests wait on the `line` while it is slow. */
async function newChat(text: string) {
  const rows = new Rows();
  const change = (_user: string, work: (rows: DraftRows) => unknown) => work(rows);
  const account = accountDrafts({ change } as unknown as UserDraftsStore, () => {});
  const held = () =>
    (account.read(USER, { browser: "x" }) as { drafts: Record<string, object> }).drafts;
  /** What waits on the line. */
  const line: (() => void)[] = [];
  const onLine = () => new Promise<void>((resolve) => line.push(resolve));
  let isSlow = false;
  const world = draftWorld({
    extra: (req) => (req.path === "/api/me/drafts" ? drafts(req) : undefined),
  });
  const drafts = async (req: FetchRequest) => {
    if (isSlow) await onLine();
    const answer =
      req.method === "PATCH"
        ? account.patch(USER, req.body as never)
        : account.read(USER, Object.fromEntries(req.query) as { browser: string });
    if (isSlow) await onLine();
    return json(answer);
  };
  await startAccountSync(USER);
  const router = await mountDraft();
  await waitFor(() => document.querySelector("textarea") !== null, 40);
  const home = document.querySelector("textarea")!;
  home.focus();
  await type(home, text);
  await waitFor(() => hasButton(S.chat.send) && !button(S.chat.send).disabled, 40);
  await saved();
  return { account, held, line, world, router, home, slow: (is: boolean) => void (isSlow = is) };
}

it.each(Array.from({ length: 60 }, (_, seed) => seed))("order %i", async (seed) => {
  const next = numbers(seed + 1);
  const { account, held, line, world, router, home, slow } = await newChat(MESSAGE);

  slow(true);
  world.hold("task");
  await click(button(S.chat.send));
  home.focus();
  await waitFor(() => world.tasks().length === 1, 40);
  const { query } = world.tasks()[0]!;
  // The message reaches the server, and its answer the page.
  line.push(() => {
    const { draft: key = "", browser = "", try: name = "" } = Object.fromEntries(query);
    account.sent(USER, { key, browser, try: name });
    line.push(() => world.release());
  });
  let typed = "";
  let letters = 0;
  const step = async () => {
    // Over the change of page the stand-in is typed in (type-ahead.ts).
    const box = document.querySelector<HTMLTextAreaElement>("[data-next-message]") ?? home;
    const letter = letters % 5 === 4 ? " " : "abcdefghijklmnopqrstuvwxyz"[letters % 26]!;
    letters += 1;
    typed += letter;
    await type(box, box.value + letter);
    if (next() < 0.4) await run(() => void flushAccountSync().catch(() => {}));
    await settle();
    if (line.length > 0 && next() < 0.4) {
      const [go] = line.splice(Math.floor(next() * line.length), 1);
      await run(() => go!());
    }
    await settle();
  };
  for (let steps = 0; steps < 12 || whereIs(router) === "/chat/new"; steps += 1) {
    if (steps > 200) throw new Error("the page never went on");
    await step();
  }
  slow(false);
  while (line.length > 0) await run(() => line.shift()!());
  await run(() => flushAccountSync());
  await settle();

  const conversation = whereIs(router).split("/").at(-1)!;
  const seen = () => ({
    account: held()[`session:${conversation}`] ?? null,
    "New chat, account":
      (held()[`chat:${PROJECT_ID}`] as { text?: string } | undefined)?.text ?? "",
    cached: loadDraft(sessionDraftKey(USER, conversation)).text,
    "New chat, cached": loadDraft(draftKey(USER, PROJECT_ID)).text ?? "",
  });
  const right = {
    account: expect.objectContaining({ text: typed }),
    "New chat, account": "",
    cached: typed,
    "New chat, cached": "",
  };
  expect(seen()).toEqual(right);
  stopAccountSync();
  await startAccountSync(USER);
  expect(seen()).toEqual(right);
});

const KEY = `chat:${PROJECT_ID}`;
const homeText = (drafts: Record<string, object>) => (drafts[KEY] as { text?: string }).text;

it("saves a word once it is confirmed, and none of its letters", async () => {
  const { account, held, home } = await newChat("看潮汐表，");
  const letters = ["z", "zai", "zai kan", "zai kan chuan", "再看船期"];
  const texts: (string | undefined)[] = [];
  const after = async () => {
    await saved();
    texts.push(homeText(held()));
    if (texts.length !== 3) return;
    // Another device sends what stands there.
    const { states } = account.read(USER, { browser: "phone" }) as {
      states: Record<string, object>;
    };
    const message = { name: "m1", text: "看潮汐表，" };
    const save = { key: KEY, draft: held()[KEY], at: states[KEY], try: "m1", message };
    account.patch(USER, { browser: "phone", saves: [save] } as never);
    account.sent(USER, { key: KEY, browser: "phone", try: "m1" });
  };
  await compose(home, home.value.length, letters, { after });
  await saved();
  await run(() => void home.dispatchEvent(new Event("blur")));
  await saved();
  expect(texts.slice(0, 3)).toEqual(["看潮汐表，", "看潮汐表，", "看潮汐表，"]);
  // Known limit: the message stays in front, as with words typed and not saved yet. What it leaves
  // on the account is an empty draft without a name, which reads like words deleted over there.
  expect(homeText(held())).toBe("看潮汐表，再看船期");
  expect(home.value).toBe(homeText(held()));
});

it("keeps the words before a composition that the page's end breaks off", async () => {
  const { held, home } = await newChat("看");
  // Not saved yet as the composition begins.
  await type(home, "看潮汐表，");
  await compose(home, home.value.length, ["z", "zai"], { isOpen: true });
  await run(() => void window.dispatchEvent(new Event("pagehide")));
  await run(() => flushAccountSync());
  expect(homeText(held())).toBe("看潮汐表，");
  expect(loadDraft(draftKey(USER, PROJECT_ID)).text).toBe("看潮汐表，");
});
