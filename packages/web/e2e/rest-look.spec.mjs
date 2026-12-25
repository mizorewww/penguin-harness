import { test } from "@playwright/test";
import { setAccountPrefs } from "./account-prefs.mjs";
import { openShellPage, shellPages, standInBridge, foldSidebar } from "./shell-pages.mjs";
test("LOOK edge", async ({ page }) => {
  test.setTimeout(900_000);
  await page.addInitScript(standInBridge, "darwin");
  const pages = await shellPages(page, "look_user", "password123");
  await page.setViewportSize({ width: 1440, height: 860 });
  await setAccountPrefs(page.request, { themeId: "modern", themeMode: "light", background: { transparency: 60, mode: "cover", position: "center center", picture: "none" } });
  await openShellPage(page, pages.find((p) => p.name === "conversation"));
  await foldSidebar(page, false); await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const x = (el) => Math.round(el.getBoundingClientRect().left * 100) / 100;
    window.reading = () => {
      const side = document.querySelector('[data-slot="sidebar-container"]').getBoundingClientRect();
      const text = [...document.querySelectorAll('[data-slot="message-scroller-content"] p')].filter((p) => { const b = p.getBoundingClientRect(); return b.top > 100 && b.bottom < 640; })[0];
      const box = document.querySelector('[data-slot="prompt-input"]') ?? document.querySelector("textarea");
      const card = document.querySelector(".shell-card").getBoundingClientRect();
      return { side: Math.round(side.right * 100) / 100, card: Math.round(card.left * 100) / 100, text: x(text), box: x(box) };
    };
  });
  const press = () => page.locator('[data-slot="window-nav"] button').first().dispatchEvent("click");
  const say = (o) => console.log(`LOOK ${JSON.stringify(o)}`);
  for (let round = 0; round < 20; round++) for (const way of ["going", "coming"]) {
    await page.evaluate(() => { window.rows = []; window.stop = false; const go = () => { window.rows.push(window.reading()); if (!window.stop) requestAnimationFrame(go); }; requestAnimationFrame(go); });
    await press();
    await foldSidebar(page, way === "going"); await page.waitForTimeout(900);
    say({ kind: "frames", way, round, rows: await page.evaluate(() => { window.stop = true; return window.rows; }) });
  }
  for (let round = 0; round < 20; round++) for (const way of ["going", "coming"]) {
    await press();
    await page.waitForFunction(() => document.querySelector(".ui-shell[data-page-folding]"));
    const runs = await page.evaluate(() => { const out = []; for (const run of document.getAnimations()) { const end = run.effect?.getComputedTiming().endTime; if (!Number.isFinite(end)) continue; const at = Math.round(run.currentTime); run.pause(); run.currentTime = end / 5; out.push(`${run.transitionProperty ?? "path"} ${Math.round(end)} ${at}`); } return [...new Set(out)]; });
    await page.waitForTimeout(300);
    say({ kind: "held", way, round, at: await page.evaluate(() => window.reading()), runs });
    await page.evaluate(() => { for (const run of document.getAnimations()) if (Number.isFinite(run.effect?.getComputedTiming().endTime)) run.finish(); });
    await foldSidebar(page, way === "going"); await page.waitForTimeout(500);
  }
});
