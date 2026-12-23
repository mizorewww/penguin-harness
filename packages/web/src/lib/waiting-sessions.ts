/**
 * The conversations that wait for the person: a tool call of theirs asks for an approval. Pure
 * rules. The list keeps the one account of them (`useSessions().waiting`), which the sidebar's
 * line, the phone's menu button, the new-chat page and the system notification read. Which
 * conversations count is `waitsForPerson`'s to say.
 */
import type { SessionInfo } from "@prismshadow/penguin-server/api";
import { waitsForPerson } from "./session-grouping";

const since = (s: SessionInfo) => s.waitingSince ?? s.lastActiveAt;

/**
 * Those that wait among the rows and among `waits`, the ones known to wait whether or not they have
 * a row (its row counts, then): the one that has waited longest first. The server says since when
 * each waits; one that does not say it (an older machine) goes by its last activity.
 */
export function waitingSessions(
  rows: readonly SessionInfo[],
  waits: readonly SessionInfo[] = [],
): SessionInfo[] {
  const listed = new Set(rows.map((s) => s.sessionId));
  return [...rows, ...waits.filter((s) => !listed.has(s.sessionId))]
    .filter(waitsForPerson)
    .sort((a, b) => since(a).localeCompare(since(b)) || a.sessionId.localeCompare(b.sessionId));
}

/**
 * Those waiting but for the open one. If it waits too, they start with the one after it, so that
 * opening the first again and again reaches them all.
 */
export function othersWaiting(
  waiting: readonly SessionInfo[],
  openId: string | null,
): readonly SessionInfo[] {
  const open = waiting.findIndex((s) => s.sessionId === openId);
  return open < 0 ? waiting : [...waiting.slice(open + 1), ...waiting.slice(0, open)];
}

/**
 * Says of each conversation once that it started to wait. The first list says nothing: it only
 * tells where things already stand. `null` is a list still loading (a start, another Project).
 */
export function createWaitingTracker(): { observe(ids: readonly string[] | null): string[] } {
  let known: ReadonlySet<string> | null = null;
  return {
    observe(ids) {
      const before = known;
      known = ids && new Set(ids);
      return before && ids ? ids.filter((id) => !before.has(id)) : [];
    },
  };
}
