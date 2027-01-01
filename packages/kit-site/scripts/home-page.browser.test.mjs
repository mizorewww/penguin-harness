/**
 * The home page in a real browser, as it was built (`dist/`).
 *
 * Given somebody who has never heard of the kit, at a window with room, in either language,
 * When the page opens,
 * Then the first screen says that this is a UI library for Agents, and shows its parts, whole and each with its
 *   name, and both ways on: the download and the components. On a phone the parts go on under the edge.
 *
 * Given any window from a phone of 320 px up, the largest text, light and dark,
 * Then nothing goes sideways or is cut off, and no text is too pale on its ground.
 *
 * Given the reader scrolls,
 * Then every section goes by with the page: nothing stands still, nothing comes to lie over another.
 *
 * Given somebody presses a link of the page or of its footer,
 * Then it leads to what it says.
 *
 * Given the chart is long in coming,
 * Then the words and the other parts are there, and nothing moves when it comes.
 *
 * Given somebody goes by keyboard,
 * Then they stop only at what leads somewhere, and see where they are; the pages shown are pictures with a name.
 *
 * Given somebody who wants no motion,
 * Then the parts are in their places from the first picture on.
 *
 * Given the reader comes Back, or loads the page anew,
 * Then they are where they were.
 *
 * Of the rest of the site: a page that doesn't come starts the site again only if a new version is out, and
 * the Gallery's frame shows the Web App once it has drawn something.
 *
 *   node --test scripts/home-page.browser.test.mjs
 *   SLOWER=12 node --test scripts/home-page.browser.test.mjs   as on a machine 12 times slower
 */
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { after, before, test } from "node:test"

import { chromium } from "@playwright/test"
import { preview } from "vite"

const SLOWER = Number(process.env.SLOWER ?? 1)
const site = path.resolve(import.meta.dirname, "..")

let server, browser, origin
before(async () => {
  server = await preview({ root: site, logLevel: "silent", preview: { port: 0, host: "127.0.0.1" } })
  origin = `http://127.0.0.1:${server.httpServer.address().port}`
  browser = await chromium.launch({ channel: "chromium" })
})
after(async () => {
  await browser?.close()
  await server?.close()
})

async function open(t, at = "/?lang=en", options = {}, first = async () => {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options })
  t.after(() => context.close())
  const page = await context.newPage()
  await first(page)
  if (SLOWER > 1) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: SLOWER })
  await page.goto(origin + at)
  await page.locator("[data-page]").first().waitFor()
  // The browser says "load" before the page has drawn itself, and the page is hidden until its letters are there.
  await page.waitForFunction(() => document.querySelector("#root").style.visibility === "")
  await page.evaluate(() => (window.first = true))
  return { context, page }
}
const stays = async (page) => assert.ok(await page.evaluate(() => window.first === true), "the page was loaded anew")

/** Until the parts have come to rest: their places stay the same for a while. */
const rest = (page) =>
  page.locator("[data-page=home]").evaluate(async (home) => {
    const places = () => JSON.stringify([...home.querySelectorAll("li")].map((el) => el.getBoundingClientRect().toJSON()))
    for (let was = "", same = 0; same < 5; ) {
      await new Promise((done) => setTimeout(done, 100))
      const now = places()
      same = now === was ? same + 1 : 0
      was = now
    }
  })
const PARTS = ["Message", "Trace", "Bubble", "Confirmation", "PromptInput", "Stat", "ChartContainer", "Switch"]
const SAYS = {
  zh: { title: "给 Agent 的UI 组件库。", start: "下载 PenguinHarness", browse: "浏览组件", legend: ["冷萃", "其他"] },
  en: { title: "The UI libraryfor Agents.", start: "Download PenguinHarness", browse: "Browse components", legend: ["Cold brew", "Others"] },
}

