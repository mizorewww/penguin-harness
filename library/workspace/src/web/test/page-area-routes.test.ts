// @vitest-environment jsdom
/**
 * A page outside the workspace layout (Agents, an Agent, Settings) in `PageArea`: it is there while
 * it is on screen, and opened again it is built again. Such a page reads what it shows as it
 * mounts, clearing what it had; brought back as it was left, it would show the old contents, then
 * nothing, then the new ones.
 */
import { createElement as h, useEffect, useState } from "react";
import { MemoryRouter, useNavigate, type NavigateFunction } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { PageWorkspaceContext, type OpenPage } from "@prismshadow/penguin-web/internal";
import { mount, run, unmountAll, waitFor } from "@prismshadow/penguin-web/test-helpers/dom";
import { PageArea } from "@prismshadow/penguin-library-workspace/web/page-workspace/page-area";

afterEach(async () => {
  await unmountAll();
  vi.unstubAllGlobals();
});

it("shows nothing of what a page had when it is opened again", async () => {
  let visits = 0;
  const answers: (() => void)[] = [];
  // As an Agent's page and the slow Settings categories do.
  function Agent() {
    const [data, setData] = useState<string | null>(null);
    useEffect(() => {
      const visit = ++visits;
      setData(null);
      answers.push(() => setData(`config ${visit}`));
    }, []);
    return h("section", null, data ?? "loading");
  }
  let navigate!: NavigateFunction;
  const chat: OpenPage = { id: "chat:a", kind: "session", title: "A", path: "/chat/a" };
  function App() {
    navigate = useNavigate();
    return h(PageArea, {
      layers: null,
      renderRoute: (to) => {
        const path = typeof to === "string" ? to : to.pathname;
        return path.startsWith("/agents") ? h(Agent) : "Conversation";
      },
    });
  }
  const workspace = (current: OpenPage | null) =>
    ({
      accountScope: "acct",
      scope: "proj",
      current,
      exitFullScreen: null,
      layout: {
        pages: [chat],
        visible: current ? [current.id] : [],
        recent: [chat.id],
        minimized: [],
        focus: current?.id ?? null,
      },
      focus() {},
    }) as never;
  let show!: (current: OpenPage | null) => void;
  function Shell() {
    const [current, setCurrent] = useState<OpenPage | null>(null);
    show = setCurrent;
    return h(PageWorkspaceContext.Provider, { value: workspace(current) }, h(App));
  }
  const { container } = await mount(h(MemoryRouter, { initialEntries: ["/agents/a1"] }, h(Shell)));
  const seen: string[] = [];
  const watch = new MutationObserver(() => seen.push(container.textContent ?? ""));
  await run(() => answers.at(-1)!());
  expect(container.textContent).toContain("config 1");

  await run(() => {
    show(chat);
    void navigate("/chat/a");
  });
  expect(container.textContent).not.toContain("config 1");
  watch.observe(container, { childList: true, subtree: true, characterData: true });
  await run(() => {
    show(null);
    void navigate("/agents/a1");
  });
  await waitFor(() => visits === 2);
  await run(() => answers.at(-1)!());
  await waitFor(() => (container.textContent ?? "").includes("config 2"));
  watch.disconnect();
  expect(seen.filter((text) => text.includes("config 1"))).toEqual([]);
});
