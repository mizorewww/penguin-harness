// @vitest-environment jsdom
/**
 * Who renders when the address changes (lib/page-workspace.tsx). The shell and its sidebar read the
 * workspace through contexts of their own, so opening another page draws again only what shows it:
 * - The shell asks only whether a page has the whole window (`useFullScreen`): a change of address
 *   says nothing to it.
 * - The sidebar asks which apps are open (`useOpenApps`): going from one conversation to another, or
 *   from one place in an app to another, says nothing to it, and going to an app or back is one
 *   change, not a second one when the arrangement follows.
 * - The value every page reads is the same one until something it says has changed, and its actions
 *   act on the workspace as it is now.
 */
import { createElement as h, memo } from "react";
import { afterEach, beforeEach, expect, it } from "vitest";
import * as dock from "@prismshadow/penguin-library-session/web/dock";
import { PageWorkspace } from "../src/lib/page-workspace";
import {
  useFullScreen,
  useOpenApps,
  usePageWorkspace,
  type Workspace,
} from "../src/lib/page-workspace-context";
import { ThemeProvider } from "../src/state/theme";
import { agentServer, mountAgentApp } from "./helpers/agent-app";
import { run, settle, unmountAll } from "./helpers/dom";

const renders = { shell: 0, sidebar: 0 };
const values = new Set<Workspace | null>();
let open: ReturnType<typeof useOpenApps> = null;
const Shell = memo(() => {
  useFullScreen();
  renders.shell++;
  return null;
});
const Sidebar = memo(() => {
  open = useOpenApps();
  renders.sidebar++;
  return null;
});
const Page = memo(() => {
  values.add(usePageWorkspace());
  return null;
});
const start = async () => {
  agentServer();
  const readers = [Shell, Sidebar, Page].map((Reader, key) => h(Reader, { key }));
  const router = await mountAgentApp(h("p", null, "Agent"), {
    at: "/chat/session-a",
    extra: [{ path: "/apps", element: h("p", null, "App Center") }],
    layers: [h(ThemeProvider, { key: "w", children: h(PageWorkspace, { dock }, ...readers) })],
  });
  await settle();
  const go = async (to: string) => {
    await run(() => router.navigate(to));
    await settle();
  };
  return { go, router };
};

beforeEach(() => values.clear());
afterEach(unmountAll);

it("a change of address reaches the pages, not the shell, and the sidebar only for an app", async () => {
  const { go } = await start();
  const before = { ...renders };
  await go("/chat/session-b");
  await go("/chat/session-a");
  expect(renders).toEqual(before);
  await go("/apps?app=default_agent/notes");
  expect(open?.currentId).toBe("app:default_agent/notes");
  expect(open?.pages.map((page) => page.id)).toEqual(["app:default_agent/notes"]);
  const inApp = renders.sidebar;
  await go("/apps?app=default_agent/notes&at=/second");
  expect(renders.sidebar).toBe(inApp);
  await go("/chat/session-b");
  expect(open?.currentId).toBeNull();
  await go("/apps?app=default_agent/notes");
  expect(open?.currentId).toBe("app:default_agent/notes");
  expect(renders).toEqual({ shell: before.shell, sidebar: inApp + 2 });
});

it("the workspace is one value until it changes, and an old one still acts on the present", async () => {
  const { go, router } = await start();
  const [first] = values;
  await go("/chat/session-b");
  values.clear();
  await go("/chat/session-b");
  expect(values.size).toBe(0);
  await run(() => first!.close("chat:session-b"));
  await settle();
  expect(router.state.location.pathname).toBe("/chat/session-a");
});
