import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigationType, type Location } from "react-router";
import {
  ErrorBoundary,
  RescuePanel,
  S,
  kitLayerOpen,
  PageSlot,
  pageSessionId,
  useRunningAppRecords,
  usePageReloads,
  usePageWorkspace,
  type OpenPage,
} from "@prismshadow/penguin-web/internal";
import { WorkbenchExitBall } from "@prismshadow/penguin-library-workbench/web";
import {
  evictParkedControllersForSession,
  registerAppViewport,
} from "@prismshadow/penguin-library-session/web/chat/use-session-stream";
import { ScopedChat } from "./scoped-chat";
import { useAppDockDrop } from "./app-dock-drop";
import { WorkbenchDirectory } from "./workbench-directory";
import { reducedMotion, timing, usePresence } from "../motion";
import { dropRoute, visitRoute, type KeptRoute } from "./kept-routes";
import { MAX_MOUNTED_SESSIONS, selectMountedPages } from "./session-mount-cap";

/** A hidden page keeps its own history entry. DraftView uses that entry's key to
 * distinguish an explicit New chat from resuming the already-open draft. Memoised, like
 * `PageBody`: the page area renders for much that is not the page's business. */
const PageRoute = memo(function PageRoute({
  path,
  active,
  location,
  renderRoute,
}: {
  path: string;
  active: boolean;
  location: Location;
  renderRoute: (location: string | Location) => ReactNode;
}) {
  const entry = useRef<Location | null>(null);
  if (active) {
    const resumeDraft = location.pathname === "/chat/new" && location.state?.workspaceRequest;
    if (!resumeDraft || !entry.current) {
      const address = new URL(path, window.location.origin);
      entry.current = {
        ...location,
        pathname: address.pathname,
        search: address.search,
        hash: address.hash,
      };
    }
  }
  return renderRoute(entry.current ?? path);
});

/** What an open page's slot holds. */
const PageBody = memo(function PageBody({
  page,
  active,
  location,
  renderRoute,
}: {
  page: OpenPage;
  active: boolean;
  location: Location;
  renderRoute: (location: string | Location) => ReactNode;
}) {
  if (page.kind === "workbenches") return <WorkbenchDirectory path={page.path} />;
  return (
    <ScopedChat page={page}>
      <PageRoute path={page.path} active={active} location={location} renderRoute={renderRoute} />
    </ScopedChat>
  );
});

/** The id of the page area's <main>: where the shell's skip link moves focus. */
export const PAGE_MAIN_ID = "page-main";

let mountedPageViewports = 0;

