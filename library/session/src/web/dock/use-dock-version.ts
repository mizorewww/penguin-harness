import { useContext, useRef, useSyncExternalStore } from "react";
import { PagePresence, usePageArrival } from "@prismshadow/penguin-web/internal";
import { dockVersion, subscribeDock } from "./dock-state";

/**
 * Follows the docks' arrangement, re-rendering on any change to it, for as long as the page it is
 * read in is the one on screen. The arrangement is the conversation's on screen, so a switch
 * changes it for every page: the one leaving keeps what it shows until it is gone, and the one
 * coming reads its own when it is told it has come (page-slot.tsx), once instead of twice.
 */
export function useDockVersion(): void {
  const presence = useContext(PagePresence);
  // Told it has come: read again.
  usePageArrival();
  const seen = useRef(-1);
  useSyncExternalStore(subscribeDock, () => {
    if (seen.current === -1 || presence === null || presence.current) seen.current = dockVersion();
    return seen.current;
  });
}
