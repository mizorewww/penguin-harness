/**
 * The home page in a real browser, as it was built (`dist/`).
 *
 * Given a window with room, wide or low, in either language,
 * When the reader scrolls, or presses Page Down,
 * Then the sentence stands still and ends, one after the other, in each of its states, with that state's page on top.
 *
 * Given somebody goes through the page with Tab, down and up again,
 * Then every control lies open to the eye when it has the focus, the ones of a page that was under another too.
 *
 * Given somebody answers the Agent, takes a flower out, or sets the climber's height, by mouse, key or finger,
 * Then the page shows what came of it, and the focus stays in it.
 *
 * Given a screen reader,
 * Then the headings are the sentence's states in their order, each before the page it names.
 *
 * Given a phone, or somebody who wants no motion,
 * Then the states are plain sections, their pages are finished, and nothing goes sideways.
 *
 * Given the line drops,
 * Then the code says so in its sheet, and comes when the line is back.
 *
 * Given somebody closes the code, their window changes its size, or they come Back or load the page anew,
 * Then they are where they were.
 *
 * And the numbers on the page are the ones counted from the apps' files.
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

import { countApps } from "./lib/app-lines.mjs"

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

async function open(t, at = "/?lang=en", options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options })
  t.after(() => context.close())
  const page = await context.newPage()
  if (SLOWER > 1) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: SLOWER })
  await page.goto(origin + at)
  await page.locator("[data-page]").first().waitFor()
  // The browser says "load" before the page has drawn itself, and the page is hidden until its letters are there.
  await page.waitForFunction(() => document.querySelector("#root").style.visibility === "")
  await page.evaluate(() => (window.first = true))
  return { context, page }
}
const stays = async (page) => assert.ok(await page.evaluate(() => window.first === true), "the page was loaded anew")

/** What the sentence ends in now, once it has come to rest. */
const ends = (page, state) =>
  page.waitForFunction(
    (state) => {
      const lines = [...document.querySelectorAll("[data-line]")]
      const strength = lines.map((line) => Number(getComputedStyle(line).opacity))
      return strength.every((it, i) => it === (i === state ? 1 : 0)) && lines[state].textContent
    },
    state,
    { timeout: 10_000 * SLOWER }
  )
const sheet = (page, state) => page.locator("[data-sheet]").nth(state)
/** The sheet that lies on top in the middle of the stage. */
const onTop = (page) =>
  page.evaluate(() => {
    const box = document.querySelector("header:has(h1)").getBoundingClientRect()
    const at = document.elementFromPoint(box.left + box.width / 2, box.bottom + 40).closest("[data-sheet]")
    return [...document.querySelectorAll("[data-sheet]")].indexOf(at)
  })
/** Scrolls to where a state's sheet has just come to lie on top. */
const goTo = async (page, state) => {
  await sheet(page, state).evaluate((el) => {
    const box = document.querySelector("#site-page")
    box.scrollTop += el.previousElementSibling.getBoundingClientRect().top - box.getBoundingClientRect().top - (parseFloat(getComputedStyle(el).top) || 0) + 10
  })
}

/** How far Page Down goes in a box of this height. */
const STEPS = { mac: (tall) => tall - 40, other: (tall) => tall * 0.875 }
const HERE = process.platform === "darwin" ? "mac" : "other"
/** Whether a state's sheet lies free down to its lower edge, and so does what can be pressed in it. */
const lies = (page, state) =>
  sheet(page, state).evaluate((el) => {
    const box = el.getBoundingClientRect()
    const free = (x, y) => el.contains(document.elementFromPoint(x, y))
    const own = [...el.querySelectorAll("button, a[href], [data-slot=slider]")].map((it) => it.getBoundingClientRect())
    return box.bottom <= innerHeight + 1 && [box.left + 4, box.right - 4].every((x) => free(x, box.bottom - 4)) && own.every((it) => free(it.left + it.width / 2, it.top + it.height / 2))
  })

