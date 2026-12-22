/**
 * The rows a conversation gained while its window was hidden, mounted a few at a time on the
 * return (use-session-stream.ts draws none of them until then, and hands them all over in one
 * render right after the first frame).
 *
 * A run left alone for minutes gains hundreds of rows. Mounted together they hold the window for
 * as long as they take to build and lay out, just as the person comes back to it. So the return
 * mounts the newest {@link CATCH_UP_ROWS}, where the reader following the reply looks, and each
 * frame after it mounts as many more, going back from there to the last row the window had drawn.
 * They fill in above the reader who follows the end and below the one who has scrolled up, so
 * neither is moved. The steps render as transitions: a press or a navigation goes ahead of them.
 *
 * Rows are told apart by their ids, which only grow along a conversation (an older history window
 * loaded above it counts down from there), so history prepended meanwhile changes nothing here.
 */
import { startTransition, useCallback, useEffect, useRef, useState } from "react";

/** How many rows the return, and each step after it, mounts at most. */
export const CATCH_UP_ROWS = 16;

interface Row {
  id: number;
}

/** The rows whose id is between the two, neither included. */
interface Between {
  after: number;
  before: number;
}

interface CatchUp {
  /** The page was hidden after the last render it saw. */
  away: boolean;
  /** The newest row the page has seen, every row before it mounted. */
  seen: number;
  /** The rows still to mount. */
  held: Between | null;
  /** The rows that came while the page was hidden, until every one of them is mounted. */
  missed: Between | null;
}

export interface CatchUpRows {
  /** Whether the row is mounted in a later step. */
  waits: (id: number) => boolean;
  /** Whether the row is one of them mounting now: a long reply among them catches up in steps too. */
  missed: (id: number) => boolean;
}

/** What stays held of the rows after `after` and before `before` once the newest of them mount. */
function hold(rows: readonly Row[], after: number, before: number): Between | null {
  const waiting = rows.filter((row) => row.id > after && row.id < before);
  const next = waiting[waiting.length - CATCH_UP_ROWS];
  return next !== undefined && waiting.length > CATCH_UP_ROWS ? { after, before: next.id } : null;
}

const pageHidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";

/** `rows`: the conversation's rows, oldest first. */
export function useCatchUpRows(rows: readonly Row[]): CatchUpRows {
  const newest = rows.at(-1)?.id ?? 0;
  const ref = useRef<CatchUp>({ away: false, seen: newest, held: null, missed: null });
  const [, rerender] = useState(0);
  // Read here and written by the effect after the commit: a render thrown away changes nothing.
  const { away, seen, ...was } = ref.current;
  const held = away ? hold(rows, seen, Infinity) : was.held;
  const missed = away ? { after: seen, before: newest + 1 } : was.missed;

  useEffect(() => {
    const onVisibility = () => {
      if (pageHidden()) ref.current.away = true;
      // Rows drawn while the page was still hidden: nothing else may render them on the return.
      else if (ref.current.held !== null) startTransition(() => rerender((n) => n + 1));
    };
    if (pageHidden()) ref.current.away = true;
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const now = ref.current;
    now.held = held;
    now.missed = missed;
    if (pageHidden()) return;
    now.away = false;
    if (held === null) {
      now.seen = newest;
      // A row that mounts again later (scrolled out of the window and back) is not catching up.
      now.missed = null;
      return;
    }
    const frame = requestAnimationFrame(() => {
      now.held = hold(rows, held.after, held.before);
      startTransition(() => rerender((n) => n + 1));
    });
    return () => cancelAnimationFrame(frame);
  });

  const { after: heldAfter, before: heldBefore } = held ?? { after: 0, before: 0 };
  const waits = useCallback(
    (id: number) => id > heldAfter && id < heldBefore,
    [heldAfter, heldBefore],
  );
  return {
    waits,
    missed: (id) => missed !== null && id > missed.after && id < missed.before,
  };
}
