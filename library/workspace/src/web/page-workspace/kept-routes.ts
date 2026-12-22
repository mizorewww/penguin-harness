/**
 * The pages outside the workspace layout (Agents, an Agent, Settings and its categories) that
 * `PageArea` keeps mounted: the one on screen and the last few left, so going back to one shows
 * it as it was instead of building it again. They wait hidden like every page slot, with their
 * effects off, and read again when they come back.
 */
export interface KeptRoute {
  path: string;
  /** Grows with each visit; the lowest goes first. */
  used: number;
}

/** The one on screen and the three before it. */
export const MAX_KEPT_ROUTES = 4;

/** `kept` once `path` is on screen. The order never changes, so no slot is moved in the page. */
export function visitRoute(
  kept: readonly KeptRoute[],
  path: string,
  max: number = MAX_KEPT_ROUTES,
): readonly KeptRoute[] {
  const last = kept.reduce((most, route) => Math.max(most, route.used), 0);
  const known = kept.find((route) => route.path === path);
  if (known !== undefined && known.used === last) return kept;
  const next =
    known === undefined
      ? [...kept, { path, used: last + 1 }]
      : kept.map((route) => (route === known ? { path, used: last + 1 } : route));
  if (next.length <= max) return next;
  const oldest = next.reduce((least, route) => (route.used < least.used ? route : least));
  return next.filter((route) => route !== oldest);
}

/** `kept` without the page at `path`: one that only passed on to another, or left with a dialog. */
export function dropRoute(kept: readonly KeptRoute[], path: string): readonly KeptRoute[] {
  return kept.some((route) => route.path === path)
    ? kept.filter((route) => route.path !== path)
    : kept;
}
