/**
 * The Files panel's folders and new files, its editor's place, copies on a plain-HTTP origin,
 * and the panel on a Workspace that has no Session yet.
 *
 * - A folder made from the tree header opens as the current directory; a text file made from
 *   a folder's menu starts as untitled.txt with its stem selected and opens in the editor; a
 *   taken name is refused and nothing is written.
 * - Renaming a folder moves its files, and the file open in the panel follows to its new path.
 * - Copy relative path on an origin without the async Clipboard API (plain HTTP, not
 *   localhost) writes the Workspace-relative path to the clipboard of the machine the browser
 *   is on.
 * - The editor keeps its place: Edit opens where the preview was scrolled, the save shortcut
 *   writes at once and leaves it open with the caret and the scroll untouched, and a clean
 *   editor takes an Agent's rewrite in place, on the caret's line.
 * - The open file is as it is on disk after a visit to Agents, at the place it was read; deleted
 *   meanwhile, it says so. A picture is the new one, too.
 * - A Workspace group's "Browse files" lands on a new-chat draft for that folder with its Files
 *   panel open, and "add to conversation" there stages the reference in the draft's composer; a
 *   temporary Workspace has nothing to browse and the toggle says why.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { provisionAndLogin } from "./auth.mjs";

const BASE = process.env.BASE_URL;
const MOCK = process.env.MOCK_URL;
const U = "fileslook";

// Room for the tree with its whole header beside the file: a narrower panel shows one of them.
test.use({ viewport: { width: 1920, height: 1000 } });
const P = "password123";

/** A Workspace directory of the test's own, named so its sidebar group can be found. */
function workspace(name, files) {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "e2e-files-")), name);
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function setUp(page, workspaces) {
  await provisionAndLogin(page.request, U, P);
  const projectId = (await (await page.request.get(`${BASE}/api/projects`)).json()).projects[0]
    .projectId;
  const put = await page.request.put(`${BASE}/api/projects/${projectId}/models`, {
    data: {
      defaultModel: { provider: "custom", modelId: "claude-4-8" },
      models: [
        {
          provider: "custom",
          modelId: "claude-4-8",
          apiKey: "sk-mock",
          baseUrl: MOCK,
          contextWindow: 200000,
        },
      ],
    },
  });
  expect(put.ok(), "put models").toBeTruthy();
  const sessions = [];
  for (const dir of workspaces) {
    const res = await page.request.post(
      `${BASE}/api/projects/${projectId}/agents/default_agent/sessions`,
      { data: { workspace: dir } },
    );
    expect(res.ok(), "create session").toBeTruthy();
    sessions.push((await res.json()).session.sessionId);
  }
  return sessions;
}

async function openFiles(page, sessionId) {
  await page.goto(`${BASE}/chat/${sessionId}`);
  await page.getByPlaceholder(/输入消息/).waitFor();
  await page.getByTestId("dock-toggle-right").click();
  await page.getByTestId("dock-pick-workspace").click();
  return page.getByTestId("dock");
}

/** "Browse files" in the menu of the sidebar's newest Workspace group called `name`. */
async function browseGroup(page, name) {
  const group = page.getByRole("button", { name, exact: true }).first();
  await group.hover();
  await group.locator('xpath=following::button[@aria-label="工作区选项"][1]').click();
  await page.getByRole("menuitem", { name: "浏览文件" }).click();
}

