// @vitest-environment jsdom
/**
 * What follows the docks' arrangement in a page kept off screen (library/session …/dock/
 * use-dock-version.ts): a switch of conversation changes the arrangement for every page, and only
 * the page on screen draws it. The page coming back reads it when it is told it has come.
 */
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import {
  dockVersion,
  setDockScope,
  useDockVersion,
} from "@prismshadow/penguin-library-session/web/dock";
import { PageArrival, PagePresence } from "../src/lib/page-focus";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("is drawn by the page on screen, and by the one coming back once it is told", async () => {
  const seen: Record<string, number[]> = { shown: [], away: [], loose: [] };
  const Reader = ({ name }: { name: string }) => {
    useDockVersion();
    seen[name]!.push(dockVersion());
    return null;
  };
  const presence = { shown: { current: true }, away: { current: false } };
  const page = (name: "shown" | "away", arrival: number) =>
    h(
      PagePresence.Provider,
      { key: name, value: presence[name] },
      h(PageArrival.Provider, { value: arrival }, h(Reader, { name })),
    );
  const root = createRoot(document.createElement("div"));
  // One element for the page outside any slot: only the store can draw it again.
  const loose = h(Reader, { key: "loose", name: "loose" });
  await act(async () => root.render([page("shown", 1), page("away", 1), loose]));
  const before = dockVersion();
  await act(async () => setDockScope("session-b"));
  const after = dockVersion();
  expect(after).toBeGreaterThan(before);
  expect(seen).toEqual({ shown: [before, after], away: [before], loose: [before, after] });

  presence.away.current = true;
  await act(async () => root.render([page("shown", 1), page("away", 2), loose]));
  expect(seen.away).toEqual([before, after]);
  await act(async () => setDockScope("session-c"));
  expect(seen.away!.at(-1)).toBe(dockVersion());
  await act(async () => root.unmount());
});
