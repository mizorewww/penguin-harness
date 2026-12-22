/**
 * The page over the desktop window's own material (macOS vibrancy).
 *
 * - Given Frost over the material, in light and in dark, then the content card is see-through, a
 *   step less than the sidebar beside it, and no page-sized surface on it paints the page's colour
 *   again: that would lie over the desktop as a denser patch. Cards, a settings group, the composer
 *   and a terminal's screen are surfaces of their own and stay opaque.
 * - Given a dock grown over the page, then it lets the desktop through as the page did, and what it
 *   covers is not drawn.
 * - Given a window too narrow for the card, then the page takes the card's fill itself.
 * - Given "Reduce transparency", or a pack that asks for no material, then the page is opaque.
 */
import { test, expect } from "@playwright/test";
import { provisionAndLogin } from "./auth.mjs";
import { setAccountPrefs } from "./account-prefs.mjs";

const BASE = process.env.BASE_URL;
const PASSWORD = "password123";
/** The part of the card a fill has to cover to be a page-sized surface. */
const PAGE_SIZED = 0.08;
/** What stands on the page as a surface of its own and stays opaque: in light, white like the page. */
const OWN_SURFACES = [
  '[data-testid="dock-terminal-body"]',
  '[data-slot="card"]',
  '[data-slot="inset-group-content"]',
  '[data-slot="prompt-input-group"]',
].join(",");

const PAGES = [
  "/chat/new",
  "/agents",
  "/agents/default_agent",
  "/apps",
  "/plugins",
  "/models",
  "/usage",
  "/tasks",
  "/machines",
  "/settings/appearance",
];

test.use({ viewport: { width: 1280, height: 800 } });

/** The desktop shell's window bridge (packages/desktop/src/preload.ts), with the material on. */
function standInBridge() {
  window.penguinWindow = {
    platform: "darwin",
    bandHeight: 38,
    isMaximized: () => false,
    onMaximizedChange: () => () => {},
    minimize() {},
    toggleMaximize() {},
    close() {},
    placeWindowButtons() {},
    setVibrancy() {},
    isVibrant: () => true,
    onVibrancyChange: () => () => {},
    setAppearance() {},
  };
}

/** The card's fill, the sidebar's, and what in the card paints the page's colour over a wide part. */
function readSurfaces({ pageSized, ownSurfaces }) {
  const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (color) => {
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = "#0000";
    probe.fillStyle = color;
    probe.fillRect(0, 0, 1, 1);
    return [...probe.getImageData(0, 0, 1, 1).data];
  };
  const fill = (el) => rgba(getComputedStyle(el).backgroundColor);
  const shell = document.querySelector(".ui-shell");
  const card = document.querySelector(".shell-card");
  const inset = shell.querySelector('[data-slot="sidebar-inset"]');
  const box = inset.getBoundingClientRect();
  const root = getComputedStyle(document.documentElement);
  const page = ["--background", "--ui-shell-main-bg", "--ui-canvas"].map((name) =>
    rgba(root.getPropertyValue(name)),
  );
  const near = (a, b) => a.every((channel, i) => Math.abs(channel - b[i]) <= 2);
  const patches = [];
  for (const el of inset.querySelectorAll("*")) {
    if (el.closest(ownSurfaces)) continue;
    const r = el.getBoundingClientRect();
    if (r.width * r.height < box.width * box.height * pageSized) continue;
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    const color = fill(el);
    if (color[3] > 0 && page.some((p) => near(p, color)))
      patches.push(`${el.tagName} ${el.dataset.slot ?? ""} ${el.className}`.slice(0, 160));
  }
  return {
    material: document.documentElement.hasAttribute("data-vibrancy"),
    card: getComputedStyle(card).display === "none" ? null : fill(card)[3] / 255,
    inset: fill(inset)[3] / 255,
    sidebar: fill(shell)[3] / 255,
    patches,
  };
}
const surfaces = (page) =>
  page.evaluate(readSurfaces, { pageSized: PAGE_SIZED, ownSurfaces: OWN_SURFACES });

/** A signed-in user in one theme and mode, on a conversation of its own. */
async function open(page, name, prefs) {
  await provisionAndLogin(page.request, name, PASSWORD);
  await page.addInitScript(standInBridge);
  await setAccountPrefs(page.request, { initialPasswordBannerDismissed: true, ...prefs });
  const { projects } = await (await page.request.get(`${BASE}/api/projects`)).json();
  const id = projects[0].projectId;
  const model = { provider: "custom", modelId: "claude-4-8" };
  const put = await page.request.put(`${BASE}/api/projects/${id}/models`, {
    data: {
      defaultModel: model,
      models: [
        { ...model, apiKey: "sk-mock", baseUrl: process.env.MOCK_URL, contextWindow: 200000 },
      ],
    },
  });
  expect(put.ok()).toBe(true);
  const made = await page.request.post(`${BASE}/api/projects/${id}/agents/default_agent/sessions`, {
    data: model,
  });
  expect(made.ok()).toBe(true);
  const chat = `/chat/${(await made.json()).session.sessionId}`;
  await page.goto(`${BASE}${chat}`);
  await expect(page.locator("[data-session-toolbar] h1")).toBeVisible();
  return chat;
}

