// @vitest-environment jsdom
/**
 * When words from elsewhere come into a box (lib/use-outside-words.ts).
 *
 * - Given somebody types, they wait until the box has been quiet for a while, or was left.
 * - Given nobody does, they are there at once.
 * - Given what comes only takes away what stood in front, as a message that has gone, it is taken at
 *   once: it would be sent again.
 * - Given a message on its way out of the box, or an input method that composes, nothing comes in.
 */
import { createElement as h, useRef } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { ShowText } from "../src/lib/account-sync/box-draft";
import { QUIET_MS, useOutsideWords } from "../src/lib/use-outside-words";
import { mount, unmountAll } from "./helpers/dom";

let show: ShowText | null;
/** What the draft holds, which the box is offered whenever it may take words in again. */
let there: string | null = null;
const offer = () => there !== null && show!(there, (at) => at);
const words = { attach: (to: ShowText | null) => void (show = to), retry: () => void offer() };

async function box(text: string, leaving = false) {
  const Box = () => {
    const field = useRef<HTMLTextAreaElement>(null);
    const { composition } = useOutsideWords(words, field, { leaving, show: () => {} });
    return h("textarea", { ref: field, defaultValue: text, ...composition });
  };
  await mount(h(Box));
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const field = document.querySelector("textarea")!;
  const type = (value: string) => {
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };
  return { field, type };
}

afterEach(async () => {
  vi.useRealTimers();
  await unmountAll();
  there = null;
});

it("are there at once where nobody types", async () => {
  const { field } = await box("mine");
  there = "theirs\nmine";
  expect(offer()).toBe(true);
  expect(field.value).toBe(there);
});

it.each(["it has been quiet", "it is left"])(
  "wait in a box somebody types in, until %s",
  async (until) => {
    const { field, type } = await box("");
    type("mi");
    there = "theirs\nmi";
    vi.advanceTimersByTime(QUIET_MS - 1);
    type("mine");
    there = "theirs\nmine";
    expect(offer()).toBe(false);
    vi.advanceTimersByTime(QUIET_MS - 1);
    expect(field.value).toBe("mine");
    if (until === "it is left") field.dispatchEvent(new Event("blur"));
    else vi.advanceTimersByTime(1);
    expect(field.value).toBe(there);
  },
);

it("take a message that has gone out of a box somebody types in", async () => {
  const { field, type } = await box("sent");
  type("sent and more ");
  there = "and more ";
  expect(offer()).toBe(true);
  expect(field.value).toBe(there);
  // A space just typed is no such thing.
  there = "and more";
  expect(offer()).toBe(false);
});

it("don't come while a message leaves the box, or a word is composed", async () => {
  await box("mine", true);
  there = "";
  expect(offer()).toBe(false);
  await unmountAll();
  const { field } = await box("mine");
  field.dispatchEvent(new Event("compositionstart", { bubbles: true }));
  expect(offer()).toBe(false);
});