export function PageArea({
  renderRoute,
  layers,
}: {
  renderRoute: (location: string | Location) => ReactNode;
  layers: ReactNode;
}) {
  useLayoutEffect(() => {
    mountedPageViewports += 1;
    document.documentElement.setAttribute("data-has-page-viewport", "");
    return () => {
      mountedPageViewports = Math.max(0, mountedPageViewports - 1);
      if (mountedPageViewports === 0) {
        document.documentElement.removeAttribute("data-has-page-viewport");
      }
    };
  }, []);
  // Release all parked session streams when the app viewport unmounts (parent useEffect cleanup
  // runs before child useSessionStream cleanups, preventing the active session from re-parking).
  useEffect(() => registerAppViewport(), []);
  const workspace = usePageWorkspace()!;
  const location = useLocation();
  const apps = useRunningAppRecords();
  const appDrop = useAppDockDrop();
  const reloads = usePageReloads();
  const { current, layout } = workspace;
  // Release any session's parked stream when its page leaves the open workspace layout (e.g.
  // page closed or project/account switched).
  const openSessionIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const next = new Set<string>();
    for (const page of layout.pages) {
      if (page.kind === "session") {
        const sid = pageSessionId(page);
        if (sid) next.add(sid);
      }
    }
    for (const prevSid of openSessionIdsRef.current) {
      if (!next.has(prevSid)) {
        evictParkedControllersForSession(prevSid);
      }
    }
    openSessionIdsRef.current = next;
  }, [layout.pages]);
  // A pointer landing inside a live frame transfers focus to its browsing context, so
  // its pointer event never reaches the wrapper in this document.
  const blurCtxRef = useRef({ workspace, layout });
  blurCtxRef.current = { workspace, layout };
  useEffect(() => {
    const onBlur = () => {
      window.setTimeout(() => {
        const target = document.activeElement;
        if (!(target instanceof HTMLIFrameElement)) return;
        const id = target.closest<HTMLElement>("[data-pane][data-workspace-page]")?.dataset
          .workspacePage;
        const { workspace: ws, layout: lo } = blurCtxRef.current;
        const page = lo.pages.find((item) => item.id === id);
        if (page && page.id !== lo.focus) ws.focus(page);
      }, 0);
    };
    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  }, []);
  const here = location.pathname + location.search + location.hash;
  // A page that is not a workspace page (Agents, Settings) has a slot of its own, and the last
  // few left keep theirs (kept-routes.ts), so all pages change the same way and going back to
  // one builds nothing.
  const mainRef = useRef<HTMLElement>(null);
  const routePath = current ? null : location.pathname;
  const navigation = useNavigationType();
  const [routes, setRoutes] = useState<{
    scope: string;
    shown: string | null;
    kept: readonly KeptRoute[];
  }>({ scope: "", shown: null, kept: [] });
  const routeScope = `${workspace.accountScope}:${workspace.scope}`;
  if (routes.shown !== routePath || routes.scope !== routeScope) {
    // Another account's or Project's pages go with it.
    let kept = routes.scope === routeScope ? routes.kept : [];
    // An address that only passed on to another (`/settings` to its category) is no page to keep,
    // nor is one left with a dialog or menu open: it closes with the page, as it always has.
    if (routes.shown !== null && routes.shown !== routePath)
      if (navigation === "REPLACE" || kitLayerOpen()) kept = dropRoute(kept, routes.shown);
    if (routePath !== null) kept = visitRoute(kept, routePath);
    setRoutes({ scope: routeScope, shown: routePath, kept });
  }
  // The page the area opened on does not fade in: nothing animates on load.
  const [openedOn] = useState(routePath);
  // The full-page exit fades in with the full page and out when it ends; it keeps its last way
  // out while it leaves.
  const ballBox = useRef<HTMLDivElement>(null);
  const exitFullScreen = workspace.exitFullScreen;
  const lastExit = useRef(exitFullScreen);
  if (exitFullScreen) lastExit.current = exitFullScreen;
  const ballShown = usePresence(ballBox, !!exitFullScreen);
  const visibleCandidates = layout.pages.filter(
    (page) =>
      page.kind !== "window" ||
      (current?.id === page.id && !apps.some((app) => "app:" + app.key === page.id)),
  );
  // Retain outgoing sessions only until each slot's SLOT_FADE exit transition completes so
  // even rapid A -> B -> C switches finish fading smoothly while resting heap stays capped at 1.
  const activeSessionId =
    current?.kind === "session"
      ? current.id
      : (visibleCandidates.find((p) => p.kind === "session" && layout.visible.includes(p.id))?.id ??
        null);
  const [prevActiveSessionId, setPrevActiveSessionId] = useState<string | null>(activeSessionId);
  const [lingeringSessionIds, setLingeringSessionIds] = useState<readonly string[]>([]);
  /** The conversations left with a dialog or menu open: not kept, so it closes with them. */
  const [layered, setLayered] = useState<readonly string[]>([]);
  if (prevActiveSessionId !== activeSessionId) {
    const leaving = prevActiveSessionId;
    setPrevActiveSessionId(activeSessionId);
    setLayered((ids) => {
      const next = ids.filter((id) => id !== activeSessionId && id !== leaving);
      return leaving !== null && kitLayerOpen() ? [...next, leaving] : next;
    });
    const shouldAddLeaving =
      leaving !== null &&
      leaving !== activeSessionId &&
      visibleCandidates.some((p) => p.kind === "session" && p.id === leaving);
    const shouldRemoveActive =
      activeSessionId !== null && lingeringSessionIds.includes(activeSessionId);
    if (shouldAddLeaving || shouldRemoveActive) {
      const next = lingeringSessionIds.filter((id) => id !== activeSessionId);
      if (shouldAddLeaving && !next.includes(leaving)) next.push(leaving);
      setLingeringSessionIds(next);
    }
  }
  const lingeringCleanupsRef = useRef(new Map<string, () => void>());
  useEffect(() => {
    const cleanups = lingeringCleanupsRef.current;
    const activeSet = new Set(lingeringSessionIds);
    for (const [id, cleanup] of [...cleanups]) {
      if (!activeSet.has(id) || id === activeSessionId) {
        cleanup();
        cleanups.delete(id);
      }
    }
    const dur = Number(timing(reducedMotion() ? "effects-fast" : "effects-default").duration) || 0;
    for (const id of lingeringSessionIds) {
      if (id === activeSessionId || cleanups.has(id)) continue;
      const clear = () => {
        const stop = cleanups.get(id);
        if (stop) {
          cleanups.delete(id);
          stop();
        }
        setLingeringSessionIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur));
      };
      const slot = mainRef.current?.querySelector<HTMLElement>(
        `[data-workspace-page="${CSS.escape(id)}"]`,
      );
      if (!slot || typeof CSSTransition !== "function" || dur <= 0) {
        const timer = window.setTimeout(clear, 0);
        cleanups.set(id, () => window.clearTimeout(timer));
        continue;
      }
      const onDone = (event: TransitionEvent) => {
        if (event.target === slot && event.propertyName === "opacity") clear();
      };
      slot.addEventListener("transitionend", onDone);
      slot.addEventListener("transitioncancel", onDone);
      const fallback = window.setTimeout(clear, dur + 80);
      cleanups.set(id, () => {
        slot.removeEventListener("transitionend", onDone);
        slot.removeEventListener("transitioncancel", onDone);
        window.clearTimeout(fallback);
      });
    }
  }, [lingeringSessionIds, activeSessionId]);
  useEffect(
    () => () => {
      for (const stop of lingeringCleanupsRef.current.values()) stop();
      lingeringCleanupsRef.current.clear();
    },
    [],
  );
  const pages = selectMountedPages(
    visibleCandidates,
    layout,
    current?.id ?? null,
    MAX_MOUNTED_SESSIONS,
    lingeringSessionIds,
    layered,
  );
  // The page there when the area opens is built with it; one opened later, after its slot.
  const opened = useRef(false);
  const drawn = routes.kept.length + pages.length > 0;
  useEffect(() => {
    if (drawn) opened.current = true;
  }, [drawn]);
  return (
    <main
      ref={mainRef}
      id={PAGE_MAIN_ID}
      // The shell's skip link lands here; a container that holds focus, not a stop in the Tab order.
      tabIndex={-1}
      data-page-viewport
      {...appDrop.events}
      className={`relative isolate min-h-0 min-w-0 flex-1 overflow-hidden outline-none ${appDrop.draggingId ? "[&_iframe]:pointer-events-none" : ""}`}
    >
      {/* The slots come and go between two boxes that never do. A slot that became or stopped being
          the first or the last child would have its whole page styled again (`:first-child`,
          `:last-child`), in the very frame that answers the click. */}
      <div hidden />
      {routes.kept.map((route) => (
        <PageSlot
          key={JSON.stringify(["route", workspace.accountScope, route.path])}
          id={`route:${route.path}`}
          route={{ shown: route.path === routePath, still: route.path === openedOn }}
          atOnce={!opened.current}
        >
          <ErrorBoundary fallback={(error) => <RescuePanel error={error} />}>
            <PageRoute
              path={route.path === routePath ? here : route.path}
              active={route.path === routePath}
              location={location}
              renderRoute={renderRoute}
            />
          </ErrorBoundary>
        </PageSlot>
      ))}
      {pages.map((page) => (
        <PageSlot
          key={JSON.stringify([
            page.kind === "system" ? workspace.accountScope : workspace.scope,
            page.id,
          ])}
          id={page.id}
          atOnce={!opened.current}
        >
          {/* Keyed on its reloads: a reload mounts the page afresh in the slot it keeps. */}
          <ErrorBoundary
            key={reloads.get(page.id) ?? 0}
            fallback={(error) => <RescuePanel error={error} />}
          >
            <PageBody
              page={page}
              active={page.path === here || page.id === current?.id}
              location={location}
              renderRoute={renderRoute}
            />
          </ErrorBoundary>
        </PageSlot>
      ))}
      {layers}
      {appDrop.indicator}
      {ballShown && lastExit.current && (
        <div
          ref={ballBox}
          inert={!exitFullScreen}
          // Leaving, the ball fades where it stands: the page resizing under it does not slide it.
          className={`pointer-events-none absolute inset-0 ${exitFullScreen ? "" : "[&_*]:transition-none!"}`}
        >
          <WorkbenchExitBall label={S.workbenches.exitFullPageButton} onExit={lastExit.current} />
        </div>
      )}
      <div hidden />
    </main>
  );
}
