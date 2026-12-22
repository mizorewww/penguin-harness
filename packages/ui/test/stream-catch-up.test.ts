// @vitest-environment jsdom
/**
 * A streaming reply whose window was hidden while it went on (`useStreamReveal`, through
 * AssistantText): the text missed is on screen soon after the return, in steps small enough to
 * leave the window its frames, and is not played back at the reveal's pace. The frame clock is
 * faked and advanced; what each frame added is read off the page.
 *
 * - Given a long stretch missed under Frost's fade, Console's typewriter or Primer's instant
 *   reveal, when the page is back, then no frame adds more than CATCH_UP_STEP characters, no word
 *   of it is in a fading run, and the whole of it is on screen within as many frames as steps.
 * - Given the reply finished while the page was hidden, then it catches up the same way, and
 *   settles as a finished reply.
 * - Given a reply that came whole while the page was hidden, when it mounts as missed, then it
 *   mounts at its first step and catches up the same way.
 * - Given text keeps coming while the reply catches up, and no frame does (a busy machine), then
 *   nothing more goes on screen until a frame has passed.
 * - Given the reply streams on after the return, then what comes next is paced and fades in as
 *   before.
 * - Given a step (`catchUpCut`), it ends at the last blank line within CATCH_UP_STEP, or inside a
 *   block longer than that, never in the middle of a surrogate pair, and always moves on.
 */
import { act, createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AssistantText, useStreamReveal } from "../src/index";
import { CATCH_UP_STEP, catchUpCut } from "../src/components/chat/assistant-text/stream-reveal";
import { mount, unmountAll } from "./helpers/dom";

const THEMES = {
  fade: { "--ui-stream-reveal": "fade", "--ui-stream-rate": "220", "--ui-dur-reveal": "360ms" },
  typewriter: {
    "--ui-stream-reveal": "typewriter",
    "--ui-stream-rate": "90",
    "--ui-dur-reveal": "0ms",
  },
  instant: { "--ui-stream-reveal": "instant", "--ui-stream-rate": "0", "--ui-dur-reveal": "150ms" },
};
type Theme = keyof typeof THEMES;

const FRAME_MS = 16;
const SEEN = "What the reader saw before the window was hidden.\n\n";
/** Some 9000 characters of paragraphs. */
const MISSED = Array.from(
  { length: 60 },
  (_, i) => `Paragraph ${i} of what came meanwhile: ${"word ".repeat(22)}end.\n\n`,
).join("");
const STEPS = Math.ceil(MISSED.length / CATCH_UP_STEP) + 2;

let visibility: DocumentVisibilityState = "visible";
async function show(next: DocumentVisibilityState) {
  await act(async () => {
    visibility = next;
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

async function frame() {
  await act(async () => {
    vi.advanceTimersByTime(FRAME_MS);
  });
}

/** The prefix each render showed, by its length. */
let shown: number[] = [];
function Watch({
  text,
  streaming,
  missed,
}: {
  text: string;
  streaming: boolean;
  missed?: boolean;
}) {
  const { revealed } = useStreamReveal(text, streaming, missed);
  shown.push(revealed.length);
  return null;
}
const steps = () => shown.map((length, i) => length - (shown[i - 1] ?? 0));

const runs = () => document.querySelectorAll("[data-arrive]").length;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "performance",
    ],
  });
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibility,
  });
});

afterEach(async () => {
  await unmountAll();
  vi.useRealTimers();
  document.documentElement.removeAttribute("style");
  visibility = "visible";
  delete (document as { visibilityState?: unknown }).visibilityState;
  shown = [];
});

function theme(name: Theme) {
  for (const [token, value] of Object.entries(THEMES[name]))
    document.documentElement.style.setProperty(token, value);
}

/** A reply on screen whole, then hidden while the rest came; back in front, nothing drawn yet. */
async function comeBack(render: (text: string, streaming: boolean) => ReturnType<typeof h>) {
  const page = await mount(render("", true));
  await page.rerender(render(SEEN, true));
  for (let i = 0; i < 40; i++) await frame();
  await show("hidden");
  await show("visible");
  return page;
}

