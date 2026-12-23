/** @vitest-environment jsdom */
/**
 * A conversation that waits for the person's approval: the line over the sidebar's foot, what a
 * screen reader hears and the system notification, over the one fake server.
 *
 * - Given others than the open one wait, the line names the one that waited longest and how many
 *   wait. A click opens that one, and the line goes on to the next, round to the first; with one
 *   left it says no number; with none it is gone. The folded sidebar's hourglass has the same name
 *   and does the same.
 * - Given a press lands as the line comes, or a second one as it has just gone on to the next, it
 *   opens nothing. Given the pointer rests on the line as the last one stops waiting, its place
 *   stays, empty, until the pointer has left: the list does not come back under a second press.
 * - Given the list is scrolled to its end, as the line goes the list gets the line's height as room
 *   under its last row, so no row slides; scrolling back takes the room away again.
 * - One the person archived while it worked counts like any other. Given only the open conversation
 *   waits, or a subagent's or one a program opened and nobody kept, there is no line.
 * - A screen reader hears of a conversation once, as it starts to wait: not again as others come and
 *   go, and not as the reader leaves the one that was open. What it said goes with the wait.
 * - Given the window is not in front and notifications are on, a conversation that starts to wait
 *   notifies once, without a sound; what waited when the window opened does not, nor anything
 *   while the window is in front or the switch is off.
 */
import { createElement as h, act } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { SessionInfo } from "@prismshadow/penguin-server/api";
import type { ChatDrafts } from "@prismshadow/penguin-library-session/web/chat";
import { CompanyProvider } from "@prismshadow/penguin-library-organization/web/company/company-state";
import { SidebarProvider } from "@prismshadow/penguin-kit";
import { writeNotificationsEnabled } from "../src/lib/notification-pref";
import { setActiveStrings, zh } from "../src/lib/strings";
import { en } from "../src/lib/strings-en";
import { useSessions } from "../src/state/sessions";
import { ThemeProvider } from "../src/state/theme";
import { useCompletionNotifications } from "../src/state/use-completion-notifications";
import { sidebarDeps, type SidebarDeps } from "../src/web-app/sidebar/deps";
import { Sidebar } from "../src/web-app/sidebar/sidebar";
import { WaitingStatus } from "../src/web-app/sidebar/waiting-line";
import { AGENT_ID, PROJECT_ID, agentServer, mountAgentApp, whereIs } from "./helpers/agent-app";
import { click, unmountAll, waitFor } from "./helpers/dom";

const drafts: ChatDrafts = {
  newChatId: "new",
  useParked: () => [],
  removeParked: () => undefined,
  forgetSession: () => undefined,
  prepareNewChat: () => undefined,
  useNewChat: () => () => undefined,
};
const deps: SidebarDeps = {
  sections: [],
  modes: [],
  badges: [],
  useModes: () => [],
  useNotes: () => new Map(),
  drafts,
};
const Column = sidebarDeps.provide(deps, Sidebar);

/** `minute`: when it was last active, and so since when it waits. */
const session = (sessionId: string, minute: number, over: Partial<SessionInfo> = {}) =>
  ({
    sessionId,
    projectId: PROJECT_ID,
    agentId: AGENT_ID,
    title: `Chat ${sessionId}`,
    provider: "anthropic",
    modelId: "claude-sonnet-4",
    workspace: "/w",
    approvalMode: "always-ask",
    sandbox: { mode: "danger-full-access", network: "open" },
    createdAt: "2026-08-19T09:00:00.000Z",
    lastActiveAt: `2026-08-19T10:${String(minute).padStart(2, "0")}:00.000Z`,
    status: "running",
    pendingApprovalCount: 1,
    pendingFollowUpCount: 0,
    hasTrace: true,
    archived: false,
    ...over,
  }) as SessionInfo;

const listed: SessionInfo[] = [];
let reload: () => Promise<unknown> | void = () => undefined;
function Shell() {
  reload = useSessions().reload;
  useCompletionNotifications();
  return null;
}

/** The server's list becomes `rows`, and the page hears of it. */
async function now(...rows: SessionInfo[]) {
  listed.splice(0, listed.length, ...rows);
  await act(async () => void (await reload()));
}

async function open(at: string, ...rows: SessionInfo[]) {
  listed.splice(0, listed.length, ...rows);
  agentServer(undefined, { sessions: listed });
  const page = h(
    ThemeProvider,
    null,
    h(
      CompanyProvider,
      null,
      h(Shell),
      h(WaitingStatus),
      h(SidebarProvider, null, h("aside", { "aria-label": "Sidebar" }, h(Column))),
    ),
  );
  return mountAgentApp(page, { route: "/chat/:sessionId", at: `/chat/${at}` });
}