/** Only the card paints the page, and it is a step denser than the sidebar. */
async function onlyTheCard(page, where) {
  await page.waitForTimeout(600);
  const seen = await surfaces(page);
  expect.soft(seen.material, where).toBe(true);
  expect.soft(seen.card, `${where}: the card lets the desktop through`).toBeLessThan(0.9);
  expect.soft(seen.card, `${where}: less than the sidebar`).toBeGreaterThan(seen.sidebar + 0.1);
  expect.soft(seen.inset, where).toBe(0);
  expect.soft(seen.patches, where).toEqual([]);
}

for (const themeMode of ["light", "dark"]) {
  const frost = { themeId: "modern", themeMode };

  test(`only the card paints the page beside a dock: ${themeMode}`, async ({ page }) => {
    test.setTimeout(240_000);
    const chat = await open(page, `material_dock_${themeMode}`, frost);
    await onlyTheCard(page, "a conversation");
    for (const kind of ["workspace", "terminal", "trace", "memory", "agents"])
      for (const side of ["right", "bottom"]) {
        // The dock's layout is kept per conversation: each round starts without one.
        await page.evaluate(() => localStorage.removeItem("penguin.dock.layout"));
        await page.goto(`${BASE}${chat}`);
        await page.getByTestId(`dock-toggle-${side}`).click();
        const dock = page.locator(
          `[data-testid="dock"][data-position="${side}"][data-open="true"]`,
        );
        await dock.getByTestId(`dock-pick-${kind}`).click({ timeout: 20_000 });
        await onlyTheCard(page, `the ${kind} dock, ${side}`);
      }
  });

  test(`a dock over the whole page lets the desktop through: ${themeMode}`, async ({ page }) => {
    test.setTimeout(120_000);
    const chat = await open(page, `material_full_${themeMode}`, frost);
    for (const side of ["right", "bottom"]) {
      await page.evaluate(() => localStorage.removeItem("penguin.dock.layout"));
      await page.goto(`${BASE}${chat}`);
      await page.getByTestId(`dock-toggle-${side}`).click();
      const dock = page.locator(`[data-testid="dock"][data-position="${side}"][data-open="true"]`);
      await dock.getByTestId("dock-pick-workspace").click({ timeout: 20_000 });
      await dock.getByTestId("dock-fullscreen").click();
      await expect(dock).toHaveAttribute("data-fullscreen", "full");
      await onlyTheCard(page, `a dock over the whole page, ${side}`);
      // What it covers does not show through it.
      await expect.soft(page.getByRole("textbox").first(), side).toBeHidden();
    }
  });

  test(`only the card paints the page on every page: ${themeMode}`, async ({ page }) => {
    test.setTimeout(240_000);
    await open(page, `material_pages_${themeMode}`, frost);
    for (const path of PAGES) {
      await page.goto(`${BASE}${path}`);
      await expect(page.locator(".ui-shell")).toBeVisible();
      await onlyTheCard(page, path);
    }
  });
}

test("a narrow window's page takes the card's fill", async ({ page }) => {
  await open(page, "material_narrow", { themeId: "modern", themeMode: "light" });
  await page.setViewportSize({ width: 700, height: 800 });
  await page.waitForTimeout(400);
  const seen = await surfaces(page);
  expect(seen.card).toBeNull();
  expect(seen.inset).toBeGreaterThan(0.5);
  expect(seen.inset).toBeLessThan(0.9);
  expect(seen.patches).toEqual([]);
});

test("the page is opaque under Reduce transparency and in a pack without the material", async ({
  page,
}) => {
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
  });
  await open(page, "material_off", { themeId: "modern", themeMode: "light" });
  const reduced = await surfaces(page);
  expect(reduced.material).toBe(false);
  expect(reduced.card).toBe(1);

  await session.send("Emulation.setEmulatedMedia", { features: [] });
  await setAccountPrefs(page.request, { themeId: "github" });
  await page.reload();
  await expect(page.locator("[data-session-toolbar] h1")).toBeVisible();
  const primer = await surfaces(page);
  expect(primer.material).toBe(false);
  expect(primer.card).toBe(1);
});
