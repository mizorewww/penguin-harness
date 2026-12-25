/**
 * What the page shows while the sidebar folds beside it.
 *
 * - Given any page, at 1440, 1280, 1024 and 900 px, with a dock open or not, when the sidebar
 *   folds or unfolds, then in its first frame everything on the page stands where it stood: each
 *   text, icon, field and button is carried from there with the card's edge, none jumps, none
 *   is gone and none is cut away by the box it stands in; a card on the page ends where it ended,
 *   not over the one beside it; and a line across the page starts at the card's edge.
 * - And a fold turned back halfway goes on from what is on screen.
 * - And a page's charts end drawn for their cards, however often the fold is turned back on its way.
 * - And in a conversation everything goes to its place once: nothing goes past it and comes back.
 * - And in a conversation the message box keeps to the messages' edge in every frame.
 * - And while a reply is being written, what comes during the slide goes along with the rest.
 * - And where a grid takes another number of columns its cards keep to their cells, none across
 *   another, and in a grid of a few cards no place ever shows two names.
 * - And its title goes one way, to its place after the window's buttons or back over the card, and
 *   lies over nothing that stands beside it on its line, in a browser window too, whether the find bar is shut, on a line of its own or beside the title.
 *   Where the bar has the title's place, the title is back once the bar is out of it.
 * - And its title bar shows the run's figures by the room it has: as soon beside the folded sidebar
 *   as beside the open one.
 */
import { test, expect } from "@playwright/test";
import {
  eachShellPage,
  foldSidebar,
  openShellPage,
  shellPages,
  standInBridge,
} from "./shell-pages.mjs";

/** Sub-pixel layout, and text that is centred in a box of a fractional width. */
const STILL = 1.5;