for (const [lang, width, height] of [["zh", 1440, 900], ["en", 1280, 640], ["zh", 1920, 1200], ["en", 1024, 768]])
  for (const system of ["mac", "other"])
    test(`scrolling and Page Down come to every state in turn: ${lang}, ${width} by ${height}, ${system}`, async (t) => {
      const { context, page } = await open(t, "/?lang=" + lang, { viewport: { width, height } })
      await context.addInitScript((name) => Object.defineProperty(navigator, "platform", { get: () => name }), system === "mac" ? "MacIntel" : "Linux x86_64")
      await page.reload()
      await page.locator("[data-page=home]").waitFor()
      await page.waitForFunction(() => document.querySelector("#root").style.visibility === "")
      const count = await page.locator("[data-sheet]").count()
      assert.equal(count, 7)
      const place = await page.locator("h1").boundingBox()
      const step = STEPS[system](await page.evaluate(() => document.querySelector("#site-page").clientHeight))
      // The keys go as far as the system of this machine lets them.
      for (const way of system === HERE ? ["steps", "PageDown", "Space"] : ["steps"]) {
        await page.evaluate(() => (document.querySelector("#site-page").scrollTop = 0))
        await page.locator("#site-page").focus()
        await ends(page, 0)
        for (let state = 1; state < count; state++) {
          if (way === "steps") await page.evaluate((to) => (document.querySelector("#site-page").scrollTop = to), state * step)
          else await page.keyboard.press(way)
          await ends(page, state)
          await page.waitForTimeout(500)
          assert.equal(await onTop(page), state, `${way}: another page lies under the words of state ${state}`)
          // The footer lies over the lower edge of the last one.
          if (state === count - 1) continue
          const at = await page.evaluate(() => document.querySelector("#site-page").scrollTop)
          assert.ok(await lies(page, state), `${way}: at ${at} something lies over the page of state ${state}`)
          assert.deepEqual(await page.locator("h1").boundingBox(), place, `${way}: the sentence moved at state ${state}`)
        }
      }
    })

test("whoever goes by keyboard sees every control they are on, down and up again", async (t) => {
  const { page } = await open(t)
  const all = await page.locator("[data-page=home] :is(a[href], button, input):not([tabindex='-1'])").count()
  await page.locator("[data-sheet] a").first().focus()
  const stop = () =>
    page.evaluate(async () => {
      const el = document.activeElement
      if (!el.closest("[data-page=home]")) return null
      // Until the page has come to rest where the focus is.
      await new Promise((done) => setTimeout(done, 700))
      const box = (el.matches("input") ? el.closest("[data-slot=slider]") : el).getBoundingClientRect()
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      const own = el.closest("[data-sheet]")
      const strength = (node) => (node && node !== own ? Number(getComputedStyle(node).opacity) * strength(node.parentElement) : 1)
      return { name: el.getAttribute("aria-label") ?? el.textContent, open: own.contains(top) && strength(el.parentElement) === 1 }
    })
  for (const key of ["Tab", "Shift+Tab"]) {
    let stops = 0
    for (let one = await stop(); one; one = await stop()) {
      assert.ok(one.open, `${key}: “${one.name}” has the focus and can't be seen`)
      stops++
      if (stops > 40) break
      await page.keyboard.press(key)
    }
    assert.equal(stops, all, `${key} came by ${stops} controls`)
    // Out at the end: back in from the other side.
    if (key === "Tab") await page.keyboard.press("Shift+Tab")
  }
})

test("an answer changes what it is about, and the focus goes on", async (t) => {
  const { page } = await open(t)
  await goTo(page, 1)
  const alarm = sheet(page, 1)
  await alarm.getByRole("button", { name: "Roll back" }).press("Enter")
  await alarm.getByText("Checkouts work again.").waitFor()
  await alarm.getByText("0.3%").first().waitFor()
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Start over")

  await goTo(page, 3)
  const lease = sheet(page, 3)
  const words = () => lease.locator("article").evaluate((el) => [...el.querySelectorAll("[data-word]")].filter((word) => getComputedStyle(word).opacity === "1").map((word) => word.textContent).join())
  // A screen reader hears one of the two, before the answer and after it.
  const heard = () => lease.locator("[data-word]:not([aria-hidden=true])").allTextContents()
  assert.deepEqual(await heard(), ["tenant."])
  // Until the Agent has read it, its question isn't there for a mouse.
  await page.waitForFunction((el) => getComputedStyle(el).opacity === "1", await lease.locator("[data-slot=confirmation]").elementHandle())
  await lease.locator("[data-decision=allow]").click()
  await lease.getByText("Changed.").waitFor()
  await page.waitForTimeout(700)
  assert.equal(await words(), "landlord.")
  assert.deepEqual(await heard(), ["landlord."])
  await lease.getByRole("button", { name: "Look again" }).click()
  await lease.locator("[data-decision=deny]").click()
  await lease.getByText("Left as it was.").waitFor()
  await page.waitForTimeout(700)
  assert.equal(await words(), "tenant.")
})

/** A finger goes down and up by itself: on Linux the browser's own made-up finger never moves, on any page. */
async function tap(cdp, { x, y, width, height }) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x + width / 2, y: y + height / 2 }] })
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
}

test("a kind of flower is taken out and put back, by key and by finger", async (t) => {
  for (const hasTouch of [false, true]) {
    const { context, page } = await open(t, "/?lang=en", hasTouch ? { viewport: { width: 390, height: 844 }, hasTouch } : {})
    await goTo(page, 2)
    const bouquet = sheet(page, 2)
    const peony = bouquet.getByRole("button", { name: "Peony" })
    const cost = async (text) => bouquet.getByText(text, { exact: true }).first().waitFor()
    await cost("$286")
    if (hasTouch) await peony.scrollIntoViewIfNeeded()
    const cdp = await context.newCDPSession(page)
    const press = async () => (hasTouch ? tap(cdp, await peony.boundingBox()) : peony.press("Space"))
    await press()
    await cost("$198")
    assert.equal(await peony.getAttribute("aria-pressed"), "false")
    await press()
    await cost("$286")
  }
})

