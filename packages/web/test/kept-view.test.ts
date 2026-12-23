// @vitest-environment jsdom
/**
 * What moves in a view that stays behind another (lib/kept-view.ts). Skipped contents still run their
 * animations, so a spinner left turning has the main thread draw every frame for nobody.
 *
 * Given a view with a spinner, a shine that follows a scroller, an ended motion and a fade of its own,
 * When it is away, then only the spinner is paused, once the frame that hides it is drawn,
 * And when it is back, the spinner goes on, unless it has gone meanwhile.
 */
import { act, createElement as h, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useKeptView } from "../src/lib/kept-view";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class Motion {
  constructor(
    public playState: string,
    public effect: { target: Element },
    public timeline: unknown = document.timeline,
  ) {}
  pause = vi.fn(() => void (this.playState = "paused"));
  play = vi.fn(() => void (this.playState = "running"));
}

let host: HTMLDivElement;
let root: Root;
let frames: FrameRequestCallback[] = [];
const draw = () => frames.splice(0).forEach((frame) => frame(0));

function View({ away }: { away: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useKeptView(ref, away);
  return h("div", { ref }, h("i"));
}
const show = (away: boolean) => act(() => root.render(h(View, { away })));

beforeEach(() => {
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => delete frames[id - 1]);
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

function moving() {
  const view = host.firstElementChild!;
  const inside = { target: view.firstElementChild! };
  const all = {
    spinner: new Motion("running", inside),
    shine: new Motion("running", inside, { source: "a scroller" }),
    ended: new Motion("finished", inside),
    fade: new Motion("running", { target: view }),
  };
  Object.assign(view, { getAnimations: () => Object.values(all) });
  return all;
}

it("stands still while it is away, and goes on when it is back", () => {
  show(false);
  const { spinner, ...others } = moving();
  show(true);
  expect(spinner.pause).not.toHaveBeenCalled();
  draw();
  expect(spinner.playState).toBe("paused");
  show(false);
  expect(spinner.playState).toBe("running");
  for (const motion of Object.values(others)) {
    expect(motion.pause).not.toHaveBeenCalled();
    expect(motion.play).not.toHaveBeenCalled();
  }
});

it("does not start again what has gone meanwhile", () => {
  show(false);
  const { spinner } = moving();
  show(true);
  draw();
  spinner.playState = "idle";
  show(false);
  expect(spinner.play).not.toHaveBeenCalled();
});

it("pauses nothing when it is back before that frame", () => {
  show(false);
  const { spinner } = moving();
  show(true);
  show(false);
  draw();
  expect(spinner.pause).not.toHaveBeenCalled();
});
