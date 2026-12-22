/**
 * One thing has one icon, as a browser draws it (test/one-icon.test.ts holds the source to it):
 *
 * - a dock tool wears the same drawing in the launcher's menu, in the "+" menu and on its tab, and
 *   the docked App Center's tab wears the App Center's;
 * - the launcher's labels start on one line, its last command's too;
 * - a plugin's icon in Settings covers the plate the other rows' line icons stand on, whatever
 *   size the theme gives the plate;
 * - what a suggestion's card says is readable on the card (4.5:1), at rest and hovered, and its time
 *   breaks between words on a phone, in Chinese too.
 */
import { expect, test } from "@playwright/test";
import { ADMIN_ID, ADMIN_PASSWORD, login } from "./auth.mjs";
import { setAccountPrefs } from "./account-prefs.mjs";

const THEMES = ["modern", "github", "geek", "doodle"];
const TOOLS = ["app-center", "agents", "terminal", "workspace", "memory", "trace"];
const drawing = (root) => root.locator(".pk-app-icon > img").first().getAttribute("src");

async function openChat(page) {
  const { projects } = await (await page.request.get("/api/projects")).json();
  const project = "/api/projects/" + projects[0].projectId;
  const model = {
    provider: "custom",
    modelId: "claude-4-8",
    baseUrl: process.env.MOCK_URL,
    apiKey: "sk-test",
    contextWindow: 200000,
  };
  const saved = await page.request.put(project + "/models", {
    data: { defaultModel: model, models: [model] },
  });
  expect(saved.ok(), await saved.text()).toBeTruthy();
  const created = await page.request.post(project + "/agents/default_agent/sessions", { data: {} });
  expect(created.ok(), await created.text()).toBeTruthy();
  await page.goto("/chat/" + (await created.json()).session.sessionId);
}

for (const [name, width, themeId, themeMode] of [
  ["desktop", 1280, "modern", "dark"],
  ["phone", 375, "doodle", "light"],
]) {
  test.describe(name, () => {
    test.use({ viewport: { width, height: 800 } });

    test("a dock tool wears one drawing in the menus and on its tab", async ({ page }) => {
      await login(page.request, ADMIN_ID, ADMIN_PASSWORD);
      await setAccountPrefs(page.request, { lang: "en", themeId, themeMode });
      await openChat(page);

      // On a phone the ball rests behind its handle.
      if (name === "phone") await page.locator('[data-slot="floating-ball-handle"]').click();
      await page.getByTestId("dock-launcher-ball").click();
      await expect(page.getByTestId("dock-launcher-hide")).toBeVisible();
      const icons = new Map();
      for (const tool of TOOLS)
        icons.set(tool, await drawing(page.getByTestId("dock-launcher-open-" + tool)));
      expect(new Set(icons.values()).size).toBe(TOOLS.length);

      const starts = await page.getByTestId("dock-launcher-fan").evaluate((menu) =>
        [...menu.querySelectorAll("[role=menuitem]")].map((row) => {
          const label = document.createRange();
          label.selectNode([...row.childNodes].find((node) => node.nodeType === Node.TEXT_NODE));
          return Math.round(label.getBoundingClientRect().x * 10) / 10;
        }),
      );
      expect.soft(new Set(starts).size, starts.join(" ")).toBe(1);

      await page.getByTestId("dock-launcher-open-app-center").click();
      const tab = page.getByTestId("dock-tab").first();
      await expect(tab).toBeVisible();
      expect(await drawing(tab)).toBe(icons.get("app-center"));

      await page.getByTestId("dock-add").first().click();
      for (const tool of TOOLS)
        expect(await drawing(page.getByTestId("dock-add-" + tool)), tool).toBe(icons.get(tool));
      await page.getByTestId("dock-add-memory").click();
      await expect
        .poll(() => drawing(page.getByTestId("dock-tab").filter({ hasText: "Memory" })))
        .toBe(icons.get("memory"));
    });
  });
}

test("a plugin's icon covers its row's plate in Settings, in every theme", async ({ page }) => {
  await login(page.request, ADMIN_ID, ADMIN_PASSWORD);
  for (const themeId of THEMES) {
    await setAccountPrefs(page.request, { lang: "en", themeId, themeMode: "light" });
    await page.goto("/settings/plugins");
    const plate = page
      .locator(".pk-item-media-variant-icon")
      .filter({ has: page.locator(".pk-app-icon") })
      .first();
    await expect(plate).toBeVisible();
    const box = await plate.boundingBox();
    const icon = await plate.locator(".pk-app-icon").boundingBox();
    for (const side of ["x", "y", "width", "height"])
      expect.soft(Math.abs(icon[side] - box[side]), `${themeId} ${side}`).toBeLessThan(0.5);
  }
});

/** The contrast of an element's ink on its card's fill, read from the card's own pixels. */
async function inkOnCard(page, card, text) {
  const png = (await card.screenshot({ animations: "disabled" })).toString("base64");
  return text.evaluate(async (element, data) => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    const image = new Image();
    image.src = "data:image/png;base64," + data;
    await image.decode();
    canvas.width = image.width;
    canvas.height = image.height;
    context.drawImage(image, 0, 0);
    // The middle of the lower edge: under the text, beside the icon. (A screenshot with animations
    // off is of the finished hover.)
    const at = [Math.round(image.width / 2), Math.round(image.height * 0.96)];
    const fill = context.getImageData(...at, 1, 1).data;
    context.fillStyle = getComputedStyle(element).color;
    context.fillRect(...at, 1, 1);
    const ink = context.getImageData(...at, 1, 1).data;
    const light = ([r, g, b]) => {
      const [x, y, z] = [r, g, b].map((v) =>
        v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * x + 0.7152 * y + 0.0722 * z;
    };
    const [a, b] = [light(ink), light(fill)].sort((p, q) => q - p);
    return (a + 0.05) / (b + 0.05);
  }, png);
}

test("a suggestion's text is readable on its card, hovered too, in every theme", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await login(page.request, ADMIN_ID, ADMIN_PASSWORD);
  for (const themeId of THEMES)
    for (const themeMode of ["light", "dark"]) {
      await setAccountPrefs(page.request, { lang: "en", themeId, themeMode });
      await page.goto("/agents/default_agent?tab=schedules");
      const card = page
        .locator(".pk-destination-card")
        .filter({ has: page.locator(".pk-destination-card-description") })
        .first();
      const text = card.locator(".pk-destination-card-description").first();
      await expect(text).toBeVisible();
      for (const state of ["at rest", "hovered"]) {
        if (state === "hovered") await card.hover();
        else await page.mouse.move(0, 0);
        const contrast = await inkOnCard(page, card, text);
        expect.soft(contrast, `${themeId} ${themeMode} ${state}`).toBeGreaterThanOrEqual(4.5);
      }
    }
});

test("a suggestion's time breaks between words on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page.request, ADMIN_ID, ADMIN_PASSWORD);
  await setAccountPrefs(page.request, { lang: "zh", themeId: "modern", themeMode: "light" });
  await page.goto("/agents/default_agent?tab=schedules");
  const time = page.locator(".pk-destination-card-description", { hasText: "每个工作日 08:00" });
  await expect(time).toBeVisible();
  const lines = await time.evaluate((element) => {
    const word = document.createRange();
    word.setStart(element.firstChild, 0);
    word.setEnd(element.firstChild, "每个工作日".length);
    return new Set([...word.getClientRects()].map((rect) => Math.round(rect.y))).size;
  });
  expect(lines).toBe(1);
});