for (const [lang, width, height] of [["zh", 1440, 900], ["en", 1440, 900], ["zh", 1280, 720], ["en", 1280, 720], ["zh", 1920, 1080], ["zh", 390, 844], ["en", 390, 844], ["zh", 320, 640], ["en", 320, 640]])
  test(`the first screen says and shows what this is: ${lang}, ${width} by ${height}`, async (t) => {
    const { page } = await open(t, `/?lang=${lang}`, { viewport: { width, height } })
    await page.locator("[data-slot=chart-bar]").first().waitFor()
    await rest(page)
    const says = SAYS[lang]
    const title = page.locator("h1")
    assert.equal(await title.textContent(), says.title)
    const first = page.locator("[data-page=home] > section").first()
    for (const what of [title, ...[says.start, says.browse].map((name) => first.getByRole("link", { name }))]) {
      await what.waitFor({ timeout: 2000 })
      const { y, height: tall } = await what.boundingBox()
      assert.ok(y >= 0 && y + tall <= height, `${await what.textContent()} is under the edge`)
    }
    const parts = await first.locator("[data-part]").evaluateAll((all) =>
      all.map((el) => {
        const { top, bottom } = el.getBoundingClientRect()
        const shown = el.querySelector("[inert]").getBoundingClientRect()
        return { name: el.querySelector("a").textContent, top, bottom, size: shown.width * shown.height }
      })
    )
    assert.deepEqual(parts.map((part) => part.name), PARTS.map((name) => `<${name} />`))
    for (const part of parts) assert.ok(part.top >= 0 && part.size > 5000, JSON.stringify(part))
    // One sees all of them at once; on a phone the first of them, and goes on.
    for (const part of width < 1000 ? parts.slice(0, height > 700 ? 2 : 1) : parts) assert.ok(part.bottom <= height + 1, `${part.name} is under the edge`)
    // The chart says what its colours are, and has drawn its bars.
    for (const name of says.legend) await first.getByText(name, { exact: true }).last().waitFor()
    const bars = await first.locator("[data-slot=chart-bar]").evaluateAll((all) => all.map((el) => el.getBoundingClientRect()).map(({ width, height }) => width > 100 && height > 15))
    assert.deepEqual(bars, [true, true])
    // No headline takes more than two lines.
    const lines = await page.locator("[data-page=home]").evaluate((home) => [...home.querySelectorAll("h1, h2")].map((el) => [el.textContent, Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight))]))
    for (const [text, count] of lines) assert.ok(count <= 2, `“${text}” takes ${count} lines`)
  })

for (const [name, lang, mode, options] of [
  ["a wide window", "en", "dark", {}],
  ["a small laptop", "zh", "light", { viewport: { width: 1024, height: 768 } }],
  ["a tablet", "en", "dark", { viewport: { width: 768, height: 1024 } }],
  ["a phone", "zh", "light", { viewport: { width: 390, height: 844 } }],
  ["a small phone", "en", "light", { viewport: { width: 320, height: 640 } }],
  ["a phone with the largest text", "en", "dark", { viewport: { width: 390, height: 844 }, font: 24 }],
])
  test(`everything fits and can be read: ${name}, ${lang}, ${mode}`, async (t) => {
    const { font, ...rest_ } = options
    const { context, page } = await open(t, `/?lang=${lang}&mode=${mode}`, rest_)
    if (font) await (await context.newCDPSession(page)).send("Page.setFontSizes", { fontSizes: { standard: font } })
    await rest(page)
    const [wide, room] = await page.evaluate(() => [document.querySelector("#site-page").scrollWidth, document.querySelector("#site-page").clientWidth])
    assert.equal(wide, room, "the page goes sideways")
    const faults = await page.locator("[data-page=home]").evaluate((home) => {
      const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
      // The colour as it is painted over the grounds under it.
      const painted = (colours) => {
        pen.clearRect(0, 0, 1, 1)
        for (const colour of colours) {
          pen.fillStyle = colour
          pen.fillRect(0, 0, 1, 1)
        }
        return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3)
      }
      const light = (rgb) => rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
      const grounds = (el) => (el ? [...grounds(el.parentElement), getComputedStyle(el).backgroundColor] : ["white"])
      const edge = home.getBoundingClientRect().right
      const found = []
      for (const el of home.querySelectorAll("*")) {
        const text = [...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data.trim()).join("")
        if (!text || el.closest("svg, .sr-only")) continue
        const style = getComputedStyle(el)
        const range = document.createRange()
        range.selectNodeContents(el)
        if (range.getBoundingClientRect().right > edge + 1) found.push(`“${text}” runs out of the page`)
        const box = el.closest("button, a, li")
        if (box && range.getBoundingClientRect().right > box.getBoundingClientRect().right + 1) found.push(`“${text}” runs out of its box`)
        const under = grounds(el)
        const [a, b] = [light(painted(under)), light(painted([...under, style.color]))].sort((a, b) => b - a)
        const size = parseFloat(style.fontSize)
        if ((a + 0.05) / (b + 0.05) < (size >= 24 ? 3 : 4.5)) found.push(`“${text}” is ${((a + 0.05) / (b + 0.05)).toFixed(2)} to 1`)
      }
      return found
    })
    assert.deepEqual(faults, [])
  })

