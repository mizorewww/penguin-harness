// @vitest-environment jsdom
/**
 * PageSlot (lib/page-slot.tsx) as what is on screen changes:
 * - Both fades start together: no entrance waits, and what leaves goes on the short
 *   effects.through, under what arrives. Under the mark of a change of page
 *   (page-switch.ts) neither fades.
 * - What leaves is marked for as long as it is away and gives up the focus at once. It is never made
 *   inert, invisible or closed to the pointer: each element in it inherits that, so a long
 *   conversation would be styled again as a whole. A running app's few boxes are.
 * - Once hidden it is at rest: no effect of it runs, nothing in it is drawn, and its boxes are kept,
 *   so it comes back as it was. A browser that cannot skip contents takes it out of the layout.
 * - What leaves stays drawn until what arrives has faded in, then hides; a page that stands in for
 *   the arriving one stays for as long as it does.
 * - An app docked beside a conversation leaves from its dock's box, never from the whole page.
 * - The page leaving still reads the workspace it was last shown in, so a conversation keeps its dock
 *   under its fade; once hidden it reads the one on screen.
 * - A slot dropped in a change of page leaves no copy. One dropped beside a page that stays (an
 *   app closed in its dock) is put back to fade out where it stood.
 */
import { act, createElement as h, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { layer } from "@prismshadow/penguin-ui";
import type { OpenPage } from "../src/lib/page-layout";
import { PageSlot } from "../src/lib/page-slot";
import {
  PageWorkspaceContext,
  usePageWorkspace,
  type Workspace,
} from "../src/lib/page-workspace-context";

// The dock the docked app is drawn in: jsdom lays nothing out.
vi.mock("../src/lib/session-app-dock", async (original) => ({
  ...(await original<typeof import("../src/lib/session-app-dock")>()),
  useDockBounds: (id: string) =>
    id === "app:x" ? { left: 600, top: 0, width: 400, height: 700 } : null,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const a: OpenPage = { id: "chat:a", kind: "session", title: "A", path: "/chat/a" };
const b: OpenPage = { id: "chat:b", kind: "session", title: "B", path: "/chat/b" };
const agents: OpenPage = { id: "agents", kind: "system", title: "Agents", path: "/agents" };
const app: OpenPage = {
  id: "app:x",
  kind: "window",
  title: "X",
  path: "/session-tools/x?session=a",
};
const pages = [a, b, agents, app];

let host: HTMLDivElement;
let root: Root;

/** The page area showing `current` (with `dock` docked beside it), a slot for each of `mounted`. */
function show(
  current: OpenPage,
  mounted: OpenPage[],
  {
    dock,
    pageSwitch,
    keepRunning,
  }: { dock?: OpenPage; pageSwitch?: "conversation" | "page"; keepRunning?: boolean } = {},
) {
  const workspace = {
    layout: { pages, visible: [current.id, ...(dock ? [dock.id] : [])], focus: current.id },
    current,
    focus() {},
  } as unknown as Workspace;
  act(() =>
    root.render(
      h(
        PageWorkspaceContext.Provider,
        { value: workspace },
        h(
          "main",
          { "data-page-switch": pageSwitch },
          mounted.map((page) =>
            h(PageSlot, {
              key: page.id,
              id: page.id,
              keepRunning,
              children: h(Reads, { id: page.id }),
            }),
          ),
        ),
      ),
    ),
  );
}
/** The pages on screen in the workspace, as each page last read it. */
const reads: Record<string, string> = {};
/** The pages whose effects run now: a spinner's timer, a stream, a frame loop. */
const running = new Set<string>();
function Reads({ id }: { id: string }) {
  reads[id] = usePageWorkspace()!.layout.visible.join(" ");
  useEffect(() => {
    running.add(id);
    return () => void running.delete(id);
  }, [id]);
  return h("p", null, id);
}
const slot = (page: OpenPage) =>
  host.querySelector<HTMLElement>(`[data-workspace-page="${page.id}"]`);
const classes = (page: OpenPage) => slot(page)!.className.split(/\s+/);
const skipped = "[content-visibility:hidden]";

beforeEach(() => {
  document.documentElement.style.cssText =
    "--duration-spring-effects-through: 51ms; --duration-spring-effects-default: 232ms";
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("CSS", { supports: () => true });
  vi.useFakeTimers();
  Object.assign(HTMLElement.prototype, {
    getAnimations: () => [],
    animate: () => ({ finished: new Promise<void>(() => {}) }),
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  for (const name of ["getAnimations", "animate"])
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
  document.documentElement.style.cssText = "";
});

const through = "duration-(--duration-spring-effects-through)!";
const atOnce = "in-data-page-switch:transition-none!";

describe("PageSlot", () => {
  it("starts both fades at once, what leaves on the short exit and underneath", () => {
    show(a, [a, agents]);
    show(agents, [a, agents]);
    expect(slot(agents)!.className).not.toMatch(/delay-/);
    expect(classes(agents)).not.toContain("opacity-0");
    expect(slot(agents)!.hasAttribute("inert")).toBe(false);
    expect(classes(a)).toEqual(expect.arrayContaining(["opacity-0", through, atOnce]));
    expect(classes(agents)).toContain(atOnce);
    expect(slot(a)!.style.zIndex).toBe(layer("behind"));
    expect(slot(agents)!.style.zIndex).toBe("");
  });

  it("marks what is away, and gives up its focus, without what its contents inherit", () => {
    show(a, [a, agents]);
    expect(slot(a)!.hasAttribute("data-page-away")).toBe(false);
    const field = slot(a)!.appendChild(document.createElement("input"));
    field.focus();
    expect(document.activeElement).toBe(field);
    show(agents, [a, agents]);
    expect(document.activeElement).toBe(document.body);
    const inheritsNothing = () => {
      expect(slot(a)!.hasAttribute("data-page-away")).toBe(true);
      expect(slot(a)!.hasAttribute("inert")).toBe(false);
      expect(classes(a)).not.toContain("invisible");
      expect(classes(a)).not.toContain("pointer-events-none");
      expect(slot(a)!.style.pointerEvents).toBe("");
    };
    inheritsNothing();
    act(() => void vi.advanceTimersByTime(232));
    expect(classes(a)).toContain(skipped);
    inheritsNothing();
    show(a, [a, agents]);
    expect(slot(a)!.hasAttribute("data-page-away")).toBe(false);
    expect(classes(a)).not.toContain(skipped);
    expect(slot(agents)!.hasAttribute("data-page-away")).toBe(true);
  });

  it("puts what left to rest: nothing of it runs, and it comes back with the boxes it had", async () => {
    show(a, [a, agents]);
    const words = slot(a)!.querySelector("p")!;
    show(agents, [a, agents]);
    // Its fade is not disturbed by the teardown of a whole transcript.
    expect(running.has(a.id)).toBe(true);
    // Hidden, it is told where the app is by now, which hides its boxes a second time.
    await act(async () => void vi.advanceTimersByTime(232));
    expect(running.has(a.id)).toBe(false);
    expect(words.style.display).toBe("");
    show(a, [a, agents]);
    expect(running.has(a.id)).toBe(true);
    expect(slot(a)!.querySelector("p")).toBe(words);
    expect(words.style.display).toBe("");
  });

  it("takes what left out of the layout where contents cannot be skipped", () => {
    vi.stubGlobal("CSS", { supports: () => false });
    show(a, [a, agents]);
    const words = slot(a)!.querySelector("p")!;
    show(agents, [a, agents]);
    act(() => void vi.advanceTimersByTime(232));
    expect(words.style.display).toBe("none");
    expect(classes(a)).toContain(`not-supports-${skipped}:invisible`);
    show(a, [a, agents]);
    expect(words.style.display).toBe("");
  });

  it("hides a running app the plain way, and lets it run on", () => {
    show(app, [a, app], { keepRunning: true });
    show(a, [a, app], { keepRunning: true });
    act(() => void vi.advanceTimersByTime(232));
    expect(classes(app)).toContain("invisible");
    expect(classes(app)).not.toContain(skipped);
    expect(slot(app)!.hasAttribute("inert")).toBe(true);
    expect(running.has(app.id)).toBe(true);
  });

  it("hides the page that left once the arriving one has faded in", () => {
    show(a, [a, agents]);
    show(agents, [a, agents]);
    act(() => void vi.advanceTimersByTime(231));
    expect(classes(a)).not.toContain(skipped);
    act(() => void vi.advanceTimersByTime(1));
    expect(classes(a)).toContain(skipped);
  });

  it("keeps the page that left drawn for as long as it stands in for the next", () => {
    show(a, [a, b]);
    show(b, [a, b], { pageSwitch: "conversation" });
    slot(a)!.dataset.stands = "";
    act(() => void vi.advanceTimersByTime(900));
    expect(classes(a)).not.toContain(skipped);
    delete slot(a)!.dataset.stands;
    act(() => void vi.advanceTimersByTime(232));
    expect(classes(a)).toContain(skipped);
  });

  it("keeps a docked app in its dock's box while it leaves", () => {
    show(a, [a, b, app], { dock: app });
    const box = ["left", "top", "width", "height"].map((side) =>
      slot(app)!.style.getPropertyValue(side),
    );
    expect(box).toEqual(["600px", "0px", "400px", "700px"]);
    show(b, [a, b, app], { pageSwitch: "conversation" });
    // It leaves in front of the page arriving, so it lets the presses through.
    expect(slot(app)!.style.pointerEvents).toBe("none");
    expect(
      ["left", "top", "width", "height"].map((side) => slot(app)!.style.getPropertyValue(side)),
    ).toEqual(box);
    // Once hidden it is an ordinary page again.
    act(() => void vi.advanceTimersByTime(232));
    expect(slot(app)!.style.width).toBe("");
  });

  it("keeps a page in the workspace it was last shown in while it leaves", () => {
    show(a, [a, agents, app], { dock: app });
    show(agents, [a, agents, app]);
    expect(reads[agents.id]).toBe("agents");
    expect(reads[a.id]).toBe("chat:a app:x");
    act(() => void vi.advanceTimersByTime(232));
    expect(reads[a.id]).toBe("agents");
  });

  it("leaves no copy of a conversation, or the app beside it, dropped for another one", async () => {
    show(a, [a, b, app], { dock: app });
    show(b, [b], { pageSwitch: "conversation" });
    await act(async () => {});
    expect(slot(a)).toBeNull();
    expect(slot(app)).toBeNull();
  });

  it("leaves no copy of any other page dropped as the next one takes its place", async () => {
    show(agents, [agents, a]);
    show(a, [a], { pageSwitch: "page" });
    await act(async () => {});
    expect(slot(agents)).toBeNull();
  });

  it("fades out an app dropped from the dock of a conversation that stays", async () => {
    show(a, [a, app], { dock: app });
    // A stand-in stays clear for its first beat; this one has been there longer.
    act(() => void vi.advanceTimersByTime(232));
    show(a, [a]);
    await act(async () => {});
    expect(slot(app)!.style.position).toBe("fixed");
  });
});