test("the climber comes as far as their height lets them", async (t) => {
  const { page } = await open(t)
  await goTo(page, 4)
  const climb = sheet(page, 4)
  /** Where the head is once the climber rests. */
  const rests = () =>
    climb.locator("svg > g:last-child > g").evaluate(async (el) => {
      for (let was, now; ; was = now) {
        now = el.getBoundingClientRect().top
        if (now === was) return now
        await new Promise((done) => setTimeout(done, 1000))
      }
    })
  await climb.getByText("Gets to the top.").waitFor()
  const top = await rests()
  assert.ok(top < (await climb.boundingBox()).y, "the top is over the page's edge")
  const slider = climb.getByRole("slider")
  for (let cm = 168; cm > 159; cm--) await slider.press("ArrowLeft")
  await climb.getByText("159 cm").waitFor()
  await climb.getByText("Gets to the top.").waitFor()
  await slider.press("ArrowLeft")
  await climb.getByText("158 cm").waitFor()
  await climb.getByText("Can’t get to the top.").waitFor()
  await slider.press("Home")
  assert.ok((await rests()) > top + 50, "somebody of 120 cm is still at the top")
})

test("a finger that scrolls the page from the slider leaves the height as it was", async (t) => {
  const { context, page } = await open(t, "/?lang=en", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const slider = sheet(page, 4).getByRole("slider")
  await slider.scrollIntoViewIfNeeded()
  const { x, y } = await sheet(page, 4).locator("[data-slot=slider]").boundingBox()
  const down = () => page.evaluate(() => document.querySelector("#site-page").scrollTop)
  const before = await down()
  const cdp = await context.newCDPSession(page)
  const finger = (type, up) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: x + 60, y: y + 4 - up }] })
  await finger("touchStart", 0)
  for (let up = 20; up <= 200; up += 20) await finger("touchMove", up)
  await finger("touchEnd")
  await page.waitForFunction((before) => document.querySelector("#site-page").scrollTop > before + 100, before)
  assert.equal(await slider.inputValue(), "168")
})

test("the headings are the sentence's states, each before its page", async (t) => {
  for (const [lang, first, last] of [["zh", "说一句话，搓一个 Agent 页面。", "下一页是你的。"], ["en", "One sentence,one page for an Agent.", "the next page is yours."]]) {
    const { page } = await open(t, `/?lang=${lang}`)
    const order = await page.locator("[data-page=home]").evaluate((home) =>
      [...home.querySelectorAll("h1, h2, [data-sheet]")].map((el) => {
        if (el.matches("[data-sheet]")) return "page"
        const said = el.cloneNode(true)
        said.querySelectorAll("[aria-hidden=true]").forEach((part) => part.remove())
        return said.textContent
      })
    )
    assert.equal(order.length, 14)
    assert.ok(order.every((it, i) => (it === "page") === (i % 2 === 1)), order.join(" / "))
    assert.deepEqual([order[0], order.at(-2)], [first, last])
  }
})

for (const [name, options] of [["a phone", { viewport: { width: 390, height: 844 } }], ["a phone with the largest text", { viewport: { width: 390, height: 844 }, font: 24 }], ["no motion", { reducedMotion: "reduce" }]])
  test(`plain sections, one under the other: ${name}`, async (t) => {
    const { font, ...rest } = options
    const { context, page } = await open(t, "/?lang=en", rest)
    if (font) await (await context.newCDPSession(page)).send("Page.setFontSizes", { fontSizes: { standard: font } })
    const boxes = await page.locator("[data-page=home]").evaluate((home) =>
      [...home.querySelectorAll("h2, [data-sheet]")].map((el) => {
        const { top, bottom, height } = el.getBoundingClientRect()
        return { top, bottom, height, position: getComputedStyle(el).position }
      })
    )
    assert.ok(boxes.every((box, i) => box.position !== "sticky" && box.height > 30 && (!i || box.top >= boxes[i - 1].bottom - 1)), JSON.stringify(boxes))
    const [wide, room] = await page.evaluate(() => [document.querySelector("#site-page").scrollWidth, document.querySelector("#site-page").clientWidth])
    assert.equal(wide, room, "the page goes sideways")
    // Nothing in a page runs over what stands under it.
    for (const state of [1, 2, 3, 4, 5]) {
      const over = await sheet(page, state).evaluate((el) => {
        const own = el.getBoundingClientRect()
        return [...el.querySelectorAll("p, button, article")].filter((part) => part.getBoundingClientRect().right > own.right + 1 || part.getBoundingClientRect().bottom > own.bottom + 1).map((part) => part.textContent)
      })
      assert.deepEqual(over, [], `state ${state}`)
    }
    if (rest.reducedMotion) for (const ask of ["Roll back to v481?", "Repairs are the landlord’s"]) assert.equal(await page.getByText(ask).evaluate((el) => getComputedStyle(el.closest("[data-slot=confirmation]")).opacity), "1")
  })

