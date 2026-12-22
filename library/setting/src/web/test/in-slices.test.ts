// @vitest-environment jsdom
/**
 * A category drawn in slices (in-slices.tsx): its first cards come with the page, the others after
 * it in their order, and a card that is there stays the same one as the next arrive.
 */
import { act, createElement as h, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { InSlices } from "@prismshadow/penguin-library-setting/web/in-slices";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let mounted = 0;
beforeEach(() => {
  mounted = 0;
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(async () => act(async () => root.unmount()));

function Card({ name }: { name: string }) {
  const [id] = useState(() => ++mounted);
  return h("section", { "data-id": id }, name);
}
const cards = (...names: string[]) =>
  h(InSlices, { first: 1, children: names.map((name) => h(Card, { key: name, name })) });
/** `act` draws what it was given when it ends: one of these is one slice. */
const slice = () => act(async () => new Promise<void>((done) => setTimeout(done, 60)));
const drawn = () => [...host.children].map((e) => e.textContent);

it("draws the first card with the page and the others after it, in order", async () => {
  act(() => root.render(cards("theme", "fonts", "packs")));
  expect(drawn()).toEqual(["theme"]);
  const first = host.firstElementChild;
  await slice();
  expect(drawn()).toEqual(["theme", "fonts"]);
  await slice();
  expect(drawn()).toEqual(["theme", "fonts", "packs"]);
  expect(host.firstElementChild).toBe(first);
  expect(mounted).toBe(3);
});

it("draws a card added to a page that is whole", async () => {
  act(() => root.render(cards("theme")));
  await act(async () => root.render(cards("theme", "fonts")));
  await slice();
  expect(drawn()).toEqual(["theme", "fonts"]);
  expect(mounted).toBe(2);
});