function partsOfPage(STILL) {
  /** Every text, icon, control and card on screen, with where it stands. */
  const places = () => {
    const found = new Map();
    for (const el of document.querySelectorAll('[data-slot="page-bar"] *')) {
      if (el.closest("svg") !== null && el.tagName !== "svg") continue;
      // The round button at the edge tucks itself away where it would lie over the messages.
      if (el.closest('[data-slot^="floating-ball"]') !== null) continue;
      // A word in a paragraph goes with its line, which may be another one now.
      const line = el.parentElement?.closest('[data-slot="markdown"] :is(p, li)') ?? null;
      if (line !== null && !el.matches("p, li, ul, ol, pre")) continue;
      const text = [...el.childNodes].some((node) => node.nodeType === 3 && node.data.trim());
      // A card is seen by its edge, which can lie over the next one while all in it stands still.
      const card = el.matches('[data-slot="card"], [data-slot="entity-card"]');
      if (!text && !card && !/^(svg|img|input|button|textarea|canvas)$/i.test(el.tagName)) continue;
      if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      // A word its row has no room for is left to a screen reader, and stands nowhere.
      const box = el.getBoundingClientRect();
      if (box.width <= 1 && box.height <= 1) {
        found.set(el, null);
        continue;
      }
      const range = document.createRange();
      range.selectNodeContents(el);
      const { left, top, right, bottom } = (text ? range : el).getBoundingClientRect();
      if (right - left < 2 || bottom - top < 2) continue;
      // The box of what spins grows and shrinks around its middle.
      if (el.getAnimations().some((run) => run.effect.getComputedTiming().endTime === Infinity)) {
        found.set(el, { left: (left + right) / 2, top: (top + bottom) / 2 });
        continue;
      }
      if (bottom < 0 || top > innerHeight || right < 0 || left > innerWidth) continue;
      found.set(el, { left, top, ...(card && !text ? { right } : null) });
    }
    return found;
  };
  /** Holds every animation of the shell, but for `kept`, where it is `at` of its way. */
  const hold = (at, kept) => {
    for (const run of document.getAnimations()) {
      if (kept?.has(run)) continue;
      const { endTime } = run.effect.getComputedTiming();
      // What spins has no end, and what goes with a scroller has its own clock.
      if (!Number.isFinite(endTime) || !run.effect.target?.closest(".ui-shell")) continue;
      run.pause();
      run.currentTime = endTime * at;
    }
  };
  const frame = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
  /** What lies over what at rest. */
  let layers = new Map();
  const overlaps = () => {
    const found = [];
    for (const grid of document.querySelectorAll(
      '[data-slot="page-bar"] :is([class~="grid"], [class*="grid-cols-"])',
    )) {
      const cards = [...grid.children]
        .filter((el) => el.checkVisibility() && Number(getComputedStyle(el).opacity) > 0.02)
        .filter((el) => {
          const { top, bottom } = el.getBoundingClientRect();
          return top < innerHeight && bottom > 0;
        })
        .map((el) => {
          // A picture with its name under it is seen by the picture.
          const seen = [el, ...el.children].find((at) => {
            const { borderTopWidth, boxShadow } = getComputedStyle(at);
            return borderTopWidth !== "0px" || boxShadow !== "none";
          });
          const box = (seen ?? el).getBoundingClientRect();
          const foot = seen === el ? Math.max(0, cutOf(el)) : 0;
          return { el, ...windowOf(el), box, top: box.top, bottom: box.bottom - foot };
        })
        .map(({ box, left, right, ...card }) => ({
          ...card,
          left: Math.max(left, box.left),
          right: Math.min(right, box.right),
        }));
      cards.forEach((one, i) => {
        for (const other of cards.slice(i + 1)) {
          const across = Math.min(one.right, other.right) - Math.max(one.left, other.left);
          const down = Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top);
          if (Math.min(across, down) > 4)
            found.push({ one: one.el, other: other.el, size: `${across | 0} by ${down | 0}` });
        }
      });
    }
    return found;
  };
  const press = () => document.querySelector('[data-slot="window-nav"] button').click();
  /** What an element says, without the copy of another card that lies on it. */
  const saysOf = (el) => {
    if (el.querySelector("[data-fold-copy]") === null) return el.textContent;
    const own = el.cloneNode(true);
    for (const copy of own.querySelectorAll("[data-fold-copy]")) copy.remove();
    return own.textContent;
  };
  const nameOf = (el) =>
    `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.placeholder ?? saysOf(el) ?? "").trim().slice(0, 24)}"`;
  /** Whether the title of the conversation on screen ends in "…". */
  const cutShort = () =>
    [...document.querySelectorAll("[data-fold-title] h1, [data-fold-title] h1 *")].some(
      (el) =>
        el.checkVisibility({ visibilityProperty: true }) && el.scrollWidth > el.clientWidth + 1,
    );
  /** How far the title of the conversation on screen reaches under the buttons beside it, in px. */
  const titleOver = () => {
    const title = [...document.querySelectorAll("[data-fold-title] h1")].find((el) =>
      el.checkVisibility({ visibilityProperty: true }),
    );
    if (title === undefined) return 0;
    const buttons = [...title.closest("[data-top-row]").querySelectorAll("button")]
      .filter((el) => !el.closest("[data-fold-title]") && el.checkVisibility())
      .map((el) => el.getBoundingClientRect())
      .filter(({ width }) => width > 0);
    return title.getBoundingClientRect().right - Math.min(...buttons.map(({ left }) => left));
  };
  /** How much of an element is cut off at its foot, in px. */
  const cutOf = (el) =>
    Number(/^inset\(\S+ \S+ ([\d.]+)px/.exec(getComputedStyle(el).clipPath)?.[1] ?? 0);
  /** From where to where one sees what `el` draws, by what cuts it. */
  const windowOf = (el) => {
    let [left, right] = [0, innerWidth];
    for (let at = el; at !== null; at = at.parentElement) {
      const { overflowX, clipPath } = getComputedStyle(at);
      const box = at.getBoundingClientRect();
      if (at !== el && overflowX !== "visible") {
        left = Math.max(left, box.left);
        right = Math.min(right, box.right);
      }
      const [top, end = top, , start = end] =
        /^inset\((.*)\)$/.exec(clipPath)?.[1].split(" ") ?? [];
      if (top !== undefined) left = Math.max(left, box.left + parseFloat(start));
      if (/^-?[\d.]+px$/.test(end)) right = Math.min(right, box.right - parseFloat(end));
    }
    return { left, right };
  };
  /** How much of an element's width one sees. */
  const shownOf = (el) => {
    const box = el.getBoundingClientRect();
    const { left, right } = windowOf(el);
    return Math.min(box.right, right) - Math.max(box.left, left);
  };
  const cardEdge = () => document.querySelector(".shell-card").getBoundingClientRect().left;
  /** The lines on the page: how far from the card's edge each starts, and where it ends. */
  const lines = () => {
    const found = new Map();
    for (const el of document.querySelectorAll('[data-slot="page-bar"] *')) {
      const style = getComputedStyle(el);
      const rule = getComputedStyle(el, "::before");
      if (el.matches("[data-top-row]") && el.checkVisibility() && Number(rule.opacity) > 0) {
        const [box, seen] = [el.getBoundingClientRect(), windowOf(el)];
        found.set(el, {
          start: box.left + parseFloat(rule.left) + parseFloat(rule.marginLeft) - cardEdge(),
          end: Math.min(box.right - parseFloat(rule.right), seen.right),
        });
      }
      const drawn = ["Top", "Bottom"].some(
        (side) =>
          style[`border${side}Width`] !== "0px" &&
          !/(, 0|\/ 0)\)$/.test(style[`border${side}Color`]),
      );
      if (!drawn) continue;
      if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const [box, seen] = [el.getBoundingClientRect(), windowOf(el)];
      found.set(el, {
        start: Math.max(box.left, seen.left) - cardEdge(),
        end: Math.min(box.right, seen.right),
      });
    }
    return found;
  };
  /** Waits for the charts that are drawn anew: each is under its own picture until then. During the
   * slide a chart is only fitted into its card, and it is drawn once the slide is over: a fold that is
   * held halfway has nothing to wait for. */
  const chartsDrawn = async () => {
    /** Not begun yet, or under way. */
    const waits = (el) =>
      el.querySelector(":scope > [inert]") !== null ||
      (el.closest("[data-page-folding]") === null &&
        Math.abs(el.offsetWidth - el.firstElementChild.offsetWidth) > 1);
    while ([...document.querySelectorAll("[data-settled-width]")].some(waits)) {
      for (const run of document.getAnimations())
        if (run.effect.target?.closest("[data-settled-width]")) run.finish();
      await frame();
    }
  };
  /** Ends the fades of what the last width had no room for, or has room for now. */
  const fitted = () => {
    for (const run of document.getAnimations())
      if (run.effect.target?.closest(".motion-fit")) run.finish();
  };
  /** Waits until no app on the page is being built. Its mark fades and goes by itself then: one that is
   * nearly gone at the press would be missed after it. */
  const appsBuilt = async () => {
    const mark = '[data-slot="page-bar"] [data-tile-badge="building"]';
    while ([...document.querySelectorAll(mark)].some((el) => el.checkVisibility())) {
      // A fold that is held halfway holds the fade of the mark too.
      for (const run of document.getAnimations())
        if (
          run.effect.target?.closest(mark) &&
          Number.isFinite(run.effect.getComputedTiming().endTime)
        )
          run.finish();
      await frame();
    }
  };
  window.__page = {
    /** Presses the sidebar's button and tells what does not stand where it stood. */
    async turn() {
      await chartsDrawn();
      await appsBuilt();
      fitted();
      if (!document.querySelector(".ui-shell").hasAttribute("data-folding")) {
        layers = new Map();
        for (const { one, other } of overlaps())
          layers.set(one, (layers.get(one) ?? new Set()).add(other));
      }
      const before = places();
      // As its copy says it: an app's name on its card changes with its state, also while it folds.
      const names = new Map([...before.keys()].map((el) => [el, nameOf(el)]));
      const shown = new Map([...before.keys()].map((el) => [el, shownOf(el)]));
      const ruled = lines();
      const wasCut = cutShort();
      // What is on its way already goes on from where it is held, until the page follows.
      const held = new Set(document.getAnimations());
      press();
      // The state turns once this script yields; held before that, the fold would be back at its start.
      await null;
      // The page follows some frames after the press; until it has, nothing on it moves either.
      for (let i = 0; i < 8; i += 1) {
        hold(0, held);
        await frame();
      }
      hold(0, held);
      const now = places();
      const off = [];
      const away = [];
      // What has gone, or stands elsewhere, may fade out as a copy where it stood: a card in another
      // cell of its grid, a table's column with no more room. A chart is covered by its own picture
      // while it is drawn anew. The icon of a switch changes with what it says, where it stands.
      const seenThere = (el, was) =>
        [...now].some(
          ([other, is]) =>
            is !== null &&
            (other.closest("[data-fold-copy], [data-settled-width] > [inert]") !== null ||
              (el.tagName === "svg" &&
                !el.isConnected &&
                other.parentElement?.matches("button"))) &&
            Math.abs(is.left - was.left) <= STILL &&
            Math.abs(is.top - was.top) <= STILL &&
            [names.get(el), nameOf(el)].includes(nameOf(other)),
        );
      for (const [el, was] of before) {
        const is = now.get(el);
        if (was === null || is === null) continue;
        if (seenThere(el, was)) continue;
        if (is === undefined) off.push(`${nameOf(el)} is gone`);
        else if (Math.abs(is.left - was.left) > STILL || Math.abs(is.top - was.top) > STILL)
          off.push(`${nameOf(el)} by ${(is.left - was.left) | 0}, ${(is.top - was.top) | 0}`);
        else if (Math.abs(is.right - was.right) > STILL)
          off.push(`the end of ${nameOf(el)} by ${(is.right - was.right) | 0}`);
        // What has fewer words now shows all it has left.
        else if (
          shown.get(el) > STILL &&
          shownOf(el) < Math.min(shown.get(el), el.getBoundingClientRect().width) / 2 - STILL
        )
          away.push(el);
      }
      const under = titleOver();
      if (under > STILL) off.push(`the conversation's title lies ${under | 0} px under a button`);
      // A line that starts with the page does so all the way.
      for (const [el, { start, end }] of lines()) {
        const was = ruled.get(el);
        if (was === undefined || Math.abs(was.start) >= 3) continue;
        if (Math.abs(start - was.start) > STILL)
          off.push(`the line of ${nameOf(el)} is ${(start - was.start) | 0} off the card's edge`);
        if (Math.abs(end - was.end) > STILL)
          off.push(`the line of ${nameOf(el)} ends ${(end - was.end) | 0} px off`);
      }
      // What the page shows since then (its lines are fewer now) is on the page, not on the sidebar.
      const edge = cardEdge();
      for (const [el, is] of now)
        if (is !== null && before.get(el) === undefined && is.left < edge - STILL)
          off.push(`${nameOf(el)} lies over the sidebar`);
      if (!wasCut && cutShort()) off.push("the conversation's title is cut short");
      // Lines that wrap to more have no room yet: they are not drawn over what is under them.
      for (const el of document.querySelectorAll('[data-slot="markdown"] > p')) {
        const next = el.nextElementSibling;
        if (next === null || !el.checkVisibility()) continue;
        const end = el.getBoundingClientRect().bottom - cutOf(el);
        const over = end - next.getBoundingClientRect().top;
        if (end > 0 && over > STILL) off.push(`${nameOf(el)} lies ${over | 0} over the next`);
      }
      // What has no room at the end either (a figure of a reply's line) goes at once.
      if (away.length > 0) {
        // Just before its end: a transition that has arrived is gone, and cannot be held again.
        await this.at(0.9999);
        for (const el of away) if (shownOf(el) > STILL) off.push(`${nameOf(el)} is cut away`);
        await this.at(0);
      }
      return { parts: before.size, off };
    },
    /** Presses the button at each of these times, and tells for every frame until the page stands
     * how far from the dock on its right the conversation is cut. */
    async dockApart(turns) {
      const column = document.querySelector("[data-session-column]");
      const dock = document.querySelector('.pk-dock[data-side="right"][data-state="open"]');
      const [apart, start, left] = [[], performance.now(), [...turns]];
      const shell = document.querySelector(".ui-shell");
      const last = turns.at(-1) + 250;
      while (performance.now() - start < last || shell.hasAttribute("data-folding")) {
        if (performance.now() - start >= left[0]) {
          left.shift();
          press();
          await null;
          const late = performance.now() + 40;
          while (performance.now() < late);
        }
        // After everything that follows the page's size has had its turn in this frame.
        await new Promise((done) =>
          requestAnimationFrame(() => {
            const laid = new ResizeObserver(() => {
              laid.disconnect();
              done();
            });
            laid.observe(document.body);
          }),
        );
        const { right } = column.getBoundingClientRect();
        const cut = /^inset\(\S+ (-?[\d.]+)px/.exec(getComputedStyle(column).clipPath)?.[1] ?? 0;
        apart.push(dock.getBoundingClientRect().left - right + Number(cut));
      }
      return apart;
    },
    /** The cards of a grid that lie over one another now, as far as one sees them, and don't at
     * rest, as the layers of a message box do. */
    over() {
      return overlaps()
        .filter(({ one, other }) => !layers.get(one)?.has(other))
        .map(({ one, other, size }) => `${nameOf(one)} and ${nameOf(other)}: ${size}`);
    },
    async at(part) {
      hold(part);
      await frame();
    },
    /** Presses the button on a machine so busy that the page gets its frame when the edge is nearly
     * there, and waits until the page's own way is `over` ms past its end, holding the last of it: at
     * more than none nobody was told of that end yet. */
    async late(over) {
      const busy = (until) => {
        while (performance.now() < until);
      };
      const shell = document.querySelector(".ui-shell");
      press();
      await new Promise((done) => requestAnimationFrame(done));
      const edge = document
        .querySelector(".shell-card")
        .getAnimations()
        .find((run) => run.transitionProperty === "--fold");
      const { endTime } = edge.effect.getComputedTiming();
      busy(performance.now() + endTime * 0.85);
      while (!shell.hasAttribute("data-page-folding"))
        await new Promise((done) => requestAnimationFrame(done));
      const end = performance.now() + endTime + over;
      while (performance.now() < end - 60) await frame();
      busy(end);
    },
    /** Presses the button that brings the dock back, and tells how much further than the card's edge
     * it was on its way, in the frame where that was most: 0 to 1. */
    async ahead() {
      const dock = document.querySelector('.pk-dock[data-side="right"]');
      const from = cardEdge();
      press();
      const ways = [];
      const shell = document.querySelector(".ui-shell");
      do {
        await frame();
        ways.push([1 - cardEdge() / from, innerWidth - dock.getBoundingClientRect().left]);
      } while (shell.hasAttribute("data-folding"));
      const whole = ways.at(-1)[1];
      return Math.max(...ways.map(([edge, shown]) => shown / whole - edge));
    },
    finish() {
      for (const run of document.getAnimations())
        if (run.playState === "paused" && run.effect.getComputedTiming().endTime !== Infinity)
          run.finish();
        else if (run.playState === "paused") run.play();
    },
    /**
     * Presses the button, and again after `turnAt` ms if that is given, and tells what went past
     * the place it came to rest at, or back behind the one it set out from, and which text was
     * cut through a line.
     */
    async past(turnAt) {
      const ways = new Map();
      const halved = new Set();
      const note = () => {
        for (const el of document.querySelectorAll('[data-slot="markdown"] > p')) {
          const rest = cutOf(el) % parseFloat(getComputedStyle(el).lineHeight);
          if (rest > STILL && parseFloat(getComputedStyle(el).lineHeight) - rest > STILL)
            halved.add(el);
        }
        for (const [el, at] of places())
          if (at !== null) ways.set(el, [...(ways.get(el) ?? []), at.left]);
      };
      press();
      if (turnAt !== undefined) {
        const until = performance.now() + turnAt;
        while (performance.now() < until) await frame();
        press();
        // Until the turn is drawn, everything goes on the way it went.
        await frame();
        await frame();
      }
      note();
      const until = performance.now() + 1200;
      while (performance.now() < until) {
        await new Promise((done) => requestAnimationFrame(done));
        note();
      }
      const off = [...halved].map((el) => `${nameOf(el)} is cut through a line`);
      for (const [el, way] of ways) {
        const [low, high] = [way[0], way.at(-1)].sort((a, b) => a - b);
        const far = Math.max(low - Math.min(...way), Math.max(...way) - high);
        if (far > STILL) off.push(`${nameOf(el)} by ${far | 0}`);
      }
      return { parts: ways.size, off };
    },
    /** How far the message box starts from the messages, in every frame of a turn. */
    async apart() {
      const seen = [];
      const left = (selector) =>
        [...document.querySelectorAll(selector)].at(-1).getBoundingClientRect().left;
      press();
      const until = performance.now() + 1200;
      while (performance.now() < until) {
        // The lines, not the message's box: of a message taller than the window the fold moves only
        // what is on screen.
        seen.push(left(".pk-prompt-input-group") - left('[data-slot="markdown"] p'));
        await new Promise((done) => requestAnimationFrame(done));
      }
      return seen;
    },
  };
}


