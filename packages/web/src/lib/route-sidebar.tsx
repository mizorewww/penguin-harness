/**
 * A route that brings its own sidebar: while the address is under it, the app's navigation column
 * (and its folded rail) show that route's sidebar instead of the app's. Settings is the one today
 * (`/settings/…`: the category list). The shell's sidebar frame, its width, fold and resize, and
 * the phone's sheet are unchanged; only what fills them swaps.
 *
 * The settings module registers its sidebar at boot (module setup); the sidebar module wraps its
 * column and rail with `withRouteSidebar`, which reads the location on every render.
 */
import type { ComponentType } from "react";
import { useLocation } from "react-router";
import { cn } from "@prismshadow/penguin-kit";
import type { SidebarColumnProps, SidebarRailProps } from "../web-app/sidebar/iface";
import { KeptView } from "./kept-view";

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
 * The app's column or rail, or the route's in its place. The app's stays mounted behind it, so
 * leaving the route shows the Session list as it was, scroll position and all, instead of building
 * all of it in the frame that leaves.
 */
export function withRouteSidebar<P extends SidebarColumnProps | SidebarRailProps>(
  Own: ComponentType<P>,
  slot: "Column" | "Rail",
): ComponentType<P> {
  function RouteAwareSidebar(props: P) {
    const Route = useRouteSidebar()?.[slot] as ComponentType<P> | undefined;
    return (
      <div className={cn("relative isolate", COLUMN)}>
        <KeptView shown={Route === undefined} className={COLUMN}>
          <Own {...props} />
        </KeptView>
        {Route && <Route {...props} />}
        {/* The app's column is never the last child, whichever shows: becoming one had its rows
            styled again (`:last-child`) in the frame that answers the click. */}
        <div hidden />
      </div>
    );
  }
  return RouteAwareSidebar;
}
