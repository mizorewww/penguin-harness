// @vitest-environment jsdom
/**
 * A session's stream while the page is hidden (the window hidden or minimized; a window that is
 * only covered stays visible to the page): events are stored, nothing is drawn, and the return
 * draws them in one render right after the first frame.
 *
 * - Given a session streaming on screen, when the page is hidden and events arrive, then every
 *   event is in the model and the session draws nothing — not even when timers and frames run.
 * - Given a flush armed just before the page hid, when its timer fires while hidden, then it
 *   draws nothing.
 * - Given a frame armed just before the page hid, when the page is shown again, then what
 *   arrived is drawn in exactly one render, not two.
 * - Given events arrived while hidden, when the page is shown again, then they are drawn in one
 *   render after the first frame, and later events draw as before.
 * - Given the session keeps streaming after the return, when an event arrives before the
 *   catch-up has run, then the catch-up draws it and no flush draws it again.
 * - Given a navigation started as a transition (the router renders them so) right after the
 *   return, then the catch-up commits on its own, not inside the navigation's render.
 * - Given a key press right after the return, before the catch-up has run, then the catch-up is
 *   drawn first, and what reads the model on `version` is current when the press is handled.
 * - Given nothing arrived while hidden, when the page is shown again, then nothing re-renders.
 * - Given a running session parked behind a hidden page, when events arrive, then the parked
 *   controller keeps them, and re-opening it after the return draws them without a reload or a
 *   reconnect.
 * - Given events arrived while hidden, when the conversation changes to another before the return,
 *   then the return draws nothing more: the change drew the new one whole.
 * - Given a run that ended while hidden, when the conversation is switched away from right after
 *   the return, before the catch-up has run, then switching back draws what arrived.
 */
import {
  Activity,
  Profiler,
  createElement as h,
  startTransition,
  useEffect,
  useState,
} from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assistantText } from "@prismshadow/amsp";
import type { SessionStatus } from "@prismshadow/penguin-server/api";
import type {
  HistoryStreamHandlers,
  HistoryStreamQuery,
  StreamHandlers,
  StreamOptions,
} from "@prismshadow/penguin-web/internal";
import { mount, run, unmountAll } from "@prismshadow/penguin-web/test-helpers/dom";
import { apiError, json, stubFetch } from "@prismshadow/penguin-web/test-helpers/fetch";

interface LiveCall {
  handlers: StreamHandlers;
  options?: Pick<StreamOptions, "lastEventId">;
  closed: boolean;
}

const mocks = vi.hoisted(() => ({
  liveCalls: [] as LiveCall[],
  historyCalls: [] as Array<{ query: HistoryStreamQuery; handlers: HistoryStreamHandlers }>,
}));

vi.mock("@prismshadow/penguin-web/test/sse", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@prismshadow/penguin-web/test/sse")>();
  return {
    ...actual,
    openSessionStream: (
      _sessionId: string,
      handlers: StreamHandlers,
      options?: Pick<StreamOptions, "lastEventId">,
    ) => {
      const call: LiveCall = { handlers, options, closed: false };
      mocks.liveCalls.push(call);
      return {
        close: () => {
          call.closed = true;
        },
      };
    },
    openHistoryStream: (
      _sessionId: string,
      query: HistoryStreamQuery,
      handlers: HistoryStreamHandlers,
    ) => {
      mocks.historyCalls.push({ query, handlers });
      return { close: () => undefined };
    },
    openTraceBodyStream: () => ({ close: () => undefined }),
  };
});

import {
  useSessionStream,
  type SessionStreamState,
} from "@prismshadow/penguin-library-session/web/chat/use-session-stream";

let visibility: DocumentVisibilityState = "visible";

function setVisibility(next: DocumentVisibilityState) {
  visibility = next;
  document.dispatchEvent(new Event("visibilitychange"));
}

function finishHistory(callIndex: number) {
  const call = mocks.historyCalls[callIndex]!;
  call.handlers.onPage?.({ windowId: `w-${callIndex}`, count: 0, bytes: 0, serverNowMs: null });
  call.handlers.onDone?.(`w-${callIndex}`);
}

function taskState(state: SessionStatus) {
  return { type: "task_state", state, queued: 0 } as Parameters<StreamHandlers["onServerEvent"]>[0];
}