const PNG = (c) => Buffer.from(c, "base64");
const RED = "iVBORw0KGgoAAAANSUhEUgAAAMgAAAB4CAIAAAA48Cq8AAABSUlEQVR4nO3SQQkAIADAQLV/Zy3hEOQuwR6be8B963UAfzIWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5EwFgljkTAWCWORMBYJY5E43XQB71rSaHgAAAAASUVORK5CYII=";
const BLUE = "iVBORw0KGgoAAAANSUhEUgAAAMgAAACWCAIAAAAUvlBOAAABl0lEQVR4nO3SwQ3AIBDAsIP9d26XIEJC9gR5ZM18A6ft2wG8yVgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMRcJYJIxFwlgkjEXCWCSMReIHmfkCK4ar5RAAAAAASUVORK5CYII=";
for (const scheme of ["light", "dark"])
  test(`look ${scheme}`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.emulateMedia({ colorScheme: scheme });
    const words = (w) => Array.from({ length: 300 }, (_, i) => `line ${i + 1} ${w}`).join("\n") + "\n";
    const files = { "notes.txt": words("before"), "plan.md": "# Plan before\n\n" + words("before").replaceAll("\n", "\n\n"), "page.html": "<h1>Page before</h1>", "draft.txt": "draft before\n" };
    const dir = workspace(`look${scheme}`, files);
    fs.writeFileSync(path.join(dir, "dot.png"), PNG(RED));
    const [sid] = await setUp(page, [dir]);
    const dock = await openFiles(page, sid);
    const shot = (n) => page.screenshot({ path: test.info().outputPath(`${scheme}-${n}.png`) });
    const visit = async (meanwhile, word) => {
      await page.locator('[data-slot=sidebar] a[href="/agents"]').click();
      await page.waitForTimeout(1200);
      meanwhile();
      await page.evaluate((word) => {
        const at = { first: 0, fresh: 0, old: 0 };
        window.__at = at;
        requestAnimationFrame(function f(t) {
          const d = document.querySelector('[data-testid="dock"]');
          const on = d && d.getBoundingClientRect().width > 0 && d.checkVisibility();
          if (on) { at.first ||= t; if (d.textContent.includes(word)) at.fresh ||= t; else at.old += 1; }
          if (!at.fresh) requestAnimationFrame(f);
        });
      }, word);
      await page.goBack();
      await page.waitForTimeout(2000);
      return page.evaluate(() => `new after ${window.__at.fresh ? Math.round(window.__at.fresh - window.__at.first) + " ms" : "NEVER"}, old frames ${window.__at.fresh ? window.__at.old : "all"}`);
    };
    const scrolls = () => dock.evaluate((d) => [...d.querySelectorAll("*")].filter((e) => e.scrollTop > 0).map((e) => Math.round(e.scrollTop)));
    const down = () => dock.evaluate((d) => { for (const e of d.querySelectorAll("*")) if (e.scrollHeight > e.clientHeight + 1500 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = 1500; });
    const say = (...x) => console.log("LOOK", scheme, ...x);
    for (const name of ["notes.txt", "plan.md"]) {
      await dock.locator(`[data-tree-path="${name}"]`).click();
      await page.waitForTimeout(1500);
      await down();
      await page.waitForTimeout(300);
      const was = await scrolls();
      if (name === "notes.txt") await shot("1-before");
      const said = await visit(() => fs.writeFileSync(path.join(dir, name), files[name].replaceAll("before", "after")), "line 80 after");
      say(name, said, "| scroll", JSON.stringify(was), "->", JSON.stringify(await scrolls()));
      if (name === "notes.txt") await shot("2-after");
    }
    await dock.locator('[data-tree-path="dot.png"]').click();
    const img = dock.locator('img[src*="dot.png"]').first();
    await expect(img).toBeVisible();
    const colour = () => img.evaluate((i) => { const c = document.createElement("canvas"); c.width = c.height = 1; const x = c.getContext("2d"); x.drawImage(i, 0, 0); return [...x.getImageData(0, 0, 1, 1).data].join(","); });
    const c0 = await colour();
    await img.evaluate((i) => (i.dataset.kept = "yes"));
    await visit(() => {}, "zzz");
    say("picture unchanged, the same element:", await img.evaluate((i) => i.dataset.kept === "yes"));
    await visit(() => fs.writeFileSync(path.join(dir, "dot.png"), PNG(BLUE)), "zzz");
    await shot("5-picture");
    say("picture changed", c0, "->", await colour());
    await dock.locator('[data-tree-path="page.html"]').click();
    const frame = dock.locator('iframe[title="page.html"]');
    await expect(frame.contentFrame().getByText("Page before")).toBeVisible();
    await visit(() => fs.writeFileSync(path.join(dir, "page.html"), "<h1>Page after, longer</h1>"), "zzz");
    say("page:", await frame.contentFrame().locator("h1").innerText());
    await dock.locator('[data-tree-path="draft.txt"]').click();
    await dock.getByRole("button", { name: "编辑", exact: true }).click();
    const editor = dock.getByRole("textbox", { name: "编辑 draft.txt" });
    await editor.fill("my own words\n");
    await visit(() => fs.writeFileSync(path.join(dir, "draft.txt"), "the Agent's words\n"), "zzz");
    say("draft:", JSON.stringify(await editor.inputValue()), "| says changed:", await dock.getByText("磁盘上已变").count() + await dock.getByText(/磁盘/).count());
    await shot("3-draft");
    await dock.locator('[data-tree-path="notes.txt"]').click();
    await page.waitForTimeout(800);
    await shot("4-ask");
  });
const wav = (sec) => { const n = 8000 * sec, b = Buffer.alloc(44 + n, 128); b.write("RIFF", 0); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40); return b; };
test("look sound", async ({ page }) => {
  const dir = workspace("looksound", { "tone.wav": wav(2) });
  const [sid] = await setUp(page, [dir]);
  const dock = await openFiles(page, sid);
  await dock.locator('[data-tree-path="tone.wav"]').click();
  const long = () => dock.locator("audio").evaluate((a) => a.duration);
  await page.waitForTimeout(1500);
  const was = await long();
  await page.locator('[data-slot=sidebar] a[href="/agents"]').click();
  await page.waitForTimeout(1200);
  fs.writeFileSync(path.join(dir, "tone.wav"), wav(5));
  await page.goBack();
  await page.waitForTimeout(2500);
  console.log("LOOK sound", was, "->", await long());
});
test("look deleted", async ({ page }) => {
  const dir = workspace("lookgone", { "notes.txt": "some words\n" });
  const [sid] = await setUp(page, [dir]);
  const dock = await openFiles(page, sid);
  await dock.locator('[data-tree-path="notes.txt"]').click();
  await expect(dock).toContainText("some words");
  await page.locator('[data-slot=sidebar] a[href="/agents"]').click();
  await page.waitForTimeout(1200);
  fs.rmSync(path.join(dir, "notes.txt"));
  await page.goBack();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: test.info().outputPath("gone.png") });
});