for (const [width, height] of [[1440, 900], [390, 844]])
  test(`the sections go by with the page, one under the other: ${width} by ${height}`, async (t) => {
    const { page } = await open(t, "/?lang=en", { viewport: { width, height } })
    await rest(page)
    const places = () =>
      page.locator("[data-page=home]").evaluate((home) => [...home.children, ...home.querySelectorAll("h1, h2")].map((el) => ({ top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom })))
    const before = await places()
    const sections = await page.locator("[data-page=home] > *").evaluateAll((all) =>
      // With all that is drawn in it, also what hangs out of its box.
      all.map((el) => ({ top: el.getBoundingClientRect().top, bottom: Math.max(...[el, ...el.querySelectorAll(":not(svg *, .sr-only)")].map((one) => one.getBoundingClientRect().bottom)) }))
    )
    assert.equal(sections.length, 5)
    for (let i = 1; i < sections.length; i++) assert.ok(sections[i].top >= sections[i - 1].bottom - 1, `section ${i} lies over the one before it`)
    for (const down of [300, 900, 2000, 3000]) {
      await page.evaluate((down) => (document.querySelector("#site-page").scrollTop = down), down)
      await page.waitForTimeout(100)
      for (const [i, { top }] of (await places()).entries()) assert.ok(Math.abs(before[i].top - top - down) < 1.5, `${i} stands still at ${down}`)
    }
  })

test("each link of the page leads to what it says", async (t) => {
  const { page } = await open(t)
  const links = await page.locator("#site-page a").evaluateAll((all) => all.map((el) => [el.textContent, el.getAttribute("href")]))
  const components = { "<Message />": "message", "<Trace />": "trace", "<Bubble />": "bubble", "<Confirmation />": "confirmation", "<PromptInput />": "prompt-input", "<Stat />": "stat", "<ChartContainer />": "chart", "<Switch />": "switch" }
  assert.deepEqual(links, [
    ["Download PenguinHarness", "https://penguin.ooo/download"],
    ["Browse components", "/docs/components"],
    ...Object.entries(components).map(([name, slug]) => [name, `/docs/components/${slug}`]),
    ["Download PenguinHarness", "https://penguin.ooo/download"],
    ["llms.txt", "/llms.txt"],
    ["GitHub", links.at(-1)[1]],
  ])
  assert.match(links.at(-1)[1], /^https:\/\/github\.com\/mizorewww\/penguin-harness\/tree\/[\w.-]+\/packages\/kit$/)
  const text = await page.request.get(`${origin}/llms.txt`)
  assert.match(text.headers()["content-type"], /^text\/plain/)
  assert.match(await text.text(), /^# Penguin Kit/)
  await page.getByRole("link", { name: "Browse components" }).click()
  await page.getByRole("heading", { level: 1, name: "Components" }).waitFor()
  for (const [name, slug] of Object.entries(components)) {
    await page.goto(`${origin}/?lang=en`)
    await page.getByRole("link", { name }).click()
    await page.locator(`[data-page="${slug}"] h1`).waitFor()
    assert.equal((await page.locator("h1").textContent()).replaceAll(" ", "").toLowerCase(), slug.replaceAll("-", ""))
  }
})

test("the words don't wait for the chart, and nothing moves when it comes", async (t) => {
  let send
  const held = new Promise((done) => (send = done))
  const { page } = await open(t, "/?lang=en", {}, (page) => page.route(/\/assets\/cups-/, (route) => held.then(() => route.continue())))
  await rest(page)
  const places = () => page.locator("[data-page=home]").evaluate((home) => [...home.children, ...home.querySelectorAll("h1, [data-part], [data-part] [data-slot]")].filter((el) => !el.closest("[data-slot=chart]")).map((el) => Object.values(el.getBoundingClientRect().toJSON()).map(Math.round)))
  const before = await places()
  assert.equal(await page.locator("h1").isVisible(), true)
  assert.equal(await page.locator("[data-slot=chart-bar]").count(), 0)
  send()
  await page.locator("[data-slot=chart-bar]").first().waitFor()
  await page.waitForTimeout(300)
  assert.deepEqual(await places(), before)
})

test("a chart that didn't come is there once the line is back", async (t) => {
  let away = true
  const { context, page } = await open(t, "/?lang=en", {}, (page) => page.route(/\/assets\/cups-/, (route) => (away ? route.abort() : route.continue())))
  await page.waitForTimeout(1500)
  await page.getByRole("heading", { level: 1 }).waitFor()
  away = false
  await context.setOffline(true)
  await context.setOffline(false)
  await page.locator("[data-slot=chart-bar]").first().waitFor()
  await stays(page)
})

test("the keyboard stops only at what leads somewhere, and one sees where", async (t) => {
  const { page } = await open(t)
  await rest(page)
  await page.locator("[data-page=home] a").first().focus()
  const stops = []
  for (;;) {
    const stop = await page.evaluate(() => {
      const el = document.activeElement
      if (!el.closest("[data-page=home]")) return null
      const box = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      return {
        name: el.textContent,
        to: el.getAttribute("href"),
        seen: el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + Math.min(box.height / 2, 40))),
        marked: (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== "none" || style.textDecorationLine === "underline",
      }
    })
    if (!stop) break
    stops.push(stop)
    await page.keyboard.press("Tab")
  }
  assert.equal(stops.length, 11)
  for (const stop of stops) assert.ok(stop.to && stop.seen && stop.marked, JSON.stringify(stop))
  for (const name of [/^The page for a café/, /^A florist’s order/]) assert.equal(await page.getByRole("img", { name }).count(), 1)
  assert.deepEqual(await page.locator("[data-page=home]").getByRole("heading").evaluateAll((all) => all.filter((el) => !el.closest("[inert]")).map((el) => el.tagName)), ["H1", "H2", "H2", "H2"])
  // The name of a part leads to its page.
  await page.getByRole("link", { name: "<Confirmation />" }).press("Enter")
  await page.getByRole("heading", { level: 1, name: "Confirmation" }).waitFor()
})

