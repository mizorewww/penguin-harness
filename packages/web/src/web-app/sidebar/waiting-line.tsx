/**
 * Which conversation waits for the person, where a glance finds it: a line under the sidebar's
 * list, over the account row, while a conversation other than the open one asks for an approval. It
 * names the one that has waited longest and says how many wait; a click opens it, and the line goes
 * on to the next or goes. It takes its height from the list, whose rows and the account row stay
 * where they are, and never acts on a press that was meant for what stood there before. The folded
 * sidebar keeps the hourglass alone, its words in the hint; on a phone the menu button wears it
 * (PhoneTopBar).
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SessionInfo } from "@prismshadow/penguin-server/api";
import {
  cn,
  Fold,
  FoldContent,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@prismshadow/penguin-kit";
import { HourglassIcon } from "kubai-icons-react/line";
import { S } from "../../lib/strings";
import { waitingSessions } from "../../lib/waiting-sessions";
import { useSessions } from "../../state/sessions";
import { useOpenWaiting, useWaitingSessions } from "../../state/use-waiting-sessions";
import { ControlIcon } from "./nav-icon";

const titleOf = (session: SessionInfo) => session.title ?? S.chat.defaultSessionTitle;

/** The whole line in words: the title, that it waits, and how many do. */
export const waitingWords = (waiting: readonly SessionInfo[]): string | null =>
  waiting[0] === undefined ? null : S.nav.waiting(titleOf(waiting[0]), waiting.length);

/** The hourglass a waiting conversation's own row wears, in the same tone (main-session-row.tsx). */
export const WaitingIcon = ({ box }: { box?: number }) => (
  <ControlIcon
    icon={HourglassIcon}
    {...(box === undefined ? {} : { box })}
    style={{ color: "color-mix(in oklab, var(--warning) 50%, var(--foreground))" }}
  />
);

const FILL = "anim-fade bg-warning/12 hover:not-data-active:bg-warning/20 active:bg-warning/25";

/** A press this soon after the line came, or went on to another, was meant for what was there. */
const SETTLE_MS = 600;

/** Opens the conversation shown, unless the press came too soon to be meant for it. */
function useOpenShown(shown: SessionInfo | undefined): () => boolean {
  const open = useOpenWaiting();
  const since = useRef(0);
  const id = shown?.sessionId;
  useLayoutEffect(() => {
    since.current = performance.now();
  }, [id]);
  return () => {
    if (shown === undefined || performance.now() - since.current < SETTLE_MS) return false;
    open(shown);
    return true;
  };
}

export function WaitingLine({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  const waiting = useWaitingSessions();
  const openShown = useOpenShown(waiting[0]);
  // While the line closes it still says what it said; under the pointer it keeps its place, empty,
  // so that a second press does not land on the list.
  const last = useRef(waiting);
  if (waiting.length > 0) last.current = waiting;
  const [first] = last.current;
  const [over, setOver] = useState(false);
  const gone = waiting.length === 0;
  const text = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  const measure = () => {
    const [title, words] = text.current!.children as HTMLCollectionOf<HTMLElement>;
    setCut(title!.scrollWidth > title!.clientWidth + 1 || words!.offsetTop > title!.offsetTop + 4);
  };
  return (
    <Fold
      data-slot="waiting-place"
      open={!gone || over}
      className="shrink-0"
      onPointerEnter={() => setOver(true)}
      onPointerLeave={() => setOver(false)}
    >
      <FoldContent>
        {first !== undefined && (
          <div
            className={cn("px-2 pt-1 transition-opacity duration-150", gone && "opacity-0")}
            inert={gone}
          >
            <SidebarMenuButton
              size="compact"
              data-slot="waiting-line"
              aria-label={waitingWords(last.current)!}
              title={cut ? waitingWords(last.current)! : undefined}
              className={FILL}
              onPointerEnter={measure}
              onFocus={measure}
              onClick={() => {
                if (openShown()) onNavigate?.();
              }}
            >
              <WaitingIcon />
              {/* The title gives way to the words, down to a few letters; with less room than that
                  the words go, wrapped out of sight, and the hint says the whole sentence. Not
                  selectable: a click that opens nothing would leave a caret in the title, and the
                  browser then drops its "…". */}
              <span
                ref={text}
                className="flex h-lh min-w-0 flex-1 select-none flex-wrap content-start items-center overflow-hidden"
              >
                <span className="min-w-0 flex-[1_1_5rem] truncate text-start">
                  {titleOf(first)}
                </span>
                <span className="ps-2 text-xs/[inherit] whitespace-nowrap text-sidebar-foreground/75">
                  {S.chat.start.waiting}
                </span>
              </span>
              {last.current.length > 1 && (
                <span className="shrink-0 text-xs font-medium tabular-nums">
                  {last.current.length}
                </span>
              )}
            </SidebarMenuButton>
          </div>
        )}
      </FoldContent>
    </Fold>
  );
}

/** The folded sidebar's: the hourglass over the footer's buttons. */
export function RailWaiting({ className }: { className?: string }) {
  const waiting = useWaitingSessions();
  const openShown = useOpenShown(waiting[0]);
  const words = waitingWords(waiting);
  if (words === null) return null;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        data-slot="waiting-line"
        aria-label={words}
        tooltip={words}
        className={cn(FILL, className)}
        onClick={openShown}
      >
        <WaitingIcon />
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/**
 * Tells a screen reader once, politely, that another conversation started to wait. It is always
 * there, so that a sidebar that folds or a phone's closed sheet neither silences nor repeats it.
 */
export function WaitingStatus() {
  const { sessions } = useSessions();
  const others = useWaitingSessions();
  const told = useRef<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState("");
  useEffect(() => {
    const fresh = others.filter((s) => !told.current.has(s.sessionId));
    // The open one counts as told: its own card says it (and still does as the reader leaves it).
    told.current = new Set(waitingSessions(sessions).map((s) => s.sessionId));
    if (fresh[0]) setSaid(S.nav.waiting(titleOf(fresh[0]), others.length));
    else if (others.length === 0) setSaid("");
  }, [sessions, others]);
  return (
    <span role="status" className="sr-only">
      {said}
    </span>
  );
}
