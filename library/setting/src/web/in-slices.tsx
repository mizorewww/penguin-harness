/**
 * A page of cards, drawn in slices: the first `first` with the page, so that the click is answered
 * with them, and each of the others in a frame of its own after it, below what is already there.
 * Drawing a long category at once held the page's entrance back for two frames and more.
 */
import { Children, startTransition, useEffect, useState, type ReactNode } from "react";

export function InSlices({ first, children }: { first: number; children: ReactNode }) {
  const cards = Children.toArray(children);
  const [drawn, setDrawn] = useState(first);
  const whole = drawn >= cards.length;
  useEffect(() => {
    if (whole) return;
    const next = () => startTransition(() => setDrawn((n) => n + 1));
    const frame = requestAnimationFrame(next);
    // A window in the background draws no frame.
    const late = setTimeout(next, 100);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(late);
    };
  }, [drawn, whole]);
  return <>{whole ? cards : cards.slice(0, drawn)}</>;
}
