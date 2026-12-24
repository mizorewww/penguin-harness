// @vitest-environment jsdom
/**
 * How often the conversation list draws itself (state/sessions.tsx), through the real provider,
 * its user event stream and the notification hook.
 *
 * - Several messages of the server within one frame are one render, with all they said.
 * - What a person does is drawn at once, with what the server said just before.
 * - A run that starts and ends within one frame is still told as finished, and so is one in a
 *   window that is given no frame, by the name it has by then.
 * - A page that follows one conversation (useSessionRows, useSessionsBase) is drawn when that one
 *   changes, when the list is first there or a machine is lost, and not for another conversation,
 *   nor for a list read again that says the same.
 * - A run that ends in a conversation on screen is one render, with the new state and the reply
 *   read; the page that then marks it read draws nothing more. In one that is not on screen the
 *   same render has it unread.
 * - A list (useSessionList) is not drawn for a request that waits or a task in the background, nor
 *   for a list read again that says the same; the row it holds (useSessionRow) is, with the mark, and
 *   the other rows are not. A run's start and its end draw the list with the row, in one render.
 * - Whoever reads the conversations hears of a change by itself, also under parts of the page that
 *   are not drawn: a run, a name, a request that waits, one archived or deleted on another device.
 *   They all have it in the same render, and what reads nothing is not drawn.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Fragment, createElement as h, memo, useRef } from "react";
import { MemoryRouter } from "react-router";
import type { AgentSummary, ServerEvent, SessionInfo } from "@prismshadow/penguin-server/api";
import type { LaidOutSession } from "../src/lib/still-rows";
import { AuthProvider } from "../src/state/auth";
import { ProjectProvider, useProject } from "../src/state/project";
import {
  SessionsProvider,
  useSessionList,
  useSessionRow,
  useSessionRowNow,
  useSessionRows,
  useSessions,
  useSessionsBase,
  useSessionsIfAny,
} from "../src/state/sessions";
import { useCompletionNotifications } from "../src/state/use-completion-notifications";
import { sessionRowActivity } from "../src/lib/session-activity";
import {
  noteSessionSeen,
  resetSessionSeenCache,
  sessionSeenKey,
  useSessionSeen,
  watchSession,
} from "../src/lib/session-seen";
import { writeNotificationsEnabled } from "../src/lib/notification-pref";
import { ADMIN_ME } from "./helpers/admin-settings";
import {
  button,
  click,
  mount,
  run,
  settle,
  unmountAll,
  waitFor,
  waitForMotion,
} from "./helpers/dom";
import { apiError, json, stubFetch } from "./helpers/fetch";
import { socketWorld } from "./helpers/api-socket-world";

vi.mock("./socket-stand-in", async (importActual) => {
  const actual = await importActual<typeof import("./socket-stand-in")>();
  const { socketWorld } = await import("./helpers/api-socket-world");
  return { ...actual, apiSocket: socketWorld.apiSocket };
});

const P = "p";
const session = (sessionId: string, over: Partial<SessionInfo> = {}): SessionInfo => ({
  sessionId,
  projectId: P,
  agentId: "default_agent",
  provider: "anthropic",
  modelId: "claude-sonnet-4",
  workspace: "/w",
  approvalMode: "allow-all",
  sandbox: { mode: "danger-full-access", network: "open" },
  title: sessionId,
  createdAt: "2026-12-23T09:00:00.000Z",
  lastActiveAt: "2026-12-23T09:00:00.000Z",
  status: "idle",
  pendingApprovalCount: 0,
  pendingFollowUpCount: 0,
  hasTrace: true,
  archived: false,
  ...over,
});

/** The server's list, which each answer copies as JSON does. */
let listed: SessionInfo[];
let frames: Map<number, () => void>;
let finished: { sessionId: string; body: string }[];
let renders: SessionInfo[][];

const frame = () =>
  run(() => {
    const due = [...frames.values()];
    frames.clear();
    for (const go of due) go();
  });
