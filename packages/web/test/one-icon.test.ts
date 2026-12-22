/**
 * One thing has one icon (packages/kit/DESIGN.md, Iconography): an app, a tool of the dock and a
 * plugin are drawn by their full-colour icon wherever they are named, in lists, menus, tabs and
 * cards alike, and a plugin without a drawing of its own gets one fallback, the same everywhere.
 *
 * Three components draw them, all over the kit's `AppIcon`: `PluginIcon` (a plugin), `ToolIcon` (a
 * dock tool) and `TileIcon` (an app of the App Center). What this guard holds is the way around
 * them, read from the real JSX with the TypeScript parser:
 *
 * - A puzzle piece never stands for one plugin: it is the sign for plugins as a kind (a nav entry,
 *   an empty list, a count). A file that draws it is listed below with what it stands for there.
 * - A plugin's or an app's own pictures (`colorIcon`) are read by the components that draw them
 *   and by the code that carries them, never drawn elsewhere.
 * - The dock draws a panel's `icon` (its line glyph) through `ToolIcon` alone, so a tool that has
 *   a drawing cannot be shown by its glyph.
 * - `AppIcon` itself is used by those components and by the few files listed, each for a thing
 *   that is none of the three.
 *
 * What each place then draws is held by the suites that render it: the Agent's plugins
 * (agent-plugin-icons.test.ts), the dock (library/session dock-start-page.test.ts), Settings
 * (library/setting plugin-icons.test.ts) and the market (library/plugin plugin-cover.test.ts).
 */
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { expectEveryRootScanned, isAppFile, scanSources } from "./helpers/roots";

const SCAN = scanSources([".ts", ".tsx"]);
const FILES = SCAN.files.filter((file) => isAppFile(file) && !/\/test\//.test(file.id));

/** Where the puzzle piece stands for plugins as a kind. */
const PUZZLE_AS_A_KIND: Readonly<Record<string, string>> = {
  "library/agent/src/web/agents/agent-plugins-page.tsx": "an empty plugin list",
  "library/agent/src/web/agents/agents-page.tsx": "how many plugins an Agent has",
  "library/agent/src/web/agents/system-agent-settings.tsx": "the registry names of glyphs",
  "library/setting/src/web/settings-kit.tsx": "the Plugins category and contributed pages",
  "library/workbench/src/web/app-center/app-icon-of.tsx": "the registry names of glyphs",
  "packages/web/src/components/ui/group-list.tsx": "the registry names of glyphs",
  "packages/web/src/web-app/sidebar/nav-icon.tsx": "the sidebar's Plugins entry",
  "plugins/backup/src/web/backup-section.tsx": "the plugins a backup holds",
  "plugins/browser-automation/src/web/pairing-dialog.tsx": "the browser's own extension",
};

/** Who reads a full-colour icon to draw it, and who only carries it to them. */
const COLOR_ICON_READERS: Readonly<Record<string, string>> = {
  "packages/web/src/components/ui/plugin-icon.tsx": "draws a plugin",
  "library/workbench/src/web/app-center/app-tile.tsx": "draws an app",
  "library/plugin/src/web/plugin-market.ts": "picks a row's pictures for PluginIcon",
  "library/plugin/src/web/plugin-marks.tsx": "picks a row's pictures for PluginIcon",
  "library/plugin/src/web/plugin-cover.tsx": "names the cover's kind",
  "library/session/src/web/session-list/main-sidebar-apps.tsx": "hands a sidebar row to TileIcon",
  "library/session/src/web/session-list/use-sidebar-apps.ts": "reads a sidebar row's app",
  "packages/web/src/api/machine-icons.ts": "re-roots a machine's icons",
  "packages/web/src/lib/workbench-shortcut.ts": "reads a workbench as a shortcut for TileIcon",
};

/** Who draws the kit's `AppIcon` directly. */
const APP_ICON_USERS: Readonly<Record<string, string>> = {
  "packages/web/src/components/ui/plugin-icon.tsx": "a plugin",
  "library/session/src/web/dock/tool-icon.tsx": "a dock tool",
  "library/workbench/src/web/app-center/app-tile.tsx": "an app",
  "library/workbench/src/web/app-center/remote-apps-folder.tsx": "the Machines app, on its folder",
  "library/organization/src/web/company/org-switcher.tsx": "an organization's mark",
  "library/agent/src/web/ai-create/ai-create-panel.tsx": "an example's idea",
  "library/session/src/web/schedules/schedule-suggestions.tsx": "a suggested schedule's idea",
  "library/model/src/web/brand-mark.tsx": "a model service's own mark, on an example's card",
};

/** The dock's one drawer of a panel's glyph. */
const TOOL_ICON = "library/session/src/web/dock/tool-icon.tsx";

interface Found {
  puzzles: string[];
  colorIcons: string[];
  appIcons: string[];
  dockGlyphs: string[];
}

function find(): Found {
  const found: Found = { puzzles: [], colorIcons: [], appIcons: [], dockGlyphs: [] };
  for (const file of FILES) {
    const text = file.text;
    if (!/PuzzleIcon|colorIcon|AppIcon|\.icon\b/.test(text)) continue;
    const source = ts.createSourceFile(
      file.id,
      text,
      ts.ScriptTarget.Latest,
      true,
      file.id.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const at = (node: ts.Node) =>
      `${file.id}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
    const visit = (node: ts.Node): void => {
      if (ts.isImportDeclaration(node)) return;
      if (ts.isIdentifier(node) && node.text === "PuzzleIcon" && !(file.id in PUZZLE_AS_A_KIND))
        found.puzzles.push(at(node));
      if (
        ts.isPropertyAccessExpression(node) &&
        node.name.text === "colorIcon" &&
        !(file.id in COLOR_ICON_READERS)
      )
        found.colorIcons.push(at(node));
      if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
        const tag = node.tagName;
        if (ts.isIdentifier(tag) && tag.text === "AppIcon" && !(file.id in APP_ICON_USERS))
          found.appIcons.push(at(node));
        if (
          file.id.startsWith("library/session/src/web/dock/") &&
          file.id !== TOOL_ICON &&
          ts.isPropertyAccessExpression(tag) &&
          tag.name.text === "icon"
        )
          found.dockGlyphs.push(at(node));
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return found;
}

describe("one icon for one thing", () => {
  const found = find();

  it("scans every root", () => {
    expectEveryRootScanned(SCAN);
  });

  it("never lets a puzzle piece stand for one plugin", () => {
    expect(found.puzzles).toEqual([]);
  });

  it("draws a plugin's or an app's pictures in one component each", () => {
    expect(found.colorIcons).toEqual([]);
    expect(found.appIcons).toEqual([]);
  });

  it("draws a dock tool through ToolIcon, never by its bare glyph", () => {
    expect(found.dockGlyphs).toEqual([]);
  });

  it("lists no file that is gone", () => {
    const ids = new Set(FILES.map((file) => file.id));
    const listed = [PUZZLE_AS_A_KIND, COLOR_ICON_READERS, APP_ICON_USERS].flatMap(Object.keys);
    expect(listed.filter((id) => !ids.has(id))).toEqual([]);
  });
});