const line = () => {
  const shown = document.querySelector<HTMLElement>('[data-slot="waiting-line"]');
  return shown?.closest("[inert]") ? null : shown;
};
/** The folded sidebar's; the stylesheet shows the one or the other. */
const hourglass = () => {
  const shown = document.querySelector<HTMLElement>('[data-slot="waiting-rail"]');
  return shown?.closest("[inert]") ? null : shown;
};
const place = () => document.querySelector<HTMLElement>('[data-slot="waiting-place"]')!;
/** The pointer comes over the line, or leaves it. */
const point = (type: "pointerover" | "pointerout") =>
  act(async () => void place().dispatchEvent(new MouseEvent(type, { bubbles: true })));
/** A press on a line that has stood there for a while. */
let later = 0;
const realNow = performance.now.bind(performance);
async function press(on = line()) {
  later += 1000;
  await click(on!);
}
const words = () => line()?.getAttribute("aria-label") ?? null;
const waiting = (id: string, count: number) => en.nav.waiting(`Chat ${id}`, count);
const said = () => document.querySelector('span[role="status"].sr-only')!.textContent;

const shown: Array<{ title: string; options: NotificationOptions }> = [];
class FakeNotification {
  static permission = "granted";
  constructor(title: string, options: NotificationOptions) {
    shown.push({ title, options });
  }
}

beforeAll(() => setActiveStrings(en));
afterAll(() => setActiveStrings(zh));
beforeEach(() => {
  shown.length = 0;
  later = 0;
  vi.spyOn(performance, "now").mockImplementation(() => realNow() + later);
  vi.stubGlobal("Notification", FakeNotification);
  vi.spyOn(document, "hasFocus").mockReturnValue(false);
  writeNotificationsEnabled(true);
});
afterEach(async () => {
  await unmountAll();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("names the conversation that waited longest, opens it, and goes on to the next", async () => {
  const router = await open("c", session("a", 5), session("b", 1), session("c", 0));
  await waitFor(() => line() !== null);
  expect(words()).toBe(waiting("b", 2));
  expect(line()!.textContent).toContain("Chat b");
  expect(hourglass()!.getAttribute("aria-label")).toBe(waiting("b", 2));

  await press(hourglass());
  expect(whereIs(router)).toBe("/chat/b");
  // Nobody has answered yet: the next one, though the one just left has waited longer.
  expect(words()).toBe(waiting("a", 2));
  await press();
  expect(whereIs(router)).toBe("/chat/a");
  expect(words()).toBe(waiting("c", 2));

  await press();
  expect(whereIs(router)).toBe("/chat/c");
  await now(session("a", 5), session("b", 9, { pendingApprovalCount: 0 }), session("c", 0));
  expect(words()).toBe(waiting("a", 1));
  expect(line()!.textContent).not.toMatch(/\d/);

  await now(session("a", 9, { pendingApprovalCount: 0 }), session("c", 0));
  expect([line(), hourglass()]).toEqual([null, null]);
});

it("opens nothing on a press that lands as it comes, or as it goes on", async () => {
  // Only `press` lets time pass here, however slow the machine.
  const start = realNow();
  vi.mocked(performance.now).mockImplementation(() => start + later);
  const quiet = { pendingApprovalCount: 0 };
  const router = await open("c", session("a", 5, quiet), session("b", 1, quiet));
  await now(session("a", 5), session("b", 1));
  await click(line()!);
  expect(whereIs(router)).toBe("/chat/c");
  await press();
  expect(whereIs(router)).toBe("/chat/b");
  await click(line()!);
  expect(whereIs(router)).toBe("/chat/b");
});

it("keeps its place empty under the pointer until it has left", async () => {
  const router = await open("c", session("b", 1));
  await waitFor(() => line() !== null);
  await point("pointerover");
  await press();
  expect(whereIs(router)).toBe("/chat/b");
  expect(line()).toBeNull();
  expect(place().hasAttribute("data-open")).toBe(true);
  await point("pointerout");
  expect(place().hasAttribute("data-open")).toBe(false);
});

it("moves no row of a list scrolled to its end as it goes", async () => {
  await open("c", session("b", 1));
  await waitFor(() => line() !== null);
  // The rows are 1111 px high; the box around them has 320 px, less the line's 33 while it stands.
  const list = document.querySelector<HTMLElement>('[data-slot="sidebar-content"]')!;
  const room = () => Number.parseFloat(list.style.getPropertyValue("--list-room")) || 0;
  const standing = () => (place().hasAttribute("data-open") ? 33 : 0);
  let top = 0;
  Object.defineProperties(list, {
    scrollHeight: { get: () => 1111 + room() },
    clientHeight: { get: () => 320 - standing() },
    // As a browser does: no further than the end.
    scrollTop: {
      get: () => (top = Math.min(top, list.scrollHeight - list.clientHeight)),
      set: (to: number) => (top = to),
    },
  });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.hasAttribute("data-line") ? 33 : this === place() ? standing() : 0;
  });
  const scrollTo = (to: number) => {
    list.scrollTop = to;
    list.dispatchEvent(new Event("scroll"));
    return room();
  };
  const goes = async () => {
    await now(session("b", 1, { pendingApprovalCount: 0 }));
    expect(line()).toBeNull();
  };
  // It comes again, now that it can be measured.
  await goes();
  await now(session("b", 1));
  scrollTo(824);
  await goes();
  expect([list.scrollTop, room()]).toEqual([824, 33]);
  expect([scrollTo(800), scrollTo(700), scrollTo(791)]).toEqual([9, 0, 0]);

  await now(session("b", 1));
  scrollTo(100);
  await goes();
  expect([list.scrollTop, room()]).toEqual([100, 0]);
});

