// @vitest-environment jsdom
/**
 * The transcript's card (body/activity-card.tsx) over the life of one group.
 *
 * - Given a card with no body, when it gains steps, then it draws them in place; the page does not
 *   break (React stops a component that runs more hooks than it did before).
 * - Given a card that loses its body again, then it is one line again.
 */
import { createElement as h } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider, ThemeProvider } from "@prismshadow/penguin-web/internal";
import {
  ActivityGroup,
  type ActivityGroupRow,
} from "@prismshadow/penguin-library-session/web/chat/body/activity-card";
import { mount, unmountAll } from "@prismshadow/penguin-web/test-helpers/dom";
import { memoryStorage, stubLocalStorage } from "@prismshadow/penguin-web/test-helpers/storage";

const card = (rows?: ActivityGroupRow[]) =>
  h(
    MemoryRouter,
    null,
    h(
      ThemeProvider,
      null,
      h(
        LocaleProvider,
        null,
        h(ActivityGroup, {
          kind: "tool",
          state: "running",
          title: "Working",
          displayMode: "expanded",
          ...(rows ? { rows } : {}),
        }),
      ),
    ),
  );
const step = (key: string): ActivityGroupRow => ({ key, content: h("p", null, `step ${key}`) });
const body = () => document.querySelector('[data-slot="rows"]');

beforeEach(() => {
  stubLocalStorage(memoryStorage());
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(async () => {
  await unmountAll();
  vi.unstubAllGlobals();
});

describe("a card whose body comes later", () => {
  it("draws the steps it gains, and is one line again without them", async () => {
    const { rerender } = await mount(card());
    expect(body()).toBeNull();
    await rerender(card([step("a"), step("b")]));
    expect(body()?.textContent).toBe("step astep b");
    await rerender(card());
    expect(body()).toBeNull();
    expect(document.body.textContent).toContain("Working");
  });
});