const texts = (state: SessionStreamState | null) =>
  (state?.model.items ?? []).flatMap((item) => (item.kind === "assistant_text" ? [item.text] : []));

/** Lets queued animation frames run, as a page in front would. */
async function runFrames() {
  await run(() => {
    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
  });
}

let latest: SessionStreamState | null = null;
let renders = 0;
/** The version the last `version` effect saw (what a model watcher such as the held thinking switch reads). */
let effectVersion = -1;
/** What that effect had seen when a key press reached the page's own handler. */
let versionAtPress: number | null = null;

function Probe({ sessionId, status = "running" }: { sessionId: string; status?: SessionStatus }) {
  renders += 1;
  const stream = useSessionStream(sessionId, status, () => {}, "src-hidden", false, 1000);
  latest = stream;
  useEffect(() => {
    effectVersion = stream.version;
  }, [stream.version]);
  return h("button", {
    "data-testid": "press",
    onKeyDown: () => {
      versionAtPress = effectVersion;
    },
  });
}

let navigate: (() => void) | null = null;
/** What each commit drew: the catch-up (a new version) and/or the navigation. */
let commits: Array<{ caughtUp: boolean; navigated: boolean }> = [];
let drawing = { caughtUp: false, navigated: false };

/** Stands in for the router: a navigation rendered as a transition. */
function Navigation() {
  const [going, setGoing] = useState(false);
  navigate = () => startTransition(() => setGoing(true));
  if (going) drawing.navigated = true;
  return null;
}

/** Probe and the navigation side by side, each commit logged with what it drew. */
function Page({ sessionId, sinceVersion }: { sessionId: string; sinceVersion: () => number }) {
  return h(
    Profiler,
    {
      id: "page",
      onRender: () => {
        commits.push(drawing);
        drawing = { caughtUp: false, navigated: false };
      },
    },
    h(VersionWatch, { sessionId, sinceVersion }),
    h(Navigation),
  );
}

function VersionWatch({
  sessionId,
  sinceVersion,
}: {
  sessionId: string;
  sinceVersion: () => number;
}) {
  const stream = useSessionStream(sessionId, "running", () => {}, "src-hidden", false, 1000);
  latest = stream;
  if (stream.version > sinceVersion()) drawing.caughtUp = true;
  return null;
}

beforeEach(() => {
  // Frames are the test's to run; timers stay real (the page's flush timer is a real 120 ms).
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibility,
  });
  stubFetch(async ({ path }) =>
    path.endsWith("/goal") ? json({ goal: null }) : apiError(404, "not_found"),
  );
});

