import type { OpenPage } from "@prismshadow/penguin-web/internal";

/**
 * How many `kind === "session"` pages stay mounted in `PageArea`: the one on screen and the last
 * three left, so going back and forth between a few conversations (or home) builds nothing.
 *
 * The cap keeps the heap and the document bounded however many conversations are visited. One past
 * it is rebuilt when reopened: its full UI state (composer draft, message-anchored scroll and
 * follow, expanded blocks, open panel, Files view) comes from the in-memory stores and its
 * transcript from its parked stream controller. A leaving one past the cap stays for its fade.
 */
export const MAX_MOUNTED_SESSIONS = 4;

export interface MountedPageLayoutSlice {
  visible: readonly string[];
  focus: string | null;
  recent: readonly string[];
}

/**
 * Selects which pages `PageArea` mounts while preserving their original order so React sibling
 * keys never reorder.
 *
 * Non-session pages (running apps, system pages, catalog, workbenches) are always retained.
 * Session pages keep every currently visible/focused session plus any `lingeringSessionId`
 * finishing its exit fade, then fill up to `maxSessions` in `layout.recent` MRU order, leaving
 * out those in `notKept`.
 */
export function selectMountedPages(
  pages: readonly OpenPage[],
  layout: MountedPageLayoutSlice,
  currentId: string | null,
  maxSessions: number = MAX_MOUNTED_SESSIONS,
  lingeringSessionIds: string | readonly string[] | ReadonlySet<string> | null = null,
  notKept: readonly string[] = [],
): OpenPage[] {
  const sessionIds = new Set<string>();
  for (const page of pages) {
    if (page.kind === "session") sessionIds.add(page.id);
  }

  const keptSessions = new Set<string>();
  for (const id of layout.visible) {
    if (sessionIds.has(id)) keptSessions.add(id);
  }
  if (currentId !== null && sessionIds.has(currentId)) keptSessions.add(currentId);
  if (layout.focus !== null && sessionIds.has(layout.focus)) keptSessions.add(layout.focus);

  for (const id of layout.recent) {
    if (keptSessions.size >= maxSessions) break;
    if (sessionIds.has(id) && !notKept.includes(id)) keptSessions.add(id);
  }

  if (keptSessions.size < maxSessions) {
    for (let i = pages.length - 1; i >= 0 && keptSessions.size < maxSessions; i -= 1) {
      const page = pages[i]!;
      if (page.kind === "session" && !notKept.includes(page.id)) keptSessions.add(page.id);
    }
  }

  // Keep outgoing sessions mounted only while each slot's SLOT_FADE exit opacity transition plays.
  if (typeof lingeringSessionIds === "string") {
    if (sessionIds.has(lingeringSessionIds)) keptSessions.add(lingeringSessionIds);
  } else if (lingeringSessionIds !== null) {
    for (const id of lingeringSessionIds) {
      if (sessionIds.has(id)) keptSessions.add(id);
    }
  }

  if (keptSessions.size === sessionIds.size) return [...pages];
  return pages.filter((page) => page.kind !== "session" || keptSessions.has(page.id));
}
