// @vitest-environment jsdom
/**
 * A PageSlot (lib/page-slot.tsx) off screen, at rest:
 * - It is out of sight without `visibility`, `pointer-events` or `inert`, each of which would
 *   restyle the whole page, and says so with `data-page-away`.
 * - Its page keeps its boxes: the `display: none` of React's hidden Activity is taken back, also
 *   when an update to the hidden page writes it again.
 * - It keeps the workspace, the address and the page it last had, so a navigation elsewhere renders
 *   nothing in it; coming back, it is told the current ones once its first frame is drawn, or at
 *   once by a key or a press inside it. The page it replaces is told after that frame too.
 * - The keyboard leaves with the page.
 * - Nothing in it moves: an animation left running is paused, and goes on when the page is awake.
 * - A page whose contents moved on without it comes back clear, and is seen once they caught up.
 * - A page outside the workspace layout (`route`) is there while it is on screen.
 *
 * And one just opened: its page is built after the slot, clear until it is there, or at once by a
 * key; the page the app opens on is built with it.
 */
import { act, createElement as h, use, useState, type ContextType } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewCatchUp } from "../src/lib/kept-view";
import type { OpenPage } from "../src/lib/page-layout";
import { PageSlot } from "../src/lib/page-slot";
import {
  PageWorkspaceContext,
  usePageWorkspace,
  type Workspace,
} from "../src/lib/page-workspace-context";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const a: OpenPage = { id: "chat:a", kind: "session", title: "A", path: "/chat/a" };
const b: OpenPage = { id: "chat:b", kind: "session", title: "B", path: "/chat/b" };

let host: HTMLDivElement;
let root: Root;
let renders: Record<string, number>;
let bump: () => void;
let catchUps: Record<string, ContextType<typeof ViewCatchUp>>;

function Page({ name, note }: { name: string; note: string }) {
  usePageWorkspace();
  catchUps[name] = use(ViewCatchUp);
  const [n, setN] = useState(0);
  if (name === "a") bump = () => setN((v) => v + 1);
  renders[name] = (renders[name] ?? 0) + 1;
  return h("section", { "data-n": n }, h("textarea", { "aria-label": name }), note);
}

async function show(current: OpenPage | null, note = "", route?: { atOnce: boolean }) {
  const workspace = {
    layout: { pages: [a, b], visible: current ? [current.id] : [], focus: current?.id ?? null },
    current,
    focus() {},
  } as unknown as Workspace;
  await act(async () =>
    root.render(
      h(
        PageWorkspaceContext.Provider,
        { value: workspace },
        h(PageSlot, { key: "a", id: a.id, children: h(Page, { name: "a", note }) }),
        h(PageSlot, { key: "b", id: b.id, children: h(Page, { name: "b", note }) }),
        route &&
          h(PageSlot, { key: "r", id: "route:/agents", route: true, ...route, children: "Agents" }),
      ),
    ),
  );
}
/** Past the frame that answers the click: what is told after it has been. */
const settled = () => act(async () => new Promise<void>((done) => setTimeout(done, 260)));
const slot = (page: OpenPage) =>
  host.querySelector<HTMLElement>(`[data-workspace-page="${page.id}"]`)!;
const box = (page: OpenPage) => slot(page).querySelector<HTMLElement>("section")!;

