// @vitest-environment jsdom
/**
 * The icon on a dock tab (dock-tab-icon.tsx).
 *
 * - A tool's tab, and the tab of a docked page of that tool, wear the tool's drawing.
 * - The docked App Center, and its directory of one Agent's workbenches, wear the App Center's.
 * - A docked app's tab wears the icon its App Center tile has, read from its running window.
 * - A tab nothing is known of yet wears the default app icon, never a puzzle piece.
 */
import { createElement as h } from "react";
import { SquareTerminalIcon } from "lucide-react";
import { afterEach, expect, it, vi } from "vitest";
import { closeAllApps, launchApp } from "@prismshadow/penguin-web/internal";
import { mount, unmountAll } from "@prismshadow/penguin-web/test-helpers/dom";
import { DockTabIcon } from "../dock/dock-tab-icon";

// The installed system apps, which need a signed-in user: none here.
vi.mock("@prismshadow/penguin-web/internal", async (original) => ({
  ...(await original<typeof import("@prismshadow/penguin-web/internal")>()),
  useSystemApps: () => [],
}));

afterEach(async () => {
  await unmountAll();
  closeAllApps();
});

async function tab(props: Parameters<typeof DockTabIcon>[0]) {
  const { container } = await mount(h(DockTabIcon, props));
  return container.querySelector<HTMLElement>(".pk-app-icon")!;
}
const src = (icon: Element) => icon.querySelector("img")?.getAttribute("src");

it("is the tool's drawing for a tool, docked as a page or not", async () => {
  const props = { tool: "terminal", glyph: SquareTerminalIcon };
  expect(src(await tab({ ...props, appKey: null }))).toMatch(/terminal\.\w+\.flat\.svg/);
  expect(src(await tab({ ...props, appKey: "session-tool/terminal/p/s" }))).toMatch(
    /terminal\.\w+\.flat\.svg/,
  );
});

it("is the App Center's drawing for the App Center and for an Agent's directory in it", async () => {
  for (const page of ["catalog", "workbenches"] as const) {
    const icon = await tab({ tool: ":catalog", glyph: undefined, appKey: null, page });
    expect(src(icon)).toMatch(/\/app-center\.\w+\.flat\.svg/);
  }
});

it("is the app's own icon for a docked app that runs", async () => {
  launchApp({
    key: "agent/slides",
    projectId: "p",
    shortcut: {
      agentId: "agent",
      agentName: "Agent",
      workbenchId: "slides",
      title: "Slides",
      plugin: "use-bento-slides",
    } as never,
  });
  const icon = await tab({ tool: ":app:agent/slides", glyph: undefined, appKey: "agent/slides" });
  expect(src(icon)).toMatch(/use-bento-slides--slides\.\w+\.flat\.svg/);
});

it("is the default app icon for what nothing is known of", async () => {
  for (const appKey of [null, "agent/gone"]) {
    const icon = await tab({ tool: "acme.kanban", glyph: undefined, appKey });
    expect(src(icon)).toMatch(/default\.white\.flat\.svg/);
    expect(icon.querySelector("svg")).toBeNull();
  }
});
