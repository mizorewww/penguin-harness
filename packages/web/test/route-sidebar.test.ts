// @vitest-environment jsdom
/**
 * The app's sidebar column while a route brings its own (lib/route-sidebar.tsx, lib/kept-view.tsx):
 * - Under the route the route's column shows, and the app's stays mounted behind it, out of sight,
 *   out of the accessibility tree and without the keyboard.
 * - What happens under the route draws nothing in it, though it reads the address.
 * - Leaving the route shows the same elements in the commit that leaves, and tells them where the
 *   app is after it.
 */
import { act, createElement as h } from "react";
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
let renders = 0;
let unregister = () => {};

function Rows({ at }: { at: string }) {
  renders++;
  return h("nav", { "aria-label": "Sessions", "data-at": at }, h("button", null, "Row"));
}
// React asks a reader of a context whose outer value changed; what it draws is what costs.
const Own = () => h(Rows, { at: useLocation().pathname });
const Column = withRouteSidebar(Own, "Column");
function Shell() {
  navigate = useNavigate();
  return h(Column, {} as SidebarColumnProps);
}

const go = (to: string) => act(async () => void navigate(to));
const settled = () => act(async () => new Promise<void>((done) => setTimeout(done, 260)));
const own = () => host.querySelector<HTMLElement>("nav[aria-label=Sessions]")!;
const away = () => own().closest("[data-page-away]");

beforeEach(async () => {
  renders = 0;
  vi.stubGlobal("CSS", { supports: () => true });
  unregister = registerRouteSidebar({
    match: (pathname) => pathname.startsWith("/settings"),
    Column: () => h("nav", { "aria-label": "Categories" }),
    Rail: () => null,
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(h(MemoryRouter, { initialEntries: ["/chat/a"] }, h(Shell, null))),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  unregister();
  host.remove();
  vi.unstubAllGlobals();
});

it("stays behind the route's own column, at rest", async () => {
  own().querySelector("button")!.focus();
  await go("/settings/general");
  expect(host.querySelector("nav[aria-label=Categories]")).not.toBeNull();
  expect(away()?.getAttribute("aria-hidden")).toBe("true");
  expect(away()?.className).toContain("[content-visibility:hidden]");
  expect(document.activeElement).toBe(document.body);
  await settled();
  expect(own().style.display).toBe("");

  const before = renders;
  await go("/settings/appearance");
  await go("/settings/models");
  await settled();
  expect(renders).toBe(before);
  expect(own().dataset.at).toBe("/chat/a");
});

it("is never the last child, with or without the route's column", async () => {
  // Becoming one, or no longer being one, has the browser style every row in it again.
  const last = () => own().closest("div")!.parentElement!.lastElementChild!;
  expect(last().contains(own())).toBe(false);
  await go("/settings/general");
  expect(last().contains(own())).toBe(false);
});

it("is back as it was in the commit that leaves, and is told where the app is after it", async () => {
  const mounted = own();
  await go("/settings/general");
  await settled();
  await go("/chat/b");
  expect(host.querySelector("nav[aria-label=Categories]")).toBeNull();
  expect(own()).toBe(mounted);
  expect(away()).toBeNull();
  await settled();
  expect(own()).toBe(mounted);
  expect(own().dataset.at).toBe("/chat/b");
});