describe("the text missed behind a hidden window", () => {
  for (const name of Object.keys(THEMES) as Theme[]) {
    for (const streaming of [true, false]) {
      const how = streaming ? "still streaming" : "finished meanwhile";
      it(`is on screen in steps, not all at once and not at the reveal's pace: ${name}, ${how}`, async () => {
        theme(name);
        const page = await comeBack((text, live) => h(Watch, { text, streaming: live }));
        shown = [SEEN.length];
        const text = SEEN + MISSED;
        await page.rerender(h(Watch, { text, streaming }));
        for (let i = 0; i < STEPS; i++) await frame();
        expect(shown.at(-1)).toBe(text.length);
        expect(Math.max(...steps().slice(1))).toBeLessThanOrEqual(CATCH_UP_STEP);
      });
    }

    it(`mounts at its first step when it came whole while the window was hidden: ${name}`, async () => {
      theme(name);
      await mount(h(Watch, { text: MISSED, streaming: false, missed: true }));
      expect(shown[0]).toBeLessThanOrEqual(CATCH_UP_STEP);
      for (let i = 0; i < STEPS; i++) await frame();
      expect(shown.at(-1)).toBe(MISSED.length);
      expect(Math.max(...steps())).toBeLessThanOrEqual(CATCH_UP_STEP);
    });
  }

  it("takes no step without a frame, however often text comes meanwhile", async () => {
    theme("fade");
    const page = await comeBack((text, live) => h(Watch, { text, streaming: live }));
    let text = SEEN + MISSED;
    await page.rerender(h(Watch, { text, streaming: true }));
    for (let i = 0; i < 5; i++) {
      text += "And more. ";
      await page.rerender(h(Watch, { text, streaming: true }));
    }
    expect(shown.at(-1)).toBeGreaterThan(SEEN.length);
    expect(shown.at(-1)).toBeLessThanOrEqual(SEEN.length + CATCH_UP_STEP);
    const before = shown.at(-1)!;
    await frame();
    expect(shown.at(-1)).toBeGreaterThan(before);
    expect(shown.at(-1)! - before).toBeLessThanOrEqual(CATCH_UP_STEP);
  });

  it("never fades in, and the text after it does again", async () => {
    theme("fade");
    const page = await comeBack((text, live) => h(AssistantText, { text, streaming: live }));
    const text = SEEN + MISSED;
    await page.rerender(h(AssistantText, { text, streaming: true }));
    for (let i = 0; i < STEPS; i++) {
      await frame();
      expect(runs()).toBe(0);
    }
    expect(page.container.textContent).toContain("Paragraph 59");

    await page.rerender(h(AssistantText, { text: `${text}And this came after.`, streaming: true }));
    await frame();
    await frame();
    // Paced: under way, but not whole.
    expect(page.container.textContent).not.toContain("this came after.");
    for (let i = 0; i < 6; i++) await frame();
    expect(runs()).toBeGreaterThan(0);
  });
});

describe("catchUpCut", () => {
  it("ends a step at the last blank line within it", () => {
    const first = catchUpCut(MISSED, 0);
    expect(first).toBeLessThanOrEqual(CATCH_UP_STEP);
    expect(MISSED.slice(0, first).endsWith("end.\n\n")).toBe(true);
    expect(MISSED.slice(first).startsWith("Paragraph ")).toBe(true);
  });

  it("cuts a block longer than a step inside it, past every surrogate pair, and always moves on", () => {
    const block = "x" + "\u{1F427}".repeat(3000);
    let at = 0;
    let steps = 0;
    while (at < block.length) {
      const next = catchUpCut(block, at);
      expect(next).toBeGreaterThan(at);
      expect(next - at).toBeLessThanOrEqual(CATCH_UP_STEP);
      const code = block.charCodeAt(next - 1);
      expect(code >= 0xd800 && code <= 0xdbff).toBe(false);
      at = next;
      steps += 1;
    }
    expect(steps).toBeLessThanOrEqual(5);
  });

  it("takes a short rest whole", () => {
    expect(catchUpCut("short", 2)).toBe(5);
  });
});