beforeEach(() => {
  renders = {};
  catchUps = {};
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal("CSS", { supports: () => true });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("a page at rest", () => {
  it("is out of sight with nothing its page inherits, and keeps its boxes", async () => {
    await show(a);
    await show(b);
    const classes = slot(a).className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["opacity-0", "[content-visibility:hidden]"]));
    expect(classes).not.toContain("invisible");
    expect(classes).not.toContain("pointer-events-none");
    expect(slot(a).hasAttribute("inert")).toBe(false);
    expect(slot(a).hasAttribute("data-page-away")).toBe(true);
    expect(slot(b).hasAttribute("data-page-away")).toBe(false);
    expect(box(a).style.display).toBe("");
  });

  it("keeps them through an update of its own", async () => {
    await show(a);
    await show(b);
    await act(async () => bump());
    expect(box(a).dataset.n).toBe("1");
    expect(box(a).style.display).toBe("");
  });

  it("renders nothing for a change it has no part in, and is current when it comes back", async () => {
    await show(a, "first");
    await show(b, "first");
    await settled();
    const before = renders.a;
    await show(b, "second");
    await show(b, "third");
    await settled();
    expect(renders.a).toBe(before);
    expect(box(a).textContent).toBe("first");
    await show(a, "third");
    await settled();
    expect(box(a).textContent).toBe("third");
  });

  it("comes back in the first frame as it was, and is told after it", async () => {
    await show(a, "first");
    await show(b, "first");
    await settled();
    const before = { ...renders };
    // No frame is drawn while the frame callback is held.
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => frames.push(run));
    await show(a, "second");
    expect(slot(a).hasAttribute("data-page-away")).toBe(false);
    expect(slot(b).hasAttribute("data-page-away")).toBe(true);
    expect(renders).toEqual(before);
    expect(box(a).textContent).toBe("first");
    await settled();
    expect(box(a).textContent).toBe("second");
  });

  it.each([
    ["a key", () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "x" }))],
    ["a press inside it", () => box(a).dispatchEvent(new Event("pointerdown", { bubbles: true }))],
  ])("is told at once by %s", async (_, touch) => {
    await show(a, "first");
    await show(b, "first");
    await settled();
    vi.stubGlobal("requestAnimationFrame", () => 0);
    await show(a, "second");
    expect(box(a).textContent).toBe("first");
    act(() => void touch());
    expect(box(a).textContent).toBe("second");
  });

  it("gives up the keyboard, and comes back as it was", async () => {
    await show(a);
    const field = box(a).querySelector("textarea")!;
    field.value = "half a thought";
    field.focus();
    await show(b);
    expect(document.activeElement).toBe(document.body);
    await show(a);
    expect(box(a).querySelector("textarea")).toBe(field);
    expect(field.value).toBe("half a thought");
  });

  it("stands still, and moves again when it is back", async () => {
    await show(a);
    const animation = (target: Element, playState: string) => {
      const it = {
        effect: { target },
        playState,
        pause: vi.fn(() => void (it.playState = "paused")),
        play: vi.fn(() => void (it.playState = "running")),
      };
      return it;
    };
    const spinner = animation(box(a), "running");
    const done = animation(box(a), "finished");
    const fade = animation(slot(a), "running");
    const asked = vi.fn(() => [spinner, done, fade]);
    Object.assign(slot(a), { getAnimations: asked });
    await show(b);
    await settled();
    expect(asked).toHaveBeenCalledWith({ subtree: true });
    expect(spinner.playState).toBe("paused");
    expect(done.pause).not.toHaveBeenCalled();
    expect(fade.playState).toBe("running");
    await show(a);
    await settled();
    expect(spinner.playState).toBe("running");
    expect(done.play).not.toHaveBeenCalled();
  });

  it("is not seen again until contents that moved on without it have caught up", async () => {
    await show(a);
    await show(b);
    await settled();
    const run = vi.fn();
    catchUps.a!.current = { due: () => true, run };
    vi.stubGlobal("requestAnimationFrame", () => 0);
    await show(a);
    expect(slot(a).hasAttribute("data-page-away")).toBe(false);
    expect(slot(a).style.opacity).toBe("0");
    expect(run).not.toHaveBeenCalled();
    await settled();
    expect(run).toHaveBeenCalledOnce();
    expect(slot(a).style.opacity).toBe("");

    await show(b);
    await settled();
    catchUps.a!.current = { due: () => false, run };
    await show(a);
    expect(slot(a).style.opacity).toBe("");
  });

  it("is hidden outright where its contents cannot be skipped", async () => {
    vi.stubGlobal("CSS", { supports: () => false });
    await show(a);
    await show(b);
    expect(box(a).style.display).toBe("none");
  });
});

describe("a page just opened", () => {
  const workspace = {
    layout: { pages: [a], visible: [a.id], focus: a.id },
    current: a,
    focus() {},
  } as unknown as Workspace;
  /** Renders the slot as a click would: committed on return, and nothing after it yet. */
  const open = (atOnce: boolean) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
    flushSync(() =>
      root.render(
        h(
          PageWorkspaceContext.Provider,
          { value: workspace },
          h(PageSlot, { id: a.id, atOnce, children: h(Page, { name: "a", note: "" }) }),
        ),
      ),
    );
  };

  it("is built after its slot, which stays clear until then", async () => {
    open(false);
    expect(box(a)).toBeNull();
    expect(slot(a).style.opacity).toBe("0");
    await vi.waitFor(() => expect(box(a)).not.toBeNull());
    expect(slot(a).style.opacity).toBe("");
  });

  it("is built at once by a key", () => {
    open(false);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "x" }));
    expect(box(a)).not.toBeNull();
    expect(slot(a).style.opacity).toBe("");
  });

  it("is built with its slot when the app opens on it", () => {
    open(true);
    expect(box(a)).not.toBeNull();
  });
});

describe("a page outside the workspace layout", () => {
  it("goes at once, and fades in unless the app opened on it", async () => {
    const page = () => host.querySelector<HTMLElement>("[data-page-route]");
    await show(null, "", { atOnce: true });
    expect(page()!.className).not.toContain("starting:opacity-0");
    await show(a);
    expect(page()).toBeNull();
    expect(host.textContent).not.toContain("Agents");
    await show(null, "", { atOnce: false });
    expect(page()!.className).toContain("starting:opacity-0");
  });
});
