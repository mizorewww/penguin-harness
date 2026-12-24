import {
  cloneElement,
  memo,
  type ComponentProps,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { Link } from "react-router";
import {
  ContextMenuTrigger,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  cn,
} from "@prismshadow/penguin-kit";
import { navChildKeysFor, navKeysFor } from "../../lib/nav-pages";

import { APP_CENTER_PATH } from "../../lib/app-center-path";
import { isPlainClick } from "../../lib/shortcuts/plain-click";
import { pageTitle } from "../index";
import { isCurrentPath } from "./router-link";
import { SIDEBAR_ROW, RowFill, useSidebarFolded } from "./fold-row";
import { CornerDot } from "../../components/ui/corner-mark";
import { noteLabel, type NavNote } from "../../lib/nav-note";
import { saysTheSame } from "../../lib/keep-rows";
import { openPalette } from "../../lib/palette/palette-store";
import { S } from "../../lib/strings";
import { ControlIcon, DestinationIcon, pageApp } from "./nav-icon";
import { CommandKbd } from "../../components/ui/chord-kbd";
import { isDesktopShellWindow, opensInOwnWindow } from "../../lib/account-menu";
import { ROW_MENU_MARK, RowContextMenu, pageMenu } from "../../components/ui/session-row-menu";
import { DRAFT_SESSION_ID, type MainSidebarState } from "@prismshadow/penguin-library-session/web";
import { SearchIcon, SquarePenIcon } from "kubai-icons-react/line";

/** The New chat page. */
const DRAFT_PATH = `/chat/${DRAFT_SESSION_ID}`;

/** One page entry as the nav draws it, in either mode. */
interface NavEntryView {
  key: string;
  /** Where the row leads — null for a row with nowhere to lead, which renders disabled. */
  to: string | null;
  label: string;
  /** The page's icon, a registry name the sidebar draws in Kubai (nav-icon.tsx). */
  icon: string | undefined;
  /** The app id whose drawing the row wears instead of `icon`, for a page that has one. */
  app?: string | undefined;
  /**
   * The rows this entry carries below it (a page's `parent`), drawn indented under it. The folded
   * sidebar draws entries only, and lights the parent while a child is open.
   */
  children?: readonly NavEntryView[];
  /** What waits behind it. */
  note?: NavNote | null;
}

/**
 * A page entry's row. It reads the fold itself, for what is lit and what the hint says in each
 * state, so that folding renders these rows and not the column around them.
 */
function NavRow({
  to,
  active,
  activeFolded,
  hint,
  className,
  ...props
}: Omit<ComponentProps<typeof SidebarMenuButton>, "isActive" | "tooltip" | "render"> & {
  to: string;
  active: boolean;
  activeFolded: boolean;
  hint: (folded: boolean) => ComponentProps<typeof SidebarMenuButton>["tooltip"];
}) {
  const folded = useSidebarFolded();
  const lit = folded ? activeFolded : active;
  return (
    <SidebarMenuButton
      size="compact"
      className={cn(SIDEBAR_ROW, ROW_MENU_MARK, className)}
      isActive={lit}
      render={<Link to={to} aria-current={lit ? "page" : undefined} />}
      tooltip={hint(folded)}
      {...props}
    />
  );
}

/**
 * The nav as the sidebar draws it. `onSystemApp`: the page on screen is a system app or lies under
 * one (lib/system-apps.ts), where the App Center's row is lit, since that is where those open.
 * `appRowLit`: an app's own row in the Apps list is the current page (an app window is open under
 * `/apps?app=…`, or a system app is on screen), so the App Center's row is not: it is lit only
 * while its grid is what shows. `inPanel`: a conversation is on screen, and the page of the address, if it is another,
 * is in its panel: no page's row is lit then, since the conversation's is.
 */
export function createMainSidebarNavigation(
  scope: MainSidebarState,
  { onSystemApp = false, appRowLit = false, inPanel = false } = {},
) {
  const { location, locale, user, slotBadges, modeStates, currentMode, notes, navPages } = scope;

  /** The pages each entry carries below it (lib/nav-pages.ts), by the entry's key. */
  const childKeys = navChildKeysFor(navPages, user?.isAdmin === true);
  /** A development-mode page as the nav draws it; nothing for a key with no page. */
  const devNavRow = (key: string): NavEntryView[] => {
    const page = navPages.find((page) => page.key === key);
    if (page === undefined) return [];
    // A page names itself in the interface's language (PageData.title / titleZh).
    return [
      {
        key,
        to: page.path,
        label: pageTitle(page, locale),
        icon: page.icon ?? key,
        app: pageApp(key),
      },
    ];
  };

  /**
   * The nav's page entries in the current mode, in order. Development mode: the main nav's pages
   * minus the entries this user's role cannot reach (Agents and the App Center), each with the
   * pages under it; New chat heads them in the fixed block (main-frame.tsx). A contributed mode:
   * its own rows (company mode: the organization's six pages and the company-mode pages plugins
   * add — channels are not among them, they are the list below).
   */
  const navEntries: NavEntryView[] =
    currentMode >= 0
      ? modeStates[currentMode]!.navItems.map((item) => ({
          key: item.key,
          to: item.to,
          label: item.label,
          icon: item.icon,
          children: item.children?.map((child) => ({
            key: child.key,
            to: child.to,
            label: child.label,
            icon: child.icon,
          })),
        }))
      : navKeysFor(navPages, user?.isAdmin === true).flatMap((key) =>
          devNavRow(key).map((entry) => ({
            ...entry,
            children: (childKeys.get(key) ?? []).flatMap(devNavRow),
          })),
        );

  /** What the fixed rows show: plain data, for `saysTheSame` to compare. */
  const nav: NavShown = {
    entries: navEntries.map((entry) => ({
      ...entry,
      note: currentMode < 0 ? (notes.get(entry.key) ?? null) : null,
    })),
    pathname: location.pathname,
    pendingNavPath: scope.pendingNavPath,
    inPanel,
    onSystemApp,
    appRowLit,
    inCompany: scope.inCompany,
    draftOpen: scope.activeSessionId === DRAFT_SESSION_ID,
    inSheet: scope.onNavigate !== undefined,
    sessionVia: scope.sessionVia,
  };

  /**
   * The column's foot (account-footer.tsx): the account's row. A note a plugin contributed for
   * the account is named on it (hint and accessible name). Only what stays the same between two
   * renders goes to it, or it renders with each of them.
   */
  const footer = { note: notes.get("account")?.text ?? null, badges: slotBadges };
  return {
    ...scope,
    nav,
    footer,
  };
}
export type MainSidebarView = ReturnType<typeof createMainSidebarNavigation>;

/** The fixed rows as they are to be drawn: the entries, and what says which of them is lit. */
interface NavShown {
  entries: readonly NavEntryView[];
  pathname: string;
  pendingNavPath: string | null;
  inPanel: boolean;
  onSystemApp: boolean;
  appRowLit: boolean;
  inCompany: boolean;
  /** The New chat page is on screen. */
  draftOpen: boolean;
  /** In the phone's sheet, which has the search as a row of its own. */
  inSheet: boolean;
  sessionVia: MainSidebarState["sessionVia"];
}

/**
 * The fixed rows of the sidebar. The column renders with every change of the conversations, and
 * these show none of them: they are drawn again when what they show has changed, and a press asks
 * for the column as it is by then (`latest`).
 */
export const SidebarNav = memo(
  function SidebarNav({
    shown,
    latest,
  }: {
    shown: NavShown;
    latest: MainSidebarState["latestRef"];
  }) {
    const {
      entries,
      pathname,
      pendingNavPath,
      inPanel,
      onSystemApp,
      appRowLit,
      inCompany,
      draftOpen,
      inSheet,
      sessionVia,
    } = shown;
    const isCurrent = (to: string) => !inPanel && isCurrentPath(to, pathname);

    /**
     * A page's row and its right-click menu. In a browser the row is a link and keeps the browser's
     * own menu for one; the desktop window has none, and gets the app's where it can open the page.
     */
    const ownMenu = (to: string) =>
      isDesktopShellWindow({ sessionVia }) && opensInOwnWindow(to, { sessionVia });
    const pageTrigger = (to: string, button: ReactElement) =>
      ownMenu(to) ? <ContextMenuTrigger render={button} /> : button;
    const withPageMenu = (key: string, to: string, row: ReactElement) =>
      ownMenu(to) ? (
        <RowContextMenu key={key} getItems={() => pageMenu(to)}>
          {row}
        </RowContextMenu>
      ) : (
        cloneElement(row, { key })
      );

    /**
     * One page entry: the column's nav row, bound to its route and its badge trail. In development
     * mode two entries sit on badge trails — Agents (an outdated kernel, fixed on the Agent settings
     * page two clicks down) and the App Center, whose one count covers the system apps' trails
     * (Plugins, Models and the Cost Center, each cleared on its page; lib/system-app-notes.ts) and
     * whose hint joins their sentences. Open, the row ends with the count and its word where there is
     * room for them after the name, and the hint says what they are; folded, a dot is on the icon's
     * corner and the hint names the row too. The accessible name keeps the label as its prefix.
     *
     * A row with nowhere to go (company mode before there is an organization) keeps its place and
     * its glyph, muted, with nothing to click or tab to.
     */
    const renderNavEntry = ({ key, to, label, icon, app, children, note = null }: NavEntryView) => {
      if (to === null) {
        return (
          <SidebarMenuItem key={key}>
            <SidebarMenuButton size="compact" className={SIDEBAR_ROW} tooltip={label} disabled>
              <RowFill icon={<DestinationIcon name={icon} />}>
                <span>{label}</span>
              </RowFill>
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      }
      const current =
        pendingNavPath !== null
          ? pendingNavPath === to
          : isCurrent(to) || (to === APP_CENTER_PATH && onSystemApp && !inPanel);
      // An app's own row is lit in its place. Folded, the entry's children are gone, and it stands for
      // them.
      const ownRowLit = pendingNavPath === null && to === APP_CENTER_PATH && appRowLit;
      const childOpen = (children ?? []).some((child) => child.to !== null && isCurrent(child.to));
      const handleNavClick = (e: ReactMouseEvent<HTMLElement>) => {
        if (!e.defaultPrevented && isPlainClick(e) && to !== pathname) {
          e.preventDefault();
          latest.current.openNavPath(to);
        }
        // Closes the mobile drawer; the deferred navigation must not skip it.
        latest.current.onNavigate?.();
      };
      const name = note !== null ? `${label} · ${note.text}` : label;
      return withPageMenu(
        key,
        to,
        <SidebarMenuItem>
          {cloneElement(
            pageTrigger(
              to,
              <NavRow
                to={to}
                active={current && !ownRowLit}
                activeFolded={(current && !ownRowLit) || childOpen}
                onClick={handleNavClick}
                {...(note !== null ? { "aria-label": name } : {})}
                // The sentence is not on screen beside the label: the hint shows it.
                hint={(folded) =>
                  note !== null ? { hidden: false, children: folded ? name : note.text } : label
                }
              />,
            ),
            undefined,
            <RowFill
              icon={
                <>
                  <DestinationIcon name={icon} app={app} />
                  {note !== null && (
                    <span data-only="rail" className="absolute inset-0">
                      <CornerDot row />
                    </span>
                  )}
                </>
              }
            >
              {/* One line of what wraps: a count that has no room beside the name drops off it. In the
                row, not a `SidebarMenuBadge` over it, for which the row would keep room. */}
              <span className="flex h-[1lh] min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2 overflow-hidden">
                <span className="max-w-full truncate">{label}</span>
                {note !== null && (
                  <span aria-hidden data-nav-count className="text-xs font-medium tabular-nums">
                    {noteLabel(note)}
                  </span>
                )}
              </span>
            </RowFill>,
          )}
          {children !== undefined && children.length > 0 && (
            /* A child is a plain indented row under its parent, the open sidebar's alone. */
            <SidebarMenuSub data-only="open">
              {children.map((child) => {
                if (child.to === null)
                  return (
                    <SidebarMenuSubItem key={child.key}>
                      <SidebarMenuSubButton aria-disabled>
                        <span>{child.label}</span>
                      </SidebarMenuSubButton>
                    </SidebarMenuSubItem>
                  );
                const childActive = isCurrent(child.to);
                return withPageMenu(
                  child.key,
                  child.to,
                  <SidebarMenuSubItem>
                    {cloneElement(
                      pageTrigger(
                        child.to,
                        <SidebarMenuSubButton
                          isActive={childActive}
                          render={
                            <Link to={child.to} aria-current={childActive ? "page" : undefined} />
                          }
                          onClick={() => latest.current.onNavigate?.()}
                        />,
                      ),
                      undefined,
                      <span>{child.label}</span>,
                    )}
                  </SidebarMenuSubItem>,
                );
              })}
            </SidebarMenuSub>
          )}
        </SidebarMenuItem>,
      );
    };

    /**
     * A control row of the nav (New chat, Search): a Kubai line icon and its name, the shortcut in
     * its hint, which is all the hint says beyond the visible name. `page` is the page it opens, for
     * its right-click menu; Search opens none, and has no menu.
     */
    const controlRow = (
      key: string,
      icon: typeof SquarePenIcon,
      label: string,
      shortcut: ReactNode,
      onClick: () => void,
      {
        active = false,
        page,
        opensWindow = false,
      }: { active?: boolean; page?: string; opensWindow?: boolean } = {},
    ) => {
      const button = (
        <SidebarMenuButton
          size="compact"
          className={cn(SIDEBAR_ROW, ROW_MENU_MARK)}
          isActive={active}
          aria-current={active ? "page" : undefined}
          aria-haspopup={opensWindow ? "dialog" : undefined}
          tooltip={{
            hidden: false,
            children: (
              <>
                {label} {shortcut}
              </>
            ),
          }}
          onClick={onClick}
        />
      );
      const content = (
        <RowFill icon={<ControlIcon icon={icon} />}>
          <span>{label}</span>
        </RowFill>
      );
      return page === undefined ? (
        <SidebarMenuItem key={key}>{cloneElement(button, undefined, content)}</SidebarMenuItem>
      ) : (
        <RowContextMenu key={key} getItems={() => pageMenu(page)}>
          <SidebarMenuItem>
            <ContextMenuTrigger render={button}>{content}</ContextMenuTrigger>
          </SidebarMenuItem>
        </RowContextMenu>
      );
    };

    /**
     * The fixed block, one `nav` that never scrolls: New chat (lit while the draft is the page on
     * screen), the main nav's pages, then Search, which opens the search palette on All. Company
     * mode's is the organization's pages.
     */
    if (inCompany && entries.length === 0) return null;
    return (
      <SidebarGroup className="pt-0.5 pb-0">
        <nav aria-label={S.nav.mainNav}>
          <SidebarMenu indicator compact>
            {!inCompany &&
              controlRow(
                "new-chat",
                SquarePenIcon,
                S.chat.newSessionMenu,
                <CommandKbd id="chat.new" />,
                () => latest.current.newChat(),
                {
                  active: draftOpen,
                  ...(opensInOwnWindow(DRAFT_PATH, { sessionVia }) ? { page: DRAFT_PATH } : {}),
                },
              )}
            {entries.map(renderNavEntry)}
            {/* From `md` up the search is a button on the window's top row (window-chrome.tsx). */}
            {!inCompany &&
              inSheet &&
              controlRow(
                "search",
                SearchIcon,
                S.nav.search,
                <CommandKbd id="search.open" />,
                () => {
                  // Opens the search palette on All; a second click leaves it open (never a toggle).
                  openPalette();
                  latest.current.onNavigate?.();
                },
                { opensWindow: true },
              )}
          </SidebarMenu>
        </nav>
      </SidebarGroup>
    );
  },
  (a, b) => a.latest === b.latest && saysTheSame(a.shown, b.shown),
);
