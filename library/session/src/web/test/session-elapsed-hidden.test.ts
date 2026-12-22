// @vitest-environment jsdom
/**
 * The running Task's elapsed reading behind a hidden page.
 *
 * - Given a Task running on screen, the reading ticks once a second.
 * - Given the page is hidden, when seconds pass, then the reading does not re-render.
 * - Given the page is shown again, then the reading shows the current time at once, without
 *   waiting for the next tick, and ticks again after.
 */
import { Profiler, createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTaskStatsTracker } from "@prismshadow/penguin-web/internal";
import { mount, run, unmountAll } from "@prismshadow/penguin-web/test-helpers/dom";
import { SessionElapsed } from "@prismshadow/penguin-library-session/web/chat/session-stats";

let visibility: DocumentVisibilityState = "visible";
let commits = 0;

function setVisibility(next: DocumentVisibilityState) {
  visibility = next;
  document.dispatchEvent(new Event("visibilitychange"));
}

const T0 = new Date("2026-12-20T10:00:00Z").getTime();

async function mountRunning() {
  const source = { stats: createTaskStatsTracker(), taskOpen: true, taskStartLocalMs: T0 };
  return mount(
    h(Profiler, { id: "elapsed", onRender: () => (commits += 1) }, h(SessionElapsed, source)),
  );
}

/** Lets `seconds` pass one at a time, each second's tick committed before the next. */
async function pass(seconds: number) {
  if (seconds === 0) await run(() => undefined);
  for (let i = 0; i < seconds; i += 1) await run(() => vi.advanceTimersByTime(1000));
}

beforeEach(() => {
  // The clock and the ticker are the test's; React's own scheduling stays on real timers.
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  vi.setSystemTime(T0);
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibility,
  });
});

afterEach(async () => {
  await unmountAll();
  visibility = "visible";
  delete (document as { visibilityState?: unknown }).visibilityState;
  commits = 0;
  vi.useRealTimers();
});

describe("the running Task's elapsed reading", () => {
  it("ticks once a second while the page is shown", async () => {
    const { container } = await mountRunning();
    const before = commits;
    const first = container.textContent;

    await pass(3);

    expect(commits).toBe(before + 3);
    expect(container.textContent).not.toBe(first);
  });

  it("does not re-render while the page is hidden", async () => {
    await mountRunning();
    setVisibility("hidden");
    await pass(0);
    const before = commits;

    await pass(30);

    expect(commits).toBe(before);
  });

  it("shows the current time at once on return, then ticks again", async () => {
    const { container } = await mountRunning();
    setVisibility("hidden");
    await pass(0);
    const hidden = container.textContent;
    vi.advanceTimersByTime(90_000);
    const before = commits;

    await run(() => setVisibility("visible"));

    expect(commits).toBe(before + 1);
    expect(container.textContent).not.toBe(hidden);
    const returned = container.textContent;
    await pass(1);
    expect(commits).toBe(before + 2);
    expect(container.textContent).not.toBe(returned);
  });
});
