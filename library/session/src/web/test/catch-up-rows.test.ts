// @vitest-environment jsdom
/**
 * The transcript on the return to a window that was hidden while a run went on (catch-up-rows.ts,
 * through MessageStream): the rows it missed mount a few at a time. The frame clock is the test's.
 *
 * - Given a run that called 40 tools while the page was hidden, when the page is back, then the
 *   newest CATCH_UP_ROWS rows mount first, each frame mounts at most as many more, going back
 *   from there, and every row is there in the end, in order, once.
 * - Given a run that says a line before each call, so that every call is a group of its own, then
 *   lines and groups come in the same way, a group's head with its first row.
 * - Given the rows are still coming in, then the group's head counts every step at once, and a
 *   step that waits for the reader's approval is there from the first render.
 * - Given the run streams on or the page hides again before every row is in, then every row is
 *   there in the end.
 * - Given the rows were drawn while the page was still hidden (the run's state changed), then the
 *   return mounts the rest although nothing else renders.
 * - Given a page in front, then a row mounts with the render that brings it.
 * - Given every missed row is in, then none counts as missed any more: a reply that scrolls out of
 *   the window and back mounts whole.
 */
import { act, createElement as h } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LocaleProvider,
  ThemeProvider,
  approvalKey,
  type ChatItem,
} from "@prismshadow/penguin-web/internal";
import {
  CATCH_UP_ROWS,
  useCatchUpRows,
} from "@prismshadow/penguin-library-session/web/chat/catch-up-rows";
import {
  MessageStream,
  type StreamRenderContext,
} from "@prismshadow/penguin-library-session/web/chat/message-stream";
import { mount, unmountAll } from "@prismshadow/penguin-web/test-helpers/dom";
import { memoryStorage, stubLocalStorage } from "@prismshadow/penguin-web/test-helpers/storage";

const running: StreamRenderContext = {
  origin: [],
  pendingApprovals: new Map(),
  onApprove: async () => {},
  taskRunning: true,
};

