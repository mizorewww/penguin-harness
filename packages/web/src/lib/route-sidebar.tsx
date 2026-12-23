/**
 * A route that brings its own sidebar: while the address is under it, the app's navigation column
 * (and its folded rail) show that route's sidebar instead of the app's. Settings is the one today
 * (`/settings/…`: the category list). The shell's sidebar frame, its width, fold and resize, and
 * the phone's sheet are unchanged; only what fills them swaps.
 *
 * The app's own column is kept behind the route's, so that leaving is as quick as arriving.
 *
 * The settings module registers its sidebar at boot (module setup); the sidebar module wraps its
 * column and rail with `withRouteSidebar`, which reads the location on every render.
 */
import {
  Activity,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { useLocation } from "react-router";
import { cn } from "@prismshadow/penguin-kit";
import type { SidebarColumnProps, SidebarRailProps } from "../web-app/sidebar/iface";
import { KEPT_AWAY, useKeptView } from "./kept-view";

export type { SidebarColumnProps, SidebarRailProps };

export interface RouteSidebar {
  /** Whether `pathname` is under the route. */
  match(pathname: string): boolean;
  Column: ComponentType<SidebarColumnProps>;
  Rail: ComponentType<SidebarRailProps>;
}

let routeSidebars: readonly RouteSidebar[] = [];

/** Adds a route's sidebar; returns its removal. */
export function registerRouteSidebar(entry: RouteSidebar): () => void {
  routeSidebars = [...routeSidebars, entry];
  return () => {
    routeSidebars = routeSidebars.filter((e) => e !== entry);
  };
}

/** The sidebar of the route on screen, or null where the app's own shows. */
export function useRouteSidebar(): RouteSidebar | null {
  const { pathname } = useLocation();
  return routeSidebars.find((entry) => entry.match(pathname)) ?? null;
}

const COLUMN = "flex min-h-0 min-w-0 flex-1 flex-col";

/**
 * The app's own column while a route's has its place: behind it, with its boxes and its scroll
 * position (kept-view.ts), and with its effects off. It is built when it is first shown, and what it
 * is given meanwhile waits until it is shown again.
 */
function Kept({ away, children }: { away: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [met, setMet] = useState(!away);
  if (!away && !met) setMet(true);
  useKeptView(ref, away);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (away && active instanceof HTMLElement && ref.current?.contains(active)) active.blur();
  }, [away]);
  const last = useRef(children);
  if (!away) last.current = children;
  return (
    <div
      ref={ref}
      data-column-away={away ? "" : undefined}
      aria-hidden={away ? true : undefined}
      className={cn(COLUMN, away && "absolute inset-0", away && KEPT_AWAY)}
    >
      {met && <Activity mode={away ? "hidden" : "visible"}>{last.current}</Activity>}
    </div>
  );
}

/**
 * The app's column or rail, or the route's in its place. The app's stays behind it, so leaving the
 * route shows the conversations as they were instead of building the list in the frame that leaves.
 */
export function withRouteSidebar<P extends SidebarColumnProps | SidebarRailProps>(
  Own: ComponentType<P>,
  slot: "Column" | "Rail",
): ComponentType<P> {
  function RouteAwareSidebar(props: P) {
    const Route = useRouteSidebar()?.[slot] as ComponentType<P> | undefined;
    return (
      <div className={cn("relative", COLUMN)}>
        <Kept away={Route !== undefined}>
          <Own {...props} />
        </Kept>
        {Route !== undefined && <Route {...props} />}
        {/* Kept's box is never the last child, whichever column shows: becoming one, or no longer
            being one, has every row in it styled again (`:last-child`). */}
        <div hidden />
      </div>
    );
  }
  return RouteAwareSidebar;
}