test("the numbers are the counted ones", async (t) => {
  const { page } = await open(t)
  const { lines, kit } = countApps()
  await goTo(page, 5)
  for (const n of [lines, kit]) await sheet(page, 5).getByText(n.toLocaleString("en"), { exact: true }).waitFor()
  const share = await sheet(page, 5).evaluate((el) => {
    const corner = el.querySelector("[data-corner]").getBoundingClientRect()
    const field = el.getBoundingClientRect()
    return (corner.width * corner.height) / (field.width * field.height)
  })
  assert.ok(Math.abs(share - lines / (lines + kit)) < 0.002, `the corner is ${share} of the field`)
})

test("without a line, the code says so in its sheet and comes when the line is back", async (t) => {
  const { context, page } = await open(t)
  await goTo(page, 5)
  await context.setOffline(true)
  await page.getByRole("button", { name: "See the code" }).click()
  await page.getByRole("alert").getByText("The code didn’t load").waitFor()
  await page.getByRole("button", { name: "Try again" }).click()
  await page.getByText("It still didn’t load.").waitFor()
  await stays(page)
  await context.setOffline(false)
  const sheetContent = page.locator("[data-slot=sheet-content]")
  await sheetContent.getByText("AnimatedNumber").first().waitFor()
  // All that is counted can be read there.
  let lines = 0
  const inApp = { Alarm: 3, Bouquet: 2, Lease: 1, Climb: 2 }
  for (const tab of await sheetContent.getByRole("tab").all()) {
    await tab.click()
    const files = sheetContent.getByRole("tabpanel", { name: await tab.textContent() }).getByText(/^\d+ lines$/)
    await files.nth(inApp[await tab.textContent()] - 1).waitFor()
    for (const text of await files.allTextContents()) lines += parseInt(text)
  }
  assert.equal(lines, countApps().lines)
  await stays(page)
})

test("closing the code gives the focus back to its button, and the page stays", async (t) => {
  const { page } = await open(t)
  const down = () => page.evaluate(() => document.querySelector("#site-page").scrollTop)
  await goTo(page, 4)
  await sheet(page, 4).locator("[data-slot=slider-track]").click()
  await goTo(page, 5)
  const code = page.getByRole("button", { name: "See the code" })
  for (const close of [() => page.keyboard.press("Escape"), () => page.mouse.click(200, 500)]) {
    const before = await down()
    await code.click()
    await page.locator("[data-slot=sheet-content]").waitFor()
    await close()
    await page.locator("[data-slot=sheet-content]").waitFor({ state: "detached" })
    assert.equal(await code.evaluate((el) => el === document.activeElement), true)
    assert.equal(await down(), before)
  }
})

test("a window that changes its layout keeps the state", async (t) => {
  const { page } = await open(t)
  await goTo(page, 3)
  await ends(page, 3)
  await page.setViewportSize({ width: 800, height: 900 })
  await page.waitForFunction(() => {
    const { top } = document.querySelectorAll("[data-sheet]")[3].getBoundingClientRect()
    return top > 0 && top < innerHeight / 2
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await ends(page, 3)
  await page.waitForTimeout(300)
  assert.equal(await onTop(page), 3)
})

for (const [width, height] of [[1024, 768], [1440, 900], [390, 844]])
  test(`Back from another page, and a reload, come to where the reader was: ${width} by ${height}`, async (t) => {
    const { page } = await open(t, "/?lang=en", { viewport: { width, height } })
    const errors = []
    page.on("pageerror", (error) => errors.push(String(error)))
    const down = () => page.evaluate(() => document.querySelector("#site-page").scrollTop)
    // From the middle, and from the end.
    for (const state of [4, 6]) {
      if (state === 6) await page.evaluate(() => (document.querySelector("#site-page").scrollTop = 1e6))
      else await goTo(page, state)
      await page.waitForTimeout(300)
      const before = await down()
      assert.ok(before > 500)
      const same = async (how) => {
        await page.locator("[data-page=home] [data-sheet]").first().waitFor()
        // The side bar folds, and the page takes its room: until all of that is over.
        await page.waitForTimeout(1000)
        const now = await down()
        assert.ok(Math.abs(now - before) <= 2, `${how}, state ${state}: ${before} became ${now}`)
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
