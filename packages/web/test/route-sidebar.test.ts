// @vitest-environment jsdom
/**
 * The app's sidebar column while a route brings its own (lib/route-sidebar.tsx):
 * - Under the route the route's column shows, and the app's stays mounted behind it: out of sight,
 *   out of the accessibility tree, without the keyboard, its effects undone, its boxes kept.
 * - Leaving the route shows the same elements in the commit that leaves, already told where the app
 *   is, with what was typed in them.
 * - Opened under the route, the app's column is not built before it is shown.
 */
import { act, createElement as h, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  registerRouteSidebar,
  withRouteSidebar,
  type SidebarColumnProps,
} from "../src/lib/route-sidebar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let navigate: NavigateFunction;
let listening = 0;
let unregister = () => {};

function Own() {
  const { pathname } = useLocation();
  useEffect(() => {
    listening += 1;
    return () => void (listening -= 1);
  }, []);
  return h("nav", { "aria-label": "Sessions", "data-at": pathname }, h("input"));
}
const Column = withRouteSidebar(Own, "Column");
function Shell() {
  navigate = useNavigate();
  return h(Column, {} as SidebarColumnProps);
}

const open = (path: string) =>
  act(async () => root.render(h(MemoryRouter, { initialEntries: [path] }, h(Shell, null))));
const go = (to: string) => act(async () => void navigate(to));
const own = () => host.querySelector<HTMLElement>("nav[aria-label=Sessions]");
const away = () => own()?.closest("[data-column-away]") ?? null;
const categories = () => host.querySelector("nav[aria-label=Categories]");

beforeEach(() => {
  listening = 0;
  vi.stubGlobal("CSS", { supports: () => true });
  unregister = registerRouteSidebar({
    match: (pathname) => pathname.startsWith("/settings"),
    Column: () => h("nav", { "aria-label": "Categories" }),
    Rail: () => null,
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  unregister();
  host.remove();
  vi.unstubAllGlobals();
});

it("stays behind the route's own column, at rest", async () => {
  await open("/chat/a");
  expect(listening).toBe(1);
  own()!.querySelector("input")!.focus();
  await go("/settings/general");
  expect(categories()).not.toBeNull();
  expect(away()?.getAttribute("aria-hidden")).toBe("true");
  expect(away()?.className).toContain("[content-visibility:hidden]");
  // Inherited by every element in it, it would have the whole list styled again on the way back.
  expect(away()?.hasAttribute("inert")).toBe(false);
  expect(document.activeElement).toBe(document.body);
  expect(listening).toBe(0);
  expect(own()!.style.display).toBe("");
  await go("/settings/appearance");
  expect(own()!.style.display).toBe("");
});

it("is back as it was in the commit that leaves", async () => {
  await open("/chat/a");
  const mounted = own()!;
  mounted.querySelector("input")!.value = "typed";
  await go("/settings/general");
  await go("/chat/b");
  expect(categories()).toBeNull();
  expect(own()).toBe(mounted);
  expect(away()).toBeNull();
  expect(mounted.querySelector("input")!.value).toBe("typed");
  expect(mounted.dataset.at).toBe("/chat/b");
  expect(mounted.style.display).toBe("");
  expect(listening).toBe(1);
});

it("is never the last child, with or without the route's column", async () => {
  // Becoming one, or no longer being one, has the browser style every row in it again.
  await open("/chat/a");
  const last = () => host.firstElementChild!.lastElementChild!;
  expect(last().contains(own())).toBe(false);
  await go("/settings/general");
  expect(last().contains(own())).toBe(false);
});

it("is not built before it is shown", async () => {
  await open("/settings/general");
  expect(categories()).not.toBeNull();
  expect(own()).toBeNull();
  await go("/chat/a");
  expect(own()!.dataset.at).toBe("/chat/a");
});
