/**
 * The page workspace's context object, its value type and the hook that reads it.
 *
 * Kept apart from the provider on purpose: this module must import nothing at runtime but
 * `react`. A context is identified by the object `createContext` returns, so every evaluation of
 * the module that calls it mints a different context. Under the dev server a module is evaluated
 * again whenever it or anything it imports is edited, and a consumer still holding the previous
 * evaluation then reads `null` from under a mounted provider. With no local runtime imports,
 * only an edit to this file can evaluate it again.
 */
import { createContext, use } from "react";
import type { SessionInfo } from "@prismshadow/penguin-server/api";
import type { OpenPage, PageLayout } from "./page-layout";

export interface SessionLocation {
  projectId: string;
  machineId: string | null;
  session?: SessionInfo;
}

export interface Workspace {
  /** Router address, including the conversation that hosts a docked directory. */
  address: string;
  scope: number;
  accountScope: number;
  layout: PageLayout;
  current: OpenPage | null;
  pageForDrag(id: string): OpenPage | undefined;
  resumeDraft(): boolean;
  /**
   * Docks a tool beside its Session. `returning` says the tool is only coming back with its
   * Session (a reload on its address), not asked for: a dock the user put away stays away.
   */
  openBesideSession(
    sessionId: string,
    page: OpenPage,
    source?: SessionLocation,
    options?: { returning?: boolean },
  ): void;
  focus(page: OpenPage): void;
  openPage(page: OpenPage): void;
  canDockRunningApp(session: OpenPage, app: OpenPage): boolean;
  dockRunningApp(session: OpenPage, app: OpenPage): void;
  close(id: string): void;
  fullScreen(page: OpenPage): void;
  /** The page occupying the full shell, with its original component still mounted. */
  exitFullScreen?: () => void;
  reorder(id: string, before: string): void;
  openAppCenterBesideSession(sessionId: string, source?: SessionLocation): void;
  openFromAppCenter(page: OpenPage, replace?: boolean): boolean;
  separate(page: OpenPage): void;
}

export const PageWorkspaceContext = createContext<Workspace | null>(null);
/**
 * The workspace as a page slot hands it to its page: the current one while the page is on screen,
 * the last it had while it rests. A context of its own, not a second provider of the one above:
 * React marks every reader of a context whose outer value changed, shadowed or not, so a kept
 * page would render again with every navigation.
 */
export const SlotWorkspaceContext = createContext<Workspace | null>(null);
export const usePageWorkspace = () => use(SlotWorkspaceContext) ?? use(PageWorkspaceContext);

/**
 * Whether a page has the whole window. A context of its own for the shell around the pages, which
 * would otherwise render, sidebar and all, for every change of address.
 */
export const FullScreenContext = createContext(false);
export const useFullScreen = () => use(FullScreenContext);

/**
 * Which apps are open, and which of them is on screen (null: none), for the sidebar. The
 * conversations have their own list, and where each app is and the arrangement (focus, order of
 * use) change with every visit, a commit after the address: none of it is the sidebar's business.
 * So a page's `id` and `kind` are current here; its address may be an older one.
 */
export const OpenAppsContext = createContext<{
  pages: readonly OpenPage[];
  currentId: string | null;
} | null>(null);
export const useOpenApps = () => use(OpenAppsContext);

/**
 * Latest mounted PageWorkspace snapshot for event-driven consumers (e.g. sidebar row context menus)
 * that only need workspace actions/layout when an interaction occurs and must not re-render every
 * row on every route or session switch.
 */
let latestWorkspace: Workspace | null = null;
export function setLatestPageWorkspace(workspace: Workspace | null): void {
  latestWorkspace = workspace;
}
export function getLatestPageWorkspace(): Workspace | null {
  return latestWorkspace;
}