const says = (event: ServerEvent) => run(() => socketWorld.push("/api/events", event));
const state = (sessionId: string, now: SessionInfo["status"], minute: number): ServerEvent => ({
  type: "session_state",
  sessionId,
  projectId: P,
  state: now,
  lastActiveAt: `2026-12-23T10:${String(minute).padStart(2, "0")}:00.000Z`,
  hasTrace: true,
});
const title = (sessionId: string, words: string): ServerEvent =>
  ({ type: "session_title", sessionId, projectId: P, title: words }) as ServerEvent;
const last = () => renders.at(-1)!;
const row = (sessionId: string) => last().find((s) => s.sessionId === sessionId)!;

function Page() {
  const { sessions, remove } = useSessions();
  renders.push(sessions);
  return h(
    Fragment,
    null,
    h("button", { onClick: () => remove("b") }, "delete b"),
    h("button", { onClick: () => remove("a") }, "delete a"),
    h("p", null, sessions.length),
  );
}
/** The list's marks, as the sidebar works them out: each draw's mark of "a", and of "b". */
let marks: string[];
function Marks() {
  const { sessions } = useSessions();
  const seen = useSessionSeen(P);
  const of = (id: string) => sessions.find((s) => s.sessionId === id);
  const mark = (id: string) => of(id) && (sessionRowActivity(of(id)!, seen, null) ?? "read");
  marks.push(`${mark("a")} ${mark("b")}`);
  return null;
}
/** A page that shows the conversation "a", and what each of its renders held. */
let shown: { row: SessionInfo | undefined; loading: boolean }[];
function OnePage() {
  const { loading } = useSessionsBase();
  const [row] = useSessionRows((rows) => rows.filter((s) => s.sessionId === "a"));
  shown.push({ row, loading });
  return null;
}
/** A list with its rows, as the sidebar holds them: each render of the list and of a row. */
let drawn: string[];
const ListRow = memo(function ListRow({ laidOut }: { laidOut: LaidOutSession }) {
  const s = useSessionRow(laidOut);
  drawn.push(`${s.sessionId} ${s.status} ${s.pendingApprovalCount}`);
  return null;
});
/** What a press on the list as it was drawn last says of a conversation. */
let pressed: (sessionId: string) => SessionInfo;
function List() {
  const { sessions } = useSessionList();
  const rowNow = useSessionRowNow();
  pressed = (sessionId) => rowNow(sessions.find((s) => s.sessionId === sessionId)!);
  drawn.push("list");
  return sessions.map((s) => h(ListRow, { key: s.sessionId, laidOut: s }));
}
/**
 * A list whose rows outlive their conversations, as the sidebar's do while they fade out or the
 * pointer rests on it: each goes on with the row it was laid out with last.
 */
let left: Map<string, string>;
const LeavingRow = memo(function LeavingRow({ laidOut }: { laidOut: LaidOutSession }) {
  const s = useSessionRow(laidOut);
  const tasks = s.backgroundTasks?.processes ?? 0;
  left.set(s.sessionId, `${s.status} ${s.pendingApprovalCount} ${tasks}`);
  return null;
});
/** Draws the rows that have left in a place of their own, so that they are mounted anew. */
let leftNow: (sessionId: string) => SessionInfo;
function LeavingList() {
  const { sessions } = useSessionList();
  const rowNow = useSessionRowNow();
  const held = useRef(new Map<string, LaidOutSession>());
  for (const s of sessions) held.current.set(s.sessionId, s);
  leftNow = (sessionId) => rowNow(held.current.get(sessionId)!);
  const here = new Set(sessions.map((s) => s.sessionId));
  return [...held.current.values()].map((s) =>
    h(LeavingRow, { key: `${s.sessionId} ${here.has(s.sessionId)}`, laidOut: s }),
  );
}
/** What each reader was drawn with, under a part of the page that is never drawn again. */
let heard: string[];
const said = (rows: readonly SessionInfo[] | undefined) =>
  (rows ?? [])
    .map((s) => `${s.sessionId} ${s.title} ${s.status} ${s.pendingApprovalCount} ${s.archived}`)
    .join(", ");
