// @vitest-environment jsdom
/**
 * A session's stream while the page is hidden (another app in front, the window hidden or
 * minimized): events are stored, nothing is drawn, and the return draws them in one render.
 *
 * - Given a session streaming on screen, when the page is hidden and events arrive, then every
 *   event is in the model and the session draws nothing — not even when timers and frames run.
 * - Given a flush armed just before the page hid, when its timer fires while hidden, then it
 *   draws nothing.
 * - Given events arrived while hidden, when the page is shown again, then they are drawn in one
 *   render, and later events draw as before.
 * - Given nothing arrived while hidden, when the page is shown again, then nothing re-renders.
 * - Given a running session parked behind a hidden page, when events arrive, then the parked
 *   controller keeps them, and re-opening it after the return draws them without a reload or a
 *   reconnect.
 */
import { createElement as h } from "react";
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

function Probe({ sessionId, status = "running" }: { sessionId: string; status?: SessionStatus }) {
  renders += 1;
  latest = useSessionStream(sessionId, status, () => {}, "src-hidden", false, 1000);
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
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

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

  it("draws what arrived while hidden in one render on return, and later events as before", async () => {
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

    expect(latest!.version).toBe(version + 1);
    expect(renders).toBe(before + 1);
    expect(texts(latest)).toContain("away 9");

    // Back in front: the next change draws on a frame, outside the spacing window.
    await run(() => new Promise((resolve) => setTimeout(resolve, 130)));
    await run(() => mocks.liveCalls[0]!.handlers.onRecord(assistantText("after"), "e-20"));
    await runFrames();
    expect(latest!.version).toBe(version + 2);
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
});
