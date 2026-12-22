// @vitest-environment jsdom
/**
 * The dock launcher's ball beside the transcript's column (dock/dock-launcher.tsx): where the
 * margin is narrower than the ball and its gap, the ball waits tucked, so it never covers text.
 * It measures the chat's own column, also from inside a wrapper that has no box.
 */
import { createElement as h } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mount, unmountAll } from "@prismshadow/penguin-web/test-helpers/dom";
import { DockLauncher } from "@prismshadow/penguin-library-session/web/dock/dock-launcher";

let textEnds: number;
beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private measure: ResizeObserverCallback) {}
      observe() {
        this.measure([], this as unknown as ResizeObserver);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    // A box with `display: contents` measures 0 by 0, as in a browser.
    const width = this.matches("[data-chat-column]") ? 900 : 0;
    if (this.matches("[data-slot=message-scroller-content]"))
      return new DOMRect(60, 0, textEnds - 60, 600);
    return new DOMRect(0, 0, width, width && 600);
  });
});
afterEach(async () => {
  await unmountAll();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  [840, false],
  [880, true],
])("text that ends at %i px of 900 leaves the ball tucked: %s", async (end, crowded) => {
  textEnds = end;
  const { container } = await mount(
    h(
      "div",
      { "data-chat-column": "" },
      h("div", { "data-slot": "message-scroller-content" }, "Text"),
      h("div", { className: "contents" }, h(DockLauncher, { agentsPending: false })),
    ),
  );
  const launcher = container.querySelector("[data-testid=dock-launcher]")!;
  expect(launcher.hasAttribute("data-crowded")).toBe(crowded);
});