function HearsAll() {
  heard.push(said(useSessions().sessions));
  return null;
}
function HearsIfAny() {
  heard.push(said(useSessionsIfAny()?.sessions));
  return null;
}
function HearsList() {
  const { sessions } = useSessionList();
  const rowNow = useSessionRowNow();
  heard.push(said(sessions.map(rowNow)));
  return null;
}
let bystanders = 0;
function Bystander() {
  bystanders += 1;
  return null;
}
const Resting = memo(function Resting() {
  bystanders += 1;
  return h(Fragment, null, h(HearsAll), h(HearsIfAny), h(HearsList), h(Bystander));
});
let toProject: (projectId: string) => void;
function Projects() {
  toProject = useProject().setCurrentProjectId;
  return null;
}
function Notices() {
  useCompletionNotifications();
  return null;
}

async function open() {
  await mount(
    h(
      MemoryRouter,
      null,
      h(
        AuthProvider,
        null,
        h(
          ProjectProvider,
          null,
          h(
            SessionsProvider,
            { userEvents: [], children: null },
            h(Page),
            h(OnePage),
            h(Marks),
            h(List),
            h(LeavingList),
            h(Projects),
            h(Notices),
            h(Resting),
          ),
        ),
      ),
    ),
  );
  await waitFor(() => renders.length > 0 && last().length === listed.length);
  await settle();
  await frame();
  renders.length = 0;
  shown.length = 0;
  marks.length = 0;
  expect(drawn).toContain("list");
  drawn.length = 0;
  heard.length = 0;
  bystanders = 0;
}