afterEach(async () => {
  await unmountAll();
  window.dispatchEvent(new Event("pagehide"));
  visibility = "visible";
  delete (document as { visibilityState?: unknown }).visibilityState;
  mocks.liveCalls.length = 0;
  mocks.historyCalls.length = 0;
  latest = null;
  renders = 0;
  effectVersion = -1;
  versionAtPress = null;
  navigate = null;
  commits = [];
  drawing = { caughtUp: false, navigated: false };
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Shows the page again and lets its first frame, and the catch-up behind it, run. */
async function returnToFront() {
  await run(() => setVisibility("visible"));
  await runFrames();
}

/** A session open on screen with its history loaded and a run going. */
async function openStreaming(sessionId: string) {
  await mount(h(Probe, { sessionId }));
  await run(() => finishHistory(0));
  await run(() => mocks.liveCalls[0]!.handlers.onServerEvent(taskState("running"), "e-1"));
  await runFrames();
}

describe("useSessionStream behind a hidden page", () => {
  it("stores every event while hidden and draws nothing, even when timers and frames run", async () => {
    await openStreaming("sess-hidden-store");
    const version = latest!.version;
    const before = renders;

    setVisibility("hidden");
    await run(() => {
      for (let i = 0; i < 30; i += 1) {
        mocks.liveCalls[0]!.handlers.onRecord(assistantText(`part ${i}`), `e-${i + 2}`);
      }
    });
    // A hidden page's timers still fire (throttled), and here its frames too.
    await run(() => new Promise((resolve) => setTimeout(resolve, 160)));
    await runFrames();

    expect(renders).toBe(before);
    expect(latest!.version).toBe(version);
    expect(texts(latest)).toHaveLength(30);
    expect(texts(latest).at(-1)).toBe("part 29");
  });

  it("does not draw from a flush that was armed just before the page hid", async () => {
    await openStreaming("sess-hidden-flush");
    // One change drawn on the next frame, a second inside the spacing window arms the flush timer.
    await run(() => mocks.liveCalls[0]!.handlers.onRecord(assistantText("first"), "e-2"));
    await runFrames();
    await run(() => mocks.liveCalls[0]!.handlers.onRecord(assistantText("second"), "e-3"));
    const version = latest!.version;
    const before = renders;

    setVisibility("hidden");
    await run(() => new Promise((resolve) => setTimeout(resolve, 160)));
    await runFrames();

    expect(renders).toBe(before);
    expect(latest!.version).toBe(version);
  });

  it("draws what arrived while hidden in one render after the first frame, and later events as before", async () => {
    await openStreaming("sess-hidden-return");
    setVisibility("hidden");
    await run(() => {
      for (let i = 0; i < 10; i += 1) {
        mocks.liveCalls[0]!.handlers.onRecord(assistantText(`away ${i}`), `e-${i + 2}`);
      }
    });
    const version = latest!.version;
    const before = renders;

    await run(() => setVisibility("visible"));
    // The first frame goes first: nothing is drawn by the return itself.
    expect(renders).toBe(before);

    await runFrames();
    expect(latest!.version).toBe(version + 1);
    expect(renders).toBe(before + 1);
    expect(texts(latest)).toContain("away 9");

    // Back in front: the next change draws on a frame, outside the spacing window.
    await run(() => new Promise((resolve) => setTimeout(resolve, 130)));
    await run(() => mocks.liveCalls[0]!.handlers.onRecord(assistantText("after"), "e-20"));
    await runFrames();
    expect(latest!.version).toBe(version + 2);
  });

  it("draws once on return when a frame was armed just before the page hid", async () => {
    await openStreaming("sess-hidden-armed-frame");
    // Outside the spacing window, a change arms the next frame; the page hides before it runs.
    await run(() => new Promise((resolve) => setTimeout(resolve, 130)));
    await run(() => mocks.liveCalls[0]!.handlers.onRecord(assistantText("armed"), "e-2"));
    setVisibility("hidden");
    await run(() => mocks.liveCalls[0]!.handlers.onRecord(assistantText("away"), "e-3"));
    const version = latest!.version;
    const before = renders;

    await returnToFront();
    await runFrames();

    expect(renders).toBe(before + 1);
    expect(latest!.version).toBe(version + 1);
  });

  it("does not draw again from a flush when the session streams on during the catch-up", async () => {
    await openStreaming("sess-hidden-streaming-on");
    setVisibility("hidden");
    await run(() => mocks.liveCalls[0]!.handlers.onRecord(assistantText("away"), "e-2"));
    const version = latest!.version;
    const before = renders;

    await run(() => setVisibility("visible"));
    await run(() => mocks.liveCalls[0]!.handlers.onRecord(assistantText("on return"), "e-3"));
    await runFrames();
    expect(renders).toBe(before + 1);
    expect(texts(latest)).toContain("on return");

    // Past the spacing window, with nothing new: no second render of the same model.
    await run(() => new Promise((resolve) => setTimeout(resolve, 160)));
    await runFrames();
    expect(renders).toBe(before + 1);
    expect(latest!.version).toBe(version + 1);
  });

  it("commits the catch-up on its own, not in the render of a navigation transition", async () => {
    let since = Number.POSITIVE_INFINITY;
    await mount(h(Page, { sessionId: "sess-hidden-priority", sinceVersion: () => since }));
    await run(() => finishHistory(0));
    await run(() => mocks.liveCalls[0]!.handlers.onServerEvent(taskState("running"), "e-1"));
    await runFrames();
    setVisibility("hidden");
    await run(() => mocks.liveCalls[0]!.handlers.onRecord(assistantText("away"), "e-2"));
    since = latest!.version;
    commits = [];

    // The page returns and, before anything has rendered, a click navigates.
    await run(async () => {
      setVisibility("visible");
      vi.advanceTimersToNextFrame();
      navigate!();
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    await runFrames();

    expect(latest!.version).toBe(since + 1);
    expect(commits.some((c) => c.caughtUp)).toBe(true);
    expect(commits.some((c) => c.navigated)).toBe(true);
    expect(commits.filter((c) => c.caughtUp && c.navigated)).toEqual([]);
  });

  it("draws the catch-up before handling a key pressed right after the return", async () => {
    const { container } = await mount(h(Probe, { sessionId: "sess-hidden-press" }));
    await run(() => finishHistory(0));
    await run(() => mocks.liveCalls[0]!.handlers.onServerEvent(taskState("running"), "e-1"));
    await runFrames();
    setVisibility("hidden");
    await run(() => mocks.liveCalls[0]!.handlers.onRecord(assistantText("away"), "e-2"));
    const version = latest!.version;

    await run(() => {
      setVisibility("visible");
      container
        .querySelector("[data-testid=press]")!
        .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });

    expect(versionAtPress).toBe(version + 1);
    // And it is not drawn a second time when its frame comes.
    const after = renders;
    await runFrames();
    expect(renders).toBe(after);
  });

  it("does not re-render on return when nothing arrived while hidden", async () => {
    await openStreaming("sess-hidden-quiet");
    const before = renders;

    setVisibility("hidden");
    await run(() => setVisibility("visible"));
    await runFrames();

    expect(renders).toBe(before);
  });

  it("keeps a parked running session's events while hidden and shows them on re-open without a reload", async () => {
    await openStreaming("sess-hidden-parked");
    // Switched away while running: the controller is parked with its live stream.
    await unmountAll();
    expect(mocks.liveCalls[0]!.closed).toBe(false);

    setVisibility("hidden");
    for (let i = 0; i < 5; i += 1) {
      mocks.liveCalls[0]!.handlers.onRecord(assistantText(`parked ${i}`), `parked-ev-${i}`);
    }
    await run(() => setVisibility("visible"));

    await mount(h(Probe, { sessionId: "sess-hidden-parked" }));
    await runFrames();
    // The parked controller and its open stream are adopted: no history reload, no reconnect.
    expect(mocks.historyCalls).toHaveLength(1);
    expect(mocks.liveCalls).toHaveLength(1);
    expect(texts(latest)).toEqual([0, 1, 2, 3, 4].map((i) => `parked ${i}`));

    // Still live after the re-open.
    await run(() =>
      mocks.liveCalls[0]!.handlers.onRecord(assistantText("live again"), "parked-ev-5"),
    );
    await runFrames();
    expect(texts(latest).at(-1)).toBe("live again");
  });

  it("draws nothing more on return when the conversation changed while hidden", async () => {
    const { rerender } = await mount(h(Probe, { sessionId: "sess-hidden-from" }));
    await run(() => finishHistory(0));
    await run(() => mocks.liveCalls[0]!.handlers.onServerEvent(taskState("running"), "e-1"));
    await runFrames();
    setVisibility("hidden");
    await run(() => mocks.liveCalls[0]!.handlers.onRecord(assistantText("away"), "e-2"));
    await rerender(h(Probe, { sessionId: "sess-hidden-to" }));
    const before = renders;

    await returnToFront();
    expect(renders).toBe(before);
  });

  it("draws what arrived when a switch away came before the catch-up", async () => {
    const shown = (mode: "visible" | "hidden") =>
      h(Activity, { mode, children: h(Probe, { sessionId: "sess-hidden-switch" }) });
    const { rerender } = await mount(shown("visible"));
    await run(() => finishHistory(0));
    await run(() => mocks.liveCalls[0]!.handlers.onServerEvent(taskState("running"), "e-1"));
    await runFrames();
    setVisibility("hidden");
    await run(() => {
      mocks.liveCalls[0]!.handlers.onRecord(assistantText("away"), "e-2");
      mocks.liveCalls[0]!.handlers.onServerEvent(taskState("idle"), "e-3");
    });
    const version = latest!.version;

    await run(() => setVisibility("visible"));
    await rerender(shown("hidden"));
    await runFrames();
    await rerender(shown("visible"));
    await runFrames();
    expect(latest!.version).toBeGreaterThan(version);
    expect(texts(latest)).toContain("away");
  });
});
