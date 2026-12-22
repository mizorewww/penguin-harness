/**
 * Says, while it lasts, that PenguinHarness itself cannot be reached (the server stopped,
 * restarted, or the network to it went): what happened, that the page keeps trying by itself, and,
 * once it has lasted, what to do. It is the one place that says so (lib/server-reach.ts), and goes
 * by itself; it has no close button.
 *
 * It comes and goes while somebody reads or is about to press something, so it moves nothing: a
 * card laid over the page, under the page's own header.
 */
import { useEffect, useState } from "react";
import { Notice } from "@prismshadow/penguin-ui";
import { retryServer, useServerReach } from "../lib/server-reach";
import { S } from "../lib/strings";
import { useUpdateFlow } from "../lib/use-update-flow";
import { windowBridge } from "../lib/window-bridge";

/** How long a press on Try now holds the button: a refused attempt is back within a millisecond. */
const TRYING_MS = 800;

export function ServerAwayNotice() {
  const reach = useServerReach();
  const { flow } = useUpdateFlow();
  const [trying, setTrying] = useState(false);
  useEffect(() => {
    if (!trying) return;
    const id = setTimeout(() => setTrying(false), TRYING_MS);
    return () => clearTimeout(id);
  }, [trying]);

  if (reach === "here") return null;
  const words = S.serverAway;
  return (
    <div className="relative z-window-overlay h-0 shrink-0">
      <div
        data-server-away=""
        className="absolute inset-x-4 top-14 mx-auto w-fit max-w-[calc(100%-2rem)]"
      >
        <Notice
          variant="floating"
          tone="attention"
          role="status"
          action={{
            label: trying ? words.tryingNow : words.tryNow,
            disabled: trying,
            onClick: () => {
              setTrying(true);
              retryServer();
            },
          }}
        >
          <span className="font-medium">
            {flow.kind === "restarting" ? words.restarting : words.title}
          </span>{" "}
          {reach !== "longAway"
            ? words.trying
            : windowBridge() !== null
              ? words.longDesktop
              : words.long}
        </Notice>
      </div>
    </div>
  );
}
