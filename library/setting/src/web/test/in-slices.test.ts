// @vitest-environment jsdom
/**
 * A category drawn in slices (in-slices.tsx): its first cards come with the page, the others after
 * it in their order, and a card that is there stays the same one as the next arrive.
 */
import { act, createElement as h, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InSlices } from "@prismshadow/penguin-library-setting/web/in-slices";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let mounted = 0;
let frames: FrameRequestCallback[] = [];
beforeEach(() => {
  mounted = 0;
  frames = [];
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => frames.push(draw));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => delete frames[id - 1]);
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Card({ name }: { name: string }) {
  const [id] = useState(() => ++mounted);
  return h("section", { "data-id": id }, name);
}
const cards = (...names: string[]) =>
  h(InSlices, { first: 1, children: names.map((name) => h(Card, { key: name, name })) });
/** One frame of the page: what asked for it, and nothing that asks for the next one. */
const frame = () => act(() => frames.splice(0).forEach((draw) => draw(0)));
const drawn = () => [...host.children].map((e) => e.textContent);

it("draws the first card with the page and the others after it, in order", () => {
  act(() => root.render(cards("theme", "fonts", "packs")));
  expect(drawn()).toEqual(["theme"]);
  const first = host.firstElementChild;
  frame();
  expect(drawn()).toEqual(["theme", "fonts"]);
  frame();
  expect(drawn()).toEqual(["theme", "fonts", "packs"]);
  expect(host.firstElementChild).toBe(first);
  expect(mounted).toBe(3);
});

it("goes on where the window draws no frames", () => {
  act(() => root.render(cards("theme", "fonts")));
  act(() => vi.advanceTimersByTime(100));
  expect(drawn()).toEqual(["theme", "fonts"]);
});

it("draws a card added to a page that is whole", () => {
  act(() => root.render(cards("theme")));
  act(() => root.render(cards("theme", "fonts")));
  frame();
  expect(drawn()).toEqual(["theme", "fonts"]);
  expect(mounted).toBe(2);
});