it("leaves out the open conversation, a subagent's and a program's", async () => {
  await open("a", session("a", 1));
  await now(
    session("a", 1),
    session("b", 2, { archived: true, source: "schedule" }),
    session("c", 3, { source: "subagent" }),
  );
  expect(line()).toBeNull();
  expect(said()).toBe("");
});

it("counts one the person archived while it worked", async () => {
  await open("a", session("a", 1));
  await now(session("a", 1), session("b", 2, { archived: true, source: "user" }));
  expect(words()).toBe(waiting("b", 1));
  expect(said()).toBe(waiting("b", 1));
});

it("tells a screen reader once of each conversation that starts to wait", async () => {
  await open("a", session("a", 1), session("b", 2, { pendingApprovalCount: 0 }));
  const heard: Array<string | null> = [];
  const region = document.querySelector('span[role="status"].sr-only')!;
  const watch = new MutationObserver(() => heard.push(region.textContent));
  watch.observe(region, { childList: true, characterData: true, subtree: true });

  await now(session("a", 1), session("b", 2));
  await now(session("a", 1), session("b", 2, { pendingApprovalCount: 3 }));
  await now(session("a", 1), session("b", 2), session("d", 4, { pendingApprovalCount: 0 }));
  expect(heard).toEqual([waiting("b", 1)]);

  // Leaving the open one, which waits as well, says nothing new.
  await press();
  expect(words()).toBe(waiting("a", 1));
  expect(heard.filter(Boolean)).toEqual([waiting("b", 1)]);
  watch.disconnect();
});

it("says no more of one than it still is: answered, the words go; asking again, they are news", async () => {
  await open("a", session("a", 1, { pendingApprovalCount: 0 }), session("b", 2));
  await now(session("b", 2), session("d", 3));
  expect(said()).toBe(waiting("d", 2));
  await now(session("b", 2), session("d", 3, { pendingApprovalCount: 0 }));
  expect(said()).toBe("");
  await now(session("b", 2), session("d", 3));
  expect(said()).toBe(waiting("d", 2));
});

it("notifies once, silently, when one starts to wait behind another window", async () => {
  await open("a", session("a", 1), session("b", 2, { pendingApprovalCount: 0 }));
  await waitFor(() => place() !== null);
  expect(shown).toEqual([]);

  await now(session("a", 1), session("b", 2));
  await now(session("a", 1), session("b", 2, { pendingApprovalCount: 2 }));
  expect(shown.map((n) => [n.title, n.options.silent])).toEqual([
    [en.notify.waiting("Chat b"), true],
  ]);
});

it("stays quiet in the window in front, and with the switch off", async () => {
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  const focus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
  await open("a", session("b", 2, { pendingApprovalCount: 0 }));
  await now(session("b", 2));
  focus.mockReturnValue(false);
  writeNotificationsEnabled(false);
  await now(session("b", 2), session("d", 3));
  // What happened in either is over: turning the switch on brings none of it back.
  await act(async () => writeNotificationsEnabled(true));
  expect(shown).toEqual([]);
});
