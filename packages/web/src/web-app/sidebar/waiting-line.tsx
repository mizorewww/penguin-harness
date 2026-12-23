/**
 * Which conversation waits for the person, where a glance finds it: a row between the sidebar's
 * list and its foot, while a conversation other than the open one asks for an approval. It names
 * the one that has waited longest and says how many wait; a click opens it, and the row goes on to
 * the next or goes. It takes its height from the list, whose rows and the account's row stay where
 * they are, and never acts on a press that was meant for what stood there before. Folded, the foot's
 * three icons stand where it was (account-footer.tsx) and stay there: its hourglass comes over them,
 * into the room the list gave, the words in the hint. On a phone the menu button wears it too
 * (PhoneTopBar).
 */
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { SessionInfo } from "@prismshadow/penguin-server/api";
import { cn, Fold, FoldContent, SidebarMenuButton } from "@prismshadow/penguin-kit";
import { HourglassIcon } from "kubai-icons-react/line";
import { S } from "../../lib/strings";
import { useSessions } from "../../state/sessions";
import { useOpenWaiting, useWaitingSessions } from "../../state/use-waiting-sessions";
import { OpenOnly, RailOnly, RowFill, RowIcon, SIDEBAR_ROW } from "./fold-row";
import { ControlIcon } from "./nav-icon";

const titleOf = (session: SessionInfo) => session.title ?? S.chat.defaultSessionTitle;

/** The whole line in words: the title, that it waits, and how many do. */
export const waitingWords = (waiting: readonly SessionInfo[]): string | null =>
  waiting[0] === undefined ? null : S.nav.waiting(titleOf(waiting[0]), waiting.length);

/** The hourglass a waiting conversation's own row wears, in the same tone (main-session-row.tsx). */
export const WaitingIcon = () => (
  <ControlIcon
    icon={HourglassIcon}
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

/**
 * Keeps the list's rows where they are as the line goes. The list grows by the line's height, and
 * one scrolled to its end would slide down by as much: it gets that much room under its last row
 * instead, for as long as it is scrolled into it.
 */
function useStillList(place: RefObject<HTMLElement | null>, open: boolean) {
  const height = useRef(0);
  useLayoutEffect(() => {
    const line = place.current!;
    const list = line.previousElementSibling?.querySelector<HTMLElement>(
      '[data-slot="sidebar-content"]',
    );
    if (!list) return;
    if (open) height.current = line.querySelector<HTMLElement>("[data-line]")!.offsetHeight;
    const setRoom = (px: number) => list.style.setProperty("--list-room", `${px}px`);
    const room = () => Number.parseFloat(list.style.getPropertyValue("--list-room")) || 0;
    // Before anything reads the layout: a list measured without the room has slid already.
    if (!open && height.current > 0) setRoom(height.current);
    const settle = () => {
      if (room() === 0) return;
      const full = list.clientHeight + (open ? 0 : line.offsetHeight);
      const used = list.scrollTop + full - (list.scrollHeight - room());
      setRoom(Math.min(room(), Math.max(0, Math.ceil(used))));
    };
    if (!open) settle();
    list.addEventListener("scroll", settle, { passive: true });
    return () => list.removeEventListener("scroll", settle);
  }, [place, open]);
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
  const open = !gone || over;
  const place = useRef<HTMLDivElement>(null);
  useStillList(place, open);
  const text = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  const measure = () => {
    const [title, words] = text.current!.children as HTMLCollectionOf<HTMLElement>;
    setCut(title!.scrollWidth > title!.clientWidth + 1 || words!.offsetTop > title!.offsetTop + 4);
  };
  const words = waitingWords(last.current) ?? "";
  const row = {
    size: "compact",
    "aria-label": words,
    className: cn(SIDEBAR_ROW, FILL),
    onClick: () => {
      if (openShown()) onNavigate?.();
    },
  } as const;
  const fading = {
    inert: gone,
    className: cn("transition-opacity duration-(--duration-state)", gone && "opacity-0"),
  };
  return (
    <Fold
      ref={place}
      data-slot="waiting-place"
      open={open}
      className="relative shrink-0"
      onPointerEnter={() => setOver(true)}
      onPointerLeave={() => setOver(false)}
    >
      <FoldContent>
        {first !== undefined && (
          <OpenOnly data-line="" className="px-2 pt-1">
            <div {...fading}>
              <SidebarMenuButton
                {...row}
                data-slot="waiting-line"
                title={cut ? words : undefined}
                onPointerEnter={measure}
                onFocus={measure}
              >
                <RowFill icon={<WaitingIcon />}>
                  {/* The title gives way to the words, down to a few letters; with less room than
                      that the words go, wrapped out of sight, and the hint says the whole sentence.
                      Not selectable: a click that opens nothing would leave a caret in the title,
                      and the browser then drops its "…". */}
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
                    <span className="shrink-0 ps-2 text-xs font-medium tabular-nums">
                      {last.current.length}
                    </span>
                  )}
                </RowFill>
              </SidebarMenuButton>
            </div>
          </OpenOnly>
        )}
      </FoldContent>
      {first !== undefined && (
        <RailOnly
          className={cn("absolute inset-x-2 bottom-(--rail-foot)", !open && "pointer-events-none")}
        >
          <div {...fading}>
            <SidebarMenuButton {...row} data-slot="waiting-rail" tooltip={words}>
              <RowIcon>
                <WaitingIcon />
              </RowIcon>
            </SidebarMenuButton>
          </div>
        </RailOnly>
      )}
    </Fold>
  );
}

/**
 * Tells a screen reader once, politely, that another conversation started to wait, for as long as it
 * does. It is always there, so that a phone's closed sheet neither silences nor repeats it.
 */
export function WaitingStatus() {
  const { waiting } = useSessions();
  const others = useWaitingSessions();
  const told = useRef<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState<{ id: string; words: string } | null>(null);
  useEffect(() => {
    const fresh = others.filter((s) => !told.current.has(s.sessionId));
    // The open one counts as told: its own card says it (and still does as the reader leaves it).
    told.current = new Set(waiting.map((s) => s.sessionId));
    const [first] = fresh;
    if (first)
      setSaid({ id: first.sessionId, words: S.nav.waiting(titleOf(first), others.length) });
    else setSaid((now) => (now && others.some((s) => s.sessionId === now.id) ? now : null));
  }, [waiting, others]);
  return (
    <span role="status" className="sr-only">
      {said?.words}
    </span>
  );
}
