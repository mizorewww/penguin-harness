// @vitest-environment jsdom
/**
 * What the whole shell or the whole session list follows speaks only when it has something new to
 * say. A change of conversation writes to each of these several times, mostly the value it already
 * had, and each write used to render everything that listens:
 * - the read marks (lib/session-seen.ts) when a conversation already read is read again;
 * - the page's Agent (lib/page-agent.ts) when a page takes over from another under the same one;
 * - the dock's panel kinds (lib/dock-panel-registry.ts) when a feed speaks and no offer moved;
 * - an answer read again (lib/same-answer.ts).
 */
import { act, createElement as h, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dockPanels,
  registerDockPanel,
  subscribeDockPanels,
  type DockPanelDefinition,
} from "../src/lib/dock-panel-registry";
import { publishPageAgent, usePageAgent, type PublishedAgent } from "../src/lib/page-agent";
import { sameAnswer } from "../src/lib/same-answer";
import {
  isSessionUnread,
  noteSessionSeen,
  parseSessionSeen,
  resetSessionSeenCache,
  sessionSeenKey,
  useSessionSeen,
} from "../src/lib/session-seen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
beforeEach(() => {
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
});

describe("the read marks", () => {
  const stored = () => parseSessionSeen(localStorage.getItem(sessionSeenKey("p")));
  it("are drawn again for a conversation newly read, not for one read once more", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T10:00:00Z") });
    localStorage.clear();
    resetSessionSeenCache();
    noteSessionSeen("p", "other", "2026-12-22T09:00:00Z");
    let renders = 0;
    let unread = false;
    const List = ({ activeAt }: { activeAt: string }) => {
      renders++;
      unread = isSessionUnread(useSessionSeen("p"), "s", activeAt);
      return null;
    };
    await act(async () => root.render(h(List, { activeAt: "2026-12-22T10:01:00Z" })));
    expect(unread).toBe(true);
    vi.setSystemTime(new Date("2026-12-22T10:02:00Z"));
    await act(async () => noteSessionSeen("p", "s", "2026-12-22T10:01:00Z"));
    expect([renders, unread]).toEqual([2, false]);
    vi.setSystemTime(new Date("2026-12-22T10:05:00Z"));
    await act(async () => noteSessionSeen("p", "s", "2026-12-22T10:01:00Z"));
    expect(renders).toBe(2);
    // The later look counts all the same, here and after a reload.
    expect(stored().seen.get("s")).toBe(Date.parse("2026-12-22T10:05:00Z"));
    await act(async () => root.render(h(List, { activeAt: "2026-12-22T10:04:00Z" })));
    expect(unread).toBe(false);
    await act(async () => noteSessionSeen("p", "s", "2026-12-22T10:06:00Z"));
    expect(renders).toBe(4);
  });
});

describe("the page's Agent", () => {
  const Page = ({ agentId }: { agentId: string }) => {
    useEffect(() => publishPageAgent({ projectId: "p", agentId, machineId: null }), [agentId]);
    return null;
  };
  it("is news when it is another, or when no page has one", async () => {
    let read: PublishedAgent | null = null;
    const Sidebar = () => {
      read = usePageAgent();
      return null;
    };
    const show = (page: string | null, agentId = "a") =>
      act(async () =>
        root.render([h(Sidebar, { key: "s" }), page && h(Page, { key: page, agentId })]),
      );
    await show("one");
    expect(read).toMatchObject({ agent: { agentId: "a" }, live: true });
    const shown = read;
    await show("two");
    expect(read).toBe(shown);
    await show("three", "b");
    expect(read).toMatchObject({ agent: { agentId: "b" }, live: true });
    await show(null);
    expect(read).toMatchObject({ agent: { agentId: "b" }, live: false });
  });
});

describe("the dock's panel kinds", () => {
  it("are news when an offer moves, not each time a feed speaks", () => {
    let offered = true;
    let speak = () => {};
    const definition = {
      id: "test-panel",
      order: 1,
      label: () => "Test",
      icon: () => null,
      Body: () => null,
      offered: () => offered,
      subscribeOffered: (listener: () => void) => {
        speak = listener;
        return () => {};
      },
    } as unknown as DockPanelDefinition;
    const remove = registerDockPanel(definition);
    const heard = vi.fn();
    const stop = subscribeDockPanels(heard);
    speak();
    expect(heard).not.toHaveBeenCalled();
    offered = false;
    speak();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(dockPanels().map((panel) => panel.id)).not.toContain("test-panel");
    speak();
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    remove();
  });
});

describe("an answer read again", () => {
  it("is the one held when it says the same", () => {
    const held = [{ id: "a", n: 1 }];
    expect(sameAnswer(held, [{ id: "a", n: 1 }])).toBe(held);
    const next = [{ id: "a", n: 2 }];
    expect(sameAnswer(held, next)).toBe(next);
  });
});
