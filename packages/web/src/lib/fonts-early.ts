/**
 * Two fonts made ready once the app's first picture stands and the page has nothing to do, so that
 * no press waits for them.
 *
 * - The font of code. The browser fetches a font only when a text wants it, so without this the
 *   first conversation with code stands in one of the system's fonts for a frame or two, and its
 *   lines change their height as the font arrives.
 * - On a Mac, the system's own font. It draws the signs of the keys (⌫ in a menu), which the app's
 *   fonts don't have, and opening it takes 5 ms or more: of the frame that shows the first menu.
 */
import { useEffect } from "react";
import { currentPlatform } from "./shortcuts/platform";

function fetchCodeFont(): void {
  const names = getComputedStyle(document.documentElement).getPropertyValue("--ui-font-mono");
  // The first one draws the code. The others would be fetched as well, the one for Chinese too.
  const first = names.split(",")[0]?.trim();
  // A font that can't be had is no fault here: the text says so by its looks, as without this.
  if (first) document.fonts?.load(`1em ${first}`).catch(() => undefined);
}

function openSystemFont(): void {
  if (currentPlatform() !== "mac") return;
  const canvas = document.createElement("canvas").getContext("2d");
  if (!canvas) return;
  // Measured in the fonts and the size a menu has: the browser keeps what it found for each size.
  canvas.font = `12px ${getComputedStyle(document.body).fontFamily}`;
  canvas.measureText("⌫");
}

/** Runs `work` when the page has nothing to do. Returns the way to call it off. */
function whenIdle(work: () => void): () => void {
  if (typeof requestIdleCallback !== "function") {
    const later = setTimeout(work, 1000);
    return () => clearTimeout(later);
  }
  const idle = requestIdleCallback(work);
  return () => cancelIdleCallback(idle);
}

export function useFontsEarly(): void {
  useEffect(() => {
    const off = [whenIdle(fetchCodeFont), whenIdle(openSystemFont)];
    return () => off.forEach((stop) => stop());
  }, []);
}
