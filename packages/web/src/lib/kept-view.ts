/**
 * A view that stays behind another with its boxes: the page a reader left (page-slot.tsx) and the
 * app's navigation column while a route brings its own (route-sidebar.tsx). `<Activity>` hides its
 * contents with `display: none`, which throws their styles and their layout away, so going back
 * made all of a long conversation anew in the frame that answers the click. Skipped instead
 * (`content-visibility: hidden`), it costs no style, layout or paint while it is away, and comes
 * back with what it had.
 *
 * Such a view is never `inert`, `invisible` or closed to the pointer as well: every element in it
 * inherits each of these, and would be styled again on the way back. Skipped contents take no
 * press, no focus and have no place in the accessibility tree.
 */
import { useLayoutEffect, type RefObject } from "react";

/** The view's own classes while it is away; without support it is hidden the plain way. */
export const KEPT_AWAY =
  "[content-visibility:hidden] not-supports-[content-visibility:hidden]:invisible";

/**
 * Takes back the `display: none` an `<Activity>` writes on what it hides, now and each time a
 * change inside writes it again. React sets each box's own `display` when it shows them.
 */
function useKeptBoxes(ref: RefObject<HTMLElement | null>, away: boolean): void {
  useLayoutEffect(() => {
    const view = ref.current;
    if (!away || view === null || typeof MutationObserver === "undefined") return;
    if (typeof CSS === "undefined" || !CSS.supports?.("content-visibility", "hidden")) return;
    const keep = () => {
      for (const box of view.children) {
        if (box instanceof HTMLElement) box.style.removeProperty("display");
      }
    };
    keep();
    const observer = new MutationObserver(keep);
    observer.observe(view, { childList: true, subtree: true, attributeFilter: ["style"] });
    return () => observer.disconnect();
  }, [ref, away]);
}

/**
 * Pauses what moves in the view while it is away. Skipped contents still run their animations: one
 * spinner left turning has the main thread draw 120 frames a second for a page nobody sees. No rule
 * can stop them, since no style reaches skipped contents. What follows a scroller stands still on
 * its own.
 */
function useStillness(ref: RefObject<HTMLElement | null>, away: boolean): void {
  useLayoutEffect(() => {
    if (!away) return;
    const paused: Animation[] = [];
    // In a frame, which works out the styles this asks for in any case.
    const frame = requestAnimationFrame(() => {
      const view = ref.current;
      if (typeof view?.getAnimations !== "function") return;
      for (const animation of view.getAnimations({ subtree: true })) {
        if (animation.playState !== "running" || animation.timeline !== document.timeline) continue;
        if ((animation.effect as KeyframeEffect | null)?.target === view) continue;
        animation.pause();
        paused.push(animation);
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      for (const animation of paused) if (animation.playState === "paused") animation.play();
    };
  }, [ref, away]);
}

/** Keeps the view at `ref` as it is while it is `away`; the view wears {@link KEPT_AWAY} then. */
export function useKeptView(ref: RefObject<HTMLElement | null>, away: boolean): void {
  useKeptBoxes(ref, away);
  useStillness(ref, away);
}