beforeEach(() => {
  listed = ["a", "b", "c"].map((id) => session(id));
  frames = new Map();
  finished = [];
  renders = [];
  shown = [];
  marks = [];
  drawn = [];
  heard = [];
  left = new Map();
  localStorage.clear();
  localStorage.setItem("penguin.lastProjectId", P);
  let id = 0;
  vi.stubGlobal("requestAnimationFrame", (go: () => void) => (frames.set(++id, go), id));
  vi.stubGlobal("cancelAnimationFrame", (which: number) => frames.delete(which));
  // Only `frame` brings the next frame. The timer that stands in for one (lib/once-a-frame.ts)
  // carries the same function: on a slow machine it would come first.
  const later = globalThis.setTimeout;
  vi.stubGlobal("setTimeout", ((go: () => void, ...more: [number?]) =>
    [...frames.values()].includes(go) ? undefined : later(go, ...more)) as typeof setTimeout);
  vi.stubGlobal("Notification", { permission: "granted" });
  vi.stubGlobal("penguinNotices", {
    finished: (notice: { sessionId: string; body: string }) => finished.push(notice),
    onOpen: () => () => undefined,
  });
  stubFetch((request) => {
    if (request.path === "/api/me") return json(ADMIN_ME);
    if (request.path === "/api/me/prefs") return json({ prefs: {} });
    if (request.path === "/api/projects")
      return json({
        projects: [
          { projectId: P, name: P, role: "owner", ownerUserId: "admin" },
          { projectId: "other", name: "other", role: "owner", ownerUserId: "admin" },
        ],
      });
    if (request.path === "/api/projects/other/agents") return json({ agents: [] });
    if (request.path === `/api/projects/${P}/agents`)
      return json({ agents: [{ agentId: "default_agent" } as AgentSummary] });
    if (request.path === `/api/projects/${P}/sessions/batch`)
      return json({ results: [{ agentId: "default_agent", ok: true, sessions: listed }] });
    return apiError(404, "not_found");
  });
});
afterEach(async () => {
  await unmountAll();
  socketWorld.reset();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("messages of the server", () => {
  it("within one frame they are one render, with all they said", async () => {
    await open();
    await says(state("b", "running", 1));
    await says(title("b", "First words"));
    await says(title("b", "A better name"));
    expect(renders).toHaveLength(0);
    await frame();
    expect(renders).toHaveLength(1);
    expect(row("b")).toMatchObject({ status: "running", title: "A better name" });
  });

  it("a person's own change is drawn at once, with what was said just before", async () => {
    await open();
    await says(state("a", "running", 1));
    await click(button("delete b"));
    expect(renders).toHaveLength(1);
    expect(last().map((s) => s.sessionId)).toEqual(["c", "a"]);
    expect(row("a").status).toBe("running");
    await frame();
    expect(renders).toHaveLength(1);
  });
});

describe("a finished run", () => {
  it("is told though it started and ended within one frame", async () => {
    writeNotificationsEnabled(true);
    await open();
    await says(state("b", "running", 1));
    await says(title("b", "Named"));
    await says(state("b", "idle", 2));
    expect(finished).toHaveLength(1);
    expect(finished[0]).toMatchObject({ sessionId: "b", body: expect.stringContaining("Named") });
    await frame();
    expect(finished).toHaveLength(1);
  });
});

describe("a run that ends", () => {
  beforeEach(() => {
    resetSessionSeenCache();
    // This browser first saw the Project before any of these runs.
    const seededAt = Date.parse("2026-12-23T09:30:00.000Z");
    localStorage.setItem(sessionSeenKey(P), JSON.stringify({ seededAt, seen: {} }));
  });

  it("on screen brings its state and the read mark in one render", async () => {
    await open();
    const leave = watchSession(P, "a");
    await says(state("a", "running", 1));
    await frame();
    marks.length = 0;
    await says(state("a", "idle", 2));
    expect(marks).toEqual([]);
    await frame();
    expect(marks).toEqual(["read read"]);
    // The page's own effect, one tick later: it is read already, and nothing is drawn.
    await run(() => noteSessionSeen(P, "a", "2026-12-23T10:02:00.000Z"));
    await frame();
    expect(marks).toHaveLength(1);
    leave();
  });

  it("out of sight is unread in that same render, and so is one that was left before", async () => {
    await open();
    watchSession(P, "a")();
    await says(state("a", "running", 1));
    await says(state("b", "running", 1));
    await frame();
    marks.length = 0;
    await says(state("a", "idle", 2));
    await says(state("b", "idle", 2));
    await frame();
    expect(marks).toEqual(["completedUnread completedUnread"]);
  });
});

describe("a page that shows one conversation", () => {
  it("is drawn when that one changes, and for no other", async () => {
    await open();
    await says(state("b", "running", 1));
    await says(title("c", "Another"));
    await frame();
    expect(renders).toHaveLength(1);
    expect(shown).toEqual([]);
    await says(title("a", "This one"));
    await frame();
    expect(shown.map((s) => s.row?.title)).toEqual(["This one"]);
  });

  it("is not drawn for a new conversation, nor for a list read again that says the same", async () => {
    await open();
    listed = [session("new", { lastActiveAt: "2026-12-23T11:00:00.000Z" }), ...listed];
    await says({ type: "session_created", projectId: P, source: "user" } as ServerEvent);
    await waitFor(() => renders.length > 0 && last().length === 4);
    await says({ type: "session_created", projectId: P, source: "user" } as ServerEvent);
    await settle();
    expect(shown).toEqual([]);
  });

  it("holds its row and the list's state from the first list on", async () => {
    await open();
    await click(button("delete a"));
    expect(shown).toEqual([{ row: undefined, loading: false }]);
  });
});

describe("whoever reads the conversations", () => {
  const event = (over: object) => ({ sessionId: "b", projectId: P, ...over }) as ServerEvent;
  const others = ["a a idle 0 false", "c c idle 0 false"];
  const cases: [string, ServerEvent, string | null, number][] = [
    ["a reply that starts", state("b", "running", 1), "b b running 0 false", 3],
    ["a new name", title("b", "Renamed"), "b Renamed idle 0 false", 3],
    // The laid-out list rests for a mark: its row alone is drawn (useSessionRow).
    ["a waiting question", event({ type: "session_approvals", count: 1 }), "b b idle 1 false", 2],
    [
      "a chat archived on another device",
      event({ type: "session_archived", archived: true }),
      "b b idle 0 true",
      3,
    ],
    ["a chat deleted on another device", event({ type: "session_deleted" }), null, 3],
  ];

  it.each(cases)("hears of %s, all of them at once", async (_what, told, now, readers) => {
    await open();
    await says(told);
    // A change of what is listed is gathered for a moment first.
    for (let i = 0; i < 100 && heard.length === 0; i++) {
      await run(() => new Promise((resolve) => setTimeout(resolve, 10)));
      await frame();
    }
    expect(heard).toHaveLength(readers);
    for (const what of heard)
      expect(what.split(", ").sort()).toEqual([...others, ...(now === null ? [] : [now])].sort());
    expect(bystanders).toBe(0);
  });

  it("has nothing outside the provider, and none of a Project that is left", async () => {
    await open();
    await run(() => toProject("other"));
    await settle();
    await frame();
    expect(heard.length).toBeGreaterThan(0);
    expect(heard.at(-1)).toBe("");
    await unmountAll();
    heard.length = 0;
    await mount(h(HearsIfAny));
    expect(heard).toEqual([""]);
  });
});

describe("a list of the conversations", () => {
  const waits = (sessionId: string, count: number): ServerEvent =>
    ({ type: "session_approvals", sessionId, projectId: P, count }) as ServerEvent;

  it("is not drawn for a request that waits: its row alone is, with the mark", async () => {
    await open();
    await says(waits("b", 1));
    await frame();
    expect(drawn).toEqual(["b idle 1"]);
  });

  it("tells a press what goes on now, though it was not drawn for it", async () => {
    await open();
    await says(waits("b", 1));
    expect(pressed("b").pendingApprovalCount).toBe(1);
    await frame();
    expect(pressed("b").pendingApprovalCount).toBe(1);
    expect(drawn).not.toContain("list");
  });

  it("is drawn once with the row as a run starts, and once as it ends", async () => {
    await open();
    await says(state("b", "running", 1));
    await frame();
    expect(drawn).toEqual(["list", "b running 0"]);
    drawn.length = 0;
    await says(waits("b", 1));
    await frame();
    expect(drawn).toEqual(["b running 1"]);
    drawn.length = 0;
    await says(waits("b", 0));
    await says(state("b", "idle", 2));
    await frame();
    expect(drawn).toEqual(["list", "b idle 0"]);
  });

  it("is not drawn for a list read again that says the same", async () => {
    await open();
    await says({ type: "session_created", projectId: P, source: "user" } as ServerEvent);
    await settle();
    await frame();
    expect(drawn).toEqual([]);
  });
});

describe("a row whose conversation has left the list", () => {
  /** Deleted in another window: the list gathers such news for a moment. */
  const isDeleted = async (sessionId: string) => {
    await says({ type: "session_deleted", sessionId, projectId: P } as ServerEvent);
    await waitForMotion(() => last().every((s) => s.sessionId !== sessionId));
    await frame();
  };
  const asked = { status: "running", pendingApprovalCount: 1 } as const;
  const answers = async () => {
    await says({
      type: "session_approvals",
      sessionId: "b",
      projectId: P,
      count: 0,
    } as ServerEvent);
    await frame();
    expect(left.get("b")).toBe("running 0 0");
  };

  it("does not ask again after it was answered, as it is deleted elsewhere", async () => {
    listed = [session("a"), session("b", asked)];
    await open();
    expect(left.get("b")).toBe("running 1 0");
    await answers();
    await isDeleted("b");
    expect(left.get("b")).toBe("running 0 0");
    expect(leftNow("b").pendingApprovalCount).toBe(0);
  });

  it("does not ask again as the Project is switched", async () => {
    listed = [session("a"), session("b", asked)];
    await open();
    await answers();
    await run(() => toProject("other"));
    await waitFor(() => last().length === 0);
    await frame();
    expect(left.get("b")).toBe("running 0 0");
    expect(leftNow("b").pendingApprovalCount).toBe(0);
  });

  it("does not bring back a background task that is over", async () => {
    listed = [session("a"), session("b", { backgroundTasks: { processes: 1, subagents: 0 } })];
    await open();
    expect(left.get("b")).toBe("idle 0 1");
    await says({ type: "session_background", sessionId: "b", processes: 0, subagents: 0 });
    await frame();
    expect(left.get("b")).toBe("idle 0 0");
    await isDeleted("b");
    expect(left.get("b")).toBe("idle 0 0");
    expect(leftNow("b").backgroundTasks).toBeUndefined();
  });
});
