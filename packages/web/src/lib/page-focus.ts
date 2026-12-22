import { createContext, useContext, type RefObject } from "react";

/** The visible page that owns the window's commands, title and conversation tools. */
export const PaneFocus = createContext(true);
export const usePaneFocus = () => useContext(PaneFocus);

/**
 * How many times this page has come to the front (0 outside the page workspace). A page brought
 * back while its leave fade still runs never hid, so its `<Activity>` replays no effects; an
 * effect that keys on this still sees the arrival (composer-autofocus.ts).
 */
export const PageArrival = createContext(0);
export const usePageArrival = () => useContext(PageArrival);

/**
 * Whether the page is on screen and has been told so (page-slot.tsx). A ref: it changes with the
 * click, before the page renders for it, and is what a store about the page on screen asks before
 * it has a page drawn again (the dock's `useDockVersion`).
 */
export const PagePresence = createContext<RefObject<boolean> | null>(null);

export const PageIdentity = createContext<import("./page-layout").OpenPage | undefined>(undefined);