let visibility: DocumentVisibilityState = "visible";
async function show(next: DocumentVisibilityState) {
  await act(async () => {
    visibility = next;
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

let frames = new Map<number, FrameRequestCallback>();
async function frame() {
  await act(async () => {
    const due = [...frames.values()];
    frames.clear();
    for (const run of due) run(performance.now());
  });
}

const tool = (id: number): ChatItem => ({
  kind: "tool_call",
  id,
  toolCallId: `call-${id}`,
  name: "exec_command",
  argumentsText: JSON.stringify({ cmd: `echo row-${id}.` }),
  callStreaming: false,
  callComplete: true,
  output: "ok",
  outputStreaming: false,
  outputComplete: true,
});

const prompt: ChatItem = { kind: "user_text", id: 1, text: "Run them all" };
/** The prompt and the tool calls up to `last`, ids 2 and on. */
const upTo = (last: number): ChatItem[] => [
  prompt,
  ...Array.from({ length: last - 1 }, (_, i) => tool(i + 2)),
];

/** The tool rows on the page, by the number in their command. */
const rows = () =>
  [...document.querySelectorAll('[data-slot="rows"] > [data-depth]')].map((row) =>
    Number(/row-(\d+)\./.exec(row.textContent ?? "")?.[1]),
  );
/** Row ids from one to another, both included. */
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

let version = 0;
const page = (items: ChatItem[], ctx: StreamRenderContext = running) =>
  h(
    MemoryRouter,
    null,
    h(
      LocaleProvider,
      null,
      h(ThemeProvider, null, h(MessageStream, { items, version: (version += 1), ctx })),
    ),
  );

beforeEach(() => {
  stubLocalStorage(memoryStorage());
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  let nextId = 1;
  frames = new Map();
  vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => {
    frames.set(nextId, run);
    return nextId++;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibility,
  });
});

afterEach(async () => {
  await unmountAll();
  visibility = "visible";
  delete (document as { visibilityState?: unknown }).visibilityState;
  vi.unstubAllGlobals();
});

describe("the rows missed behind a hidden window", () => {
  it("mounts the newest first and a few more each frame, until all are there", async () => {
    const { rerender } = await mount(page(upTo(5)));
    expect(rows()).toEqual(range(2, 5));

    await show("hidden");
    await show("visible");
    await rerender(page(upTo(45)));
    expect(rows()).toEqual([...range(2, 5), ...range(45 - CATCH_UP_ROWS + 1, 45)]);
    // The head already counts the whole run.
    expect(document.querySelector("[data-step-count]")!.textContent).toContain("44");

    let mounted = rows().length;
    for (let i = 0; i < Math.ceil(40 / CATCH_UP_ROWS); i += 1) {
      await frame();
      const now = rows();
      expect(now.length - mounted).toBeLessThanOrEqual(CATCH_UP_ROWS);
      mounted = now.length;
    }
    expect(rows()).toEqual(range(2, 45));
  });

  it("mounts a run of short replies and calls a few at a time too", async () => {
    const reply = (id: number): ChatItem => ({
      kind: "assistant_text",
      id,
      text: `line-${id}.`,
      streaming: false,
    });
    const steps = (last: number): ChatItem[] => [
      prompt,
      ...Array.from({ length: last - 1 }, (_, i) => (i % 2 === 0 ? reply(i + 2) : tool(i + 2))),
    ];
    const lines = () => document.querySelectorAll("[data-reveal][data-state]").length;
    const groups = () => document.querySelectorAll('[data-slot="activity-card"]').length;
    const { rerender } = await mount(page(steps(5)));
    await show("hidden");
    await show("visible");
    await rerender(page(steps(45)));
    expect([lines(), groups()]).toEqual([2 + CATCH_UP_ROWS / 2, 2 + CATCH_UP_ROWS / 2]);
    for (let i = 0; i < 6; i += 1) await frame();
    expect([lines(), groups()]).toEqual([22, 22]);
  });

  it("shows a step that waits for approval at once", async () => {
    const { rerender } = await mount(page(upTo(5)));
    await show("hidden");
    await show("visible");
    const waiting = {
      ...running,
      pendingApprovals: new Map([
        [approvalKey([], "call-20"), { toolCall: { payload: { name: "exec_command" } } }],
      ]),
    } as unknown as StreamRenderContext;
    await rerender(page(upTo(45), waiting));
    expect(rows()).toContain(20);
    expect(rows()).not.toContain(19);
  });

  it("gets every row in when the run goes on, and when the page hides again halfway", async () => {
    const { rerender } = await mount(page(upTo(5)));
    await show("hidden");
    await show("visible");
    await rerender(page(upTo(45)));
    await frame();
    await rerender(page(upTo(47)));
    expect(rows()).toContain(47);

    await show("hidden");
    await show("visible");
    await rerender(page(upTo(80)));
    for (let i = 0; i < 6; i += 1) await frame();
    expect(rows()).toEqual(range(2, 80));
  });

  it("gets every row in on the return when they were drawn while still hidden", async () => {
    const { rerender } = await mount(page(upTo(5)));
    await show("hidden");
    await rerender(page(upTo(45), { ...running }));
    await frame();
    await show("visible");
    for (let i = 0; i < 6; i += 1) await frame();
    expect(rows()).toEqual(range(2, 45));
  });

  it("mounts rows as they come while the page is in front", async () => {
    const { rerender } = await mount(page(upTo(5)));
    await rerender(page(upTo(30)));
    expect(rows()).toEqual(range(2, 30));
  });

  it("counts a row as missed only until every row is in", async () => {
    let missed: number[] = [];
    function Watch({ last }: { last: number }) {
      const rows = range(1, last).map((id) => ({ id }));
      const catchUp = useCatchUpRows(rows);
      missed = rows.map((row) => row.id).filter((id) => catchUp.missed(id));
      return null;
    }
    const { rerender } = await mount(h(Watch, { last: 5 }));
    expect(missed).toEqual([]);
    await show("hidden");
    await show("visible");
    await rerender(h(Watch, { last: 30 }));
    expect(missed).toEqual(range(6, 30));
    for (let i = 0; i < 3; i += 1) await frame();
    await rerender(h(Watch, { last: 30 }));
    expect(missed).toEqual([]);
  });
});