function watchFrames() {
  const names = (el) =>
    `${el.tagName.toLowerCase()}${el.dataset?.slot ? `[${el.dataset.slot}]` : ""} "${(el.textContent ?? "").trim().slice(0, 40)}"`;
  const w = (window.__walk = { rows: [], news: [], t0: performance.now(), pressed: null });
  let last = "";
  const now = () => Math.round(performance.now() - w.t0);
  const loop = () => {
    const region = [...document.querySelectorAll('[data-find-region="conversation"]')].at(-1);
    if (region) {
      let v = region;
      while (v && !(v.scrollHeight > v.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(v).overflowY))) v = v.parentElement;
      const ps = [...region.querySelectorAll('[data-slot="markdown"] p')];
      const h = (s) => Math.round([...document.querySelectorAll(s)].at(-1)?.getBoundingClientRect().height ?? -1);
      const p80 = ps.at(-1)?.getBoundingClientRect();
      const row = [
        v ? Math.round(v.scrollTop) : null, v?.scrollHeight ?? null, v?.clientHeight ?? null,
        h(".pk-prompt-input-group"), ps.length, p80 ? Math.round(p80.top) : null,
        p80 ? Math.round(p80.height) : null,
        Math.round(document.querySelector(".shell-card")?.getBoundingClientRect().width ?? 0),
        document.querySelector(".ui-shell")?.hasAttribute("data-page-folding") ? "folding" : "", v?.hasAttribute("data-following") ? "follows" : "",
        [...document.querySelectorAll("[data-message-scroller-spacer]:not([hidden])")].map((el) => Math.round(el.getBoundingClientRect().height)).join(),
      ];
      const key = JSON.stringify(row);
      if (key !== last) { last = key; w.rows.push([now(), ...row]); }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  new MutationObserver((records) => {
    for (const { type, addedNodes, removedNodes, target, attributeName } of records) {
      if (type === "attributes") {
        if (target.closest?.('[data-slot="page-bar"]')) w.news.push([now(), "attr", attributeName, names(target).slice(0, 50), target.getAttribute(attributeName)]);
        continue;
      }
      for (const el of addedNodes) if (el instanceof HTMLElement && !el.closest("aside")) w.news.push([now(), "+", names(el), Math.round(el.getBoundingClientRect().height)]);
      for (const el of removedNodes) if (el instanceof HTMLElement) w.news.push([now(), "-", names(el), names(target)]);
    }
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-state", "hidden", "data-at-end", "data-following"] });
}


for (let k = 0; k < 14; k += 1) {
  test(`lanes part 2 ${k}`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1440, height: 860 });
    const pages = (await shellPages(page, `lanes_2_${k}`, "password123")).slice(0, 4);
    const script = `(${standInBridge})("darwin"); (${partsOfPage})(${STILL}); (${watchFrames})();`;
    await eachShellPage(page, pages, script, async (tab, entry) => {
      if (entry.name !== "conversation") return void (await tab.waitForTimeout(3000));
      await tab.setViewportSize({ width: 1440, height: 860 });
      await tab.waitForTimeout(400);
      await foldSidebar(tab, false);
      await tab.waitForTimeout(400);
      const at = await tab.evaluate(() => {
        const v = [...document.querySelectorAll('[data-slot="message-scroller-viewport"]')].find((el) => el.checkVisibility() && el.clientHeight > 0);
        return { t: Math.round(performance.now() - window.__walk.t0), short: v.scrollHeight - v.scrollTop - v.clientHeight, follows: v.hasAttribute("data-following") };
      });
      const { parts, off } = await tab.evaluate(() => window.__page.turn());
      const seen = await tab.evaluate((t) => ({ rows: window.__walk.rows.filter(([at]) => at > t - 6000), news: window.__walk.news.filter(([at]) => at > t - 3000).slice(0, 80) }), at.t);
      const odd = off.length > 0 || at.short > 1 || !at.follows;
      console.log(`WALK lanes 2.${k} parts ${parts} off ${off.length} ${JSON.stringify(at)} ${JSON.stringify(off.slice(0, 3))}`);
      if (odd || k === 0) console.log(`ROWS ${JSON.stringify(seen.rows.slice(-60))}\nNEWS ${JSON.stringify(seen.news)}`);
    });
  });
}