test("without motion, the parts are in their places at once", async (t) => {
  const { page } = await open(t, "/?lang=en", { reducedMotion: "reduce" })
  assert.deepEqual(await page.locator("[data-page=home]").evaluate((home) => [home, ...home.querySelectorAll("*")].flatMap((el) => el.getAnimations().map(() => el.tagName))), [])
  for (const moved of await page.locator("[data-page=home] :is(ul, li)").evaluateAll((all) => all.map((el) => getComputedStyle(el).translate))) assert.match(moved, /^(none|0px)/)
})

for (const [width, height] of [[1440, 900], [390, 844]])
  test(`Back from another page, and a reload, come to where the reader was: ${width} by ${height}`, async (t) => {
    const { page } = await open(t, "/?lang=en", { viewport: { width, height } })
    const errors = []
    page.on("pageerror", (error) => errors.push(String(error)))
    const down = () => page.evaluate(() => document.querySelector("#site-page").scrollTop)
    for (const to of [1500, 1e6]) {
      await page.evaluate((to) => (document.querySelector("#site-page").scrollTop = to), to)
      await page.waitForTimeout(300)
      const before = await down()
      assert.ok(before > 1000)
      const same = async (how) => {
        await page.locator("[data-page=home] h1").waitFor()
        // The side bar folds, and the page takes its room: until all of that is over.
        await page.waitForTimeout(1000)
        const now = await down()
        assert.ok(Math.abs(now - before) <= 2, `${how}: ${before} became ${now}`)
      }
      // The page's own link: pressing it is no scroll, wherever the page is.
      await page.locator("[data-page=home] a[href*='/docs/components']").first().dispatchEvent("click")
      await page.locator("[data-page=home]").waitFor({ state: "detached" })
      await page.waitForTimeout(500)
      await page.goBack()
      await same("Back")
      await page.reload()
      await same("Reload")
    }
    assert.deepEqual(errors, [])
  })

/** The site answers as a new version does: another entry script, and no file of the old one. */
const NEW = { contentType: "text/html", body: "<!doctype html><script type=module src=/assets/another.js></script>" }

test("a page of the site that doesn't come starts the site again only after a new version", async (t) => {
  for (const isNew of [false, true]) {
    const { page } = await open(t)
    await page.route("**/assets/docs-page-*.js", (route) => route.abort())
    if (isNew) await page.route(`${origin}/`, (route) => route.fulfill(NEW))
    const again = isNew ? page.waitForEvent("load") : undefined
    await page.getByRole("link", { name: "Docs", exact: true }).click()
    if (isNew) await again
    else {
      await page.getByRole("heading", { name: "This page didn’t load" }).waitFor()
      await page.waitForTimeout(500)
      await stays(page)
    }
  }
})

test("the Gallery shows the Web App in its frame", async (t) => {
  assert.ok(fs.existsSync(path.join(site, "dist/app/index.html")), "the framed app isn't built: node scripts/build-app.mjs")
  const { page } = await open(t, "/gallery/chat?lang=en")
  await page.frameLocator("[data-gallery-frame]").locator("#root textarea, #root [contenteditable]").first().waitFor()
  const frame = page.locator("[data-gallery-frame]")
  await page.waitForFunction((el) => getComputedStyle(el).opacity === "1", await frame.elementHandle())
  await page.waitForFunction(() => !document.querySelector("[data-not-here]"))
})
