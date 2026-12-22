/**
 * Views that stay mounted while another has their place: the pages of the page area
 * (page-slot.tsx) and the app's own sidebar while a route brings another (route-sidebar.tsx).
 *
 * Bringing one back answers the click in its first frame, with the boxes it had, and costs that
 * frame no more than the change of its place. What it has to learn (that it is on screen, where
 * the app is now) follows the frame. Off screen it keeps what it last knew, so nothing that
 * happens elsewhere is drawn in it, its effects are off, and its contents are skipped by style,
 * layout and paint.
 */
import {
  Activity,
  createContext,
  startTransition,
  use,
  useLayoutEffect,
  useRef,
  useState,
  type ContextType,
  type ReactNode,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import {
  UNSAFE_LocationContext as LocationContext,
  UNSAFE_RouteContext as RouteContext,
} from "react-router";
import { cn } from "@prismshadow/penguin-kit";
import { SlotWorkspaceContext, usePageWorkspace, type Workspace } from "./page-workspace-context";

/** At rest off screen: out of paint, hit testing, focus and the accessibility tree, laid out. */
export const VIEW_AT_REST =
  "[content-visibility:hidden] not-supports-[content-visibility:hidden]:invisible";

/**
 * Keeps the boxes of a view at rest. `<Activity>` hides its contents with `display: none`, which
 * throws their style and layout away: showing a conversation again laid all of it out in the frame
 * that answers the click. The view is out of sight on its own (VIEW_AT_REST), so the
 * `display: none` is taken back, now and each time an update to the hidden contents writes it
 * again. React sets each box's own `display` again when it shows them.
 */
export function useKeptBoxes(ref: RefObject<HTMLElement | null>, resting: boolean): void {
  useLayoutEffect(() => {
    const view = ref.current;
    if (!resting || view === null || typeof MutationObserver === "undefined") return;
    if (typeof CSS === "undefined" || !CSS.supports?.("content-visibility", "hidden")) return;
    const keep = () => {
      for (const box of view.children)
        if (box instanceof HTMLElement) box.style.removeProperty("display");
    };
    keep();
    const observer = new MutationObserver(keep);
    observer.observe(view, { childList: true, subtree: true, attributeFilter: ["style"] });
    return () => observer.disconnect();
  }, [ref, resting]);
}

/**
 * Stops what moves in a view at rest. Contents that are skipped still run their animations: one
 * spinner left turning had the main thread draw 120 frames a second for a page nobody sees. No
 * rule can stop them (style does not reach contents that are skipped), so each is paused, and goes
 * on from there once the view is awake.
 */
export function useStillness(ref: RefObject<HTMLElement | null>, resting: boolean): void {
  useLayoutEffect(() => {
    if (!resting) return;
    const paused: Animation[] = [];
    // In a frame, which works out the style this asks for in any case.
    const frame = requestAnimationFrame(() => {
      const view = ref.current;
      if (typeof view?.getAnimations !== "function") return;
      for (const animation of view.getAnimations({ subtree: true })) {
        if (animation.playState !== "running") continue;
        if ((animation.effect as KeyframeEffect | null)?.target === view) continue;
        animation.pause();
        paused.push(animation);
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      for (const animation of paused) if (animation.playState === "paused") animation.play();
    };
  }, [ref, resting]);
}

/**
 * What the contents of a view leave behind as they go to rest, when what they show can move on
 * without them (a reply that runs on): whether it has, and how to show what holds now. A view
 * that is behind comes back clear, and fades in once its contents have caught up, so what was
 * there when it was left is never seen in place of what is there now.
 */
export interface CatchUp {
  due(): boolean;
  run(): void;
}
export const ViewCatchUp = createContext<RefObject<CatchUp | null> | null>(null);

/** What a view is told for before it is handled. */
const TOUCHES = ["keydown", "pointerdown", "dragenter"] as const;

/**
 * `shown` as the contents have been told it: just after the frame that shows the change is drawn,
 * in slices, as a transition. A key, or a press inside the view, does not wait: the contents are
 * told first, so nothing done to them in between is lost. `frames` lets several views that change
 * at once be told one after the other, each in frames of its own. Contents told that they are
 * shown catch up in the same render.
 */
function useToldShown(
  ref: RefObject<HTMLElement | null>,
  shown: boolean,
  frames: number = 1,
  catchUp?: RefObject<CatchUp | null>,
): boolean {
  const [told, setTold] = useState(shown);
  useLayoutEffect(() => {
    if (told === shown) return;
    const tell = () => {
      if (shown) catchUp?.current?.run();
      setTold(shown);
    };
    const drawn = new MessageChannel();
    drawn.port1.onmessage = () => startTransition(tell);
    let left = frames;
    const drawing = () => {
      left -= 1;
      if (left > 0) frame = requestAnimationFrame(drawing);
      else drawn.port2.postMessage(null);
    };
    let frame = requestAnimationFrame(drawing);
    // A window in the background draws no frame.
    const late = setTimeout(tell, 200);
    const now = (event: Event) => {
      if (event.type === "keydown" || ref.current?.contains(event.target as Node)) flushSync(tell);
    };
    for (const type of TOUCHES) window.addEventListener(type, now, true);
    return () => {
      drawn.port1.close();
      cancelAnimationFrame(frame);
      clearTimeout(late);
      for (const type of TOUCHES) window.removeEventListener(type, now, true);
    };
  }, [ref, shown, told, frames, catchUp]);
  return told;
}

/**
 * Whether the contents of a view that fades are awake (their `<Activity>` visible) and up to date.
 * Coming and going they are told after the frame (`useToldShown`); at rest they are hidden at once.
 */
export function useTold(
  ref: RefObject<HTMLElement | null>,
  shown: boolean,
  resting: boolean,
  catchUp: RefObject<CatchUp | null>,
): { awake: boolean; upToDate: boolean } {
  const told = useToldShown(ref, shown, 1, catchUp);
  const [rested, setRested] = useState(resting);
  if (resting ? !rested : rested && shown && told) setRested(resting);
  return { awake: !resting && (!rested || told), upToDate: told === shown };
}

/**
 * Whether the contents of a view that has just been opened are built: `atOnce`, or a moment after
 * the view, in slices that let through the frame that answers the click. Built with the view, all
 * of them stood between the click and that frame. A key does not wait, so what is typed right
 * after the click reaches the field that takes the caret.
 */
export function useBuilt(atOnce: boolean): boolean {
  const [built, setBuilt] = useState(atOnce);
  useLayoutEffect(() => {
    if (built) return;
    const build = () => setBuilt(true);
    startTransition(build);
    const now = () => flushSync(build);
    window.addEventListener("keydown", now, true);
    return () => window.removeEventListener("keydown", now, true);
  }, [built]);
  return built;
}

/** The keyboard leaves with the view, as it does when a box turns inert. */
export function useLeavingFocus(ref: RefObject<HTMLElement | null>, shown: boolean): void {
  useLayoutEffect(() => {
    if (shown) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && ref.current?.contains(active)) active.blur();
  }, [ref, shown]);
}

/** Where the app is, as the contents of a view read it: the workspace, the address, the route. */
interface Surrounds {
  workspace: Workspace | null;
  location: ContextType<typeof LocationContext>;
  match: ContextType<typeof RouteContext>;
}

export function useSurroundings(): Surrounds {
  return {
    workspace: usePageWorkspace(),
    location: use(LocationContext),
    match: use(RouteContext),
  };
}

/** Gives `children` the surroundings a view was last told, whatever they are by now. */
export function Surroundings({ value, children }: { value: Surrounds; children: ReactNode }) {
  return (
    <SlotWorkspaceContext.Provider value={value.workspace}>
      <LocationContext.Provider value={value.location}>
        <RouteContext.Provider value={value.match}>{children}</RouteContext.Provider>
      </LocationContext.Provider>
    </SlotWorkspaceContext.Provider>
  );
}

/** A view that another takes the place of outright, with no fade between them. */
export function KeptView({
  shown,
  className,
  children,
}: {
  shown: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // The page beside it changes in the same click, and is told first.
  const told = useToldShown(ref, shown, 3);
  useKeptBoxes(ref, !told);
  useStillness(ref, !told);
  useLeavingFocus(ref, shown);
  const now = { surroundings: useSurroundings(), children };
  const last = useRef(now);
  if (shown && told) last.current = now;
  return (
    <div
      ref={ref}
      className={cn(
        className,
        !shown && "absolute inset-0 z-behind opacity-0",
        !shown && VIEW_AT_REST,
      )}
      data-page-away={shown ? undefined : ""}
      aria-hidden={shown ? undefined : true}
    >
      <Surroundings value={last.current.surroundings}>
        <Activity mode={told ? "visible" : "hidden"}>{last.current.children}</Activity>
      </Surroundings>
    </div>
  );
}
