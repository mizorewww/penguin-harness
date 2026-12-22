import {
  Activity,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { cn } from "@prismshadow/penguin-kit";
import { layer } from "@prismshadow/penguin-ui";
import { useDockBounds, sessionAppPair, slotDomId, contextualDockPage } from "./session-app-dock";
import { PaneFocus, PageArrival, PageIdentity, PagePresence } from "./page-focus";
import { usePageWorkspace } from "./page-workspace-context";
import {
  Surroundings,
  VIEW_AT_REST,
  ViewCatchUp,
  useBuilt,
  useKeptBoxes,
  useLeavingFocus,
  useStillness,
  useSurroundings,
  useTold,
  type CatchUp,
} from "./kept-view";
import { leaveInPlace, springMs } from "./swap-fade";

const narrowQuery = "(max-width: 767px)";
let narrowMatchMedia: typeof window.matchMedia | null = null;
let narrowMql: MediaQueryList | null = null;
const narrowListeners = new Set<() => void>();
function onNarrowChange() {
  for (const fn of narrowListeners) fn();
}
function getNarrowMql(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
  if (narrowMatchMedia !== window.matchMedia) {
    narrowMql?.removeEventListener("change", onNarrowChange);
    narrowMatchMedia = window.matchMedia;
    narrowMql = window.matchMedia(narrowQuery);
    if (narrowListeners.size > 0) narrowMql.addEventListener("change", onNarrowChange);
  }
  return narrowMql;
}
function listen(resize: () => void) {
  const media = getNarrowMql();
  if (!media) return () => {};
  if (narrowListeners.size === 0) media.addEventListener("change", onNarrowChange);
  narrowListeners.add(resize);
  return () => {
    narrowListeners.delete(resize);
    if (narrowListeners.size === 0) narrowMql?.removeEventListener("change", onNarrowChange);
  };
}
export function useNarrow() {
  return useSyncExternalStore(
    listen,
    () => getNarrowMql()?.matches ?? false,
    () => false,
  );
}

/**
 * The slot's cross-fade: a page coming on screen fades in, and the one it replaces fades out
 * where it stands before it hides, both on the kit's effects.default spring (effects.fast under
 * reduced motion, `!` so it outranks the kit's reduced-motion jump: ML5 keeps a plain fade). A
 * view transition, when the router plays one, photographs the change instead (styles.css turns
 * this off meanwhile), so the two never fade the same page twice.
 */
const SLOT_FADE =
  "transition-opacity duration-(--duration-spring-effects-default) ease-(--ease-spring-effects-default) motion-reduce:duration-(--duration-spring-effects-fast)! motion-reduce:ease-(--ease-spring-effects-fast)!";

/**
 * Not on screen: transparent and beneath the page arriving, which so takes the pointer. Nothing
 * here is inherited (`visibility`, `pointer-events` and `inert` are), so a page leaving or coming
 * back is not restyled element by element in the frame that answers the click. What asks whether an
 * element is anyone's to use looks for the slot's `data-page-away` beside `[inert]`.
 */
const SLOT_AWAY = "z-behind opacity-0";

/** Positioned siblings keep their React and iframe instances when they change sides. */
export function PageSlot({
  id,
  keepRunning = false,
  atOnce = false,
  route = false,
  children,
}: {
  id: string;
  keepRunning?: boolean;
  /** Builds the page with its slot, not after it: for what is there when the app opens. */
  atOnce?: boolean;
  /** A page outside the workspace layout (Agents, Settings). It is there while it is on screen and
   * goes at once, so the first frame after the click already shows the change; opened later than
   * the app itself (`atOnce`), it fades in. */
  route?: boolean;
  children: ReactNode;
}) {
  const workspace = usePageWorkspace();
  const bounds = useDockBounds(id);
  if (!workspace) return children;
  const { layout, current } = workspace;
  const page = layout.pages.find((item) => item.id === id);
  const side = layout.visible.indexOf(id);
  const fullScreen = !!workspace.exitFullScreen;
  const pair = fullScreen ? null : sessionAppPair(layout);
  const docked = pair?.app.id === id;
  const shown =
    route ||
    (!!current &&
      (fullScreen
        ? id === current.id
        : docked
          ? !!bounds && bounds.width > 0 && bounds.height > 0 && !contextualDockPage(pair.app.path)
          : side >= 0 && (!!pair || id === layout.focus)));
  const focused = shown && (route || layout.focus === id);
  // A page leaving stays drawn (its Activity visible) until its fade has run.
  const slotRef = useRef<HTMLDivElement>(null);
  // A slot its parent drops while it is on screen (an app's window closed, a stand-in replaced)
  // fades out where it stood rather than vanishing.
  useLayoutEffect(() => {
    if (route) return;
    const slot = slotRef.current;
    return () => {
      // One already away has nothing left to show, and asking its style would lay the page out.
      if (slot?.dataset.pageAway === undefined) leaveInPlace(slot);
    };
  }, [route]);
  const [lingering, setLingering] = useState(false);
  const [wasShown, setWasShown] = useState(shown);
  // Each return to the front, counted: one that lands mid-fade finds the Activity still visible.
  const [arrival, setArrival] = useState(0);
  // Contents that moved on while the page was away: it stays clear until they have caught up.
  const catchUp = useRef<CatchUp | null>(null);
  const [behind, setBehind] = useState(false);
  if (wasShown !== shown) {
    setWasShown(shown);
    setLingering(!shown);
    if (shown) setArrival((n) => n + 1);
    setBehind(shown && !!catchUp.current?.due());
  }
  useLayoutEffect(() => {
    if (!lingering) return;
    const slot = slotRef.current;
    if (typeof CSSTransition !== "function" || typeof slot?.getAnimations !== "function") {
      setLingering(false);
      return;
    }
    // Defer getAnimations() out of the React commit task into rAF so hiding a page never forces
    // synchronous style recalc of its whole DOM subtree inside commitLayoutEffects.
    const raf = requestAnimationFrame(() => {
      const live = slotRef.current;
      const fading =
        live !== null &&
        live
          .getAnimations()
          .some((a) => a instanceof CSSTransition && a.transitionProperty === "opacity");
      if (!fading) setLingering(false);
    });
    return () => cancelAnimationFrame(raf);
  }, [lingering]);
  // An app's window drawn by the page area rather than by the running app is its stand-in while
  // the app starts: the running app's own slot replaces it a moment later. It stays clear for one
  // effects.default beat before it fades in, so a quick start goes straight to the app (no
  // stand-in flashed and cut mid-fade); a slow or failed start still shows it.
  const standIn = !keepRunning && page?.kind === "window" && shown;
  const [standInDue, setStandInDue] = useState(false);
  useLayoutEffect(() => {
    if (!standIn) return;
    const slot = slotRef.current;
    const timer = setTimeout(
      () => setStandInDue(true),
      slot ? springMs(slot, "effects-default") : 0,
    );
    return () => clearTimeout(timer);
  }, [standIn]);
  // A page opened for the first time fades in once it is built.
  const built = useBuilt(keepRunning || atOnce);
  const [still] = useState(route && atOnce);
  const style: CSSProperties =
    docked && bounds
      ? {
          left: bounds.left,
          top: bounds.top,
          right: "auto",
          bottom: "auto",
          width: bounds.width,
          height: bounds.height,
          zIndex: layer("raised"),
        }
      : {};
  const hidden = !shown && !lingering;
  // The address changes a commit before the arrangement does. In between, only the page it names
  // is concerned; the one it leaves is not drawn once more on its way out.
  const leaving = !route && !!current && layout.focus !== current.id && id !== current.id;
  const { awake, upToDate: told } = useTold(slotRef, shown, hidden, catchUp);
  const upToDate = told && !leaving;
  useKeptBoxes(slotRef, !awake && !keepRunning);
  useStillness(slotRef, !awake && !keepRunning);
  useLeavingFocus(slotRef, shown || keepRunning);
  // At rest a page keeps what it last had: the workspace changes with every navigation, and each
  // hidden page would render again for it, in the frames of a change it has no part in. So does
  // one coming or going until it is told (useTold). The router is part of it: a page renders its
  // routes at an address of its own, and `<Routes>` would hand all of it a new one regardless.
  const now = { surroundings: useSurroundings(), children, page, focused, arrival };
  const last = useRef(now);
  if (keepRunning || (awake && upToDate)) last.current = now;
  const presence = useRef(shown);
  presence.current = shown && (keepRunning || upToDate);
  if (!built || (standIn && !standInDue) || (behind && !told)) style.opacity = 0;
  const activate = () => {
    if (page && shown && !focused) workspace.focus(page);
  };
  return (
    <div
      {...(route
        ? { "data-page-route": "" }
        : {
            id: slotDomId(id),
            "data-workspace-page": id,
            "data-pane": shown ? (pair ? (docked ? "right" : "left") : "full") : undefined,
          })}
      ref={slotRef}
      className={cn(
        "absolute inset-0 min-w-0",
        SLOT_FADE,
        !still && "starting:opacity-0",
        !shown && (keepRunning ? "pointer-events-none opacity-0" : SLOT_AWAY),
        hidden && (keepRunning ? "invisible" : VIEW_AT_REST),
      )}
      // A running app's few boxes are cheap to restyle, and its frame is hidden, never skipped.
      inert={keepRunning && !shown}
      data-page-away={shown ? undefined : ""}
      aria-hidden={shown ? undefined : true}
      style={style}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && event.propertyName === "opacity" && !shown)
          setLingering(false);
      }}
      onTransitionCancel={(event) => {
        if (event.target === event.currentTarget && event.propertyName === "opacity")
          setLingering(false);
      }}
      onPointerDownCapture={activate}
      onFocusCapture={activate}
    >
      <PageIdentity.Provider value={last.current.page}>
        <PaneFocus.Provider value={last.current.focused}>
          <PageArrival.Provider value={last.current.arrival}>
            <PagePresence.Provider value={presence}>
              <ViewCatchUp.Provider value={catchUp}>
                <Surroundings value={last.current.surroundings}>
                  {keepRunning ? (
                    children
                  ) : (
                    <Activity mode={awake ? "visible" : "hidden"}>
                      {built && last.current.children}
                    </Activity>
                  )}
                </Surroundings>
              </ViewCatchUp.Provider>
            </PagePresence.Provider>
          </PageArrival.Provider>
        </PaneFocus.Provider>
      </PageIdentity.Provider>
    </div>
  );
}
