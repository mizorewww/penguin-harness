/**
 * Whether the app lies over the desktop window's own material (macOS vibrancy). The page's colour
 * and its muted ink are others then (the kit's theme-pack.css), so whatever holds a copy of them,
 * a page's frame or a terminal's screen, makes it again on a change.
 */
import { useSyncExternalStore } from "react";

/** On <html> while the material is there (web-app/window-material.ts). */
export const OVER_MATERIAL_ATTR = "data-vibrancy";

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: [OVER_MATERIAL_ATTR] });
  return () => observer.disconnect();
}

export function useOverMaterial(): boolean {
  return useSyncExternalStore(subscribe, () =>
    document.documentElement.hasAttribute(OVER_MATERIAL_ATTR),
  );
}
