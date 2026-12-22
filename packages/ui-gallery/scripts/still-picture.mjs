/**
 * What makes a picture of a Gallery frame the same on any day and any machine. Used by the capture
 * script (kit-site's capture-gallery.mjs) and by the comparison with what it took
 * (e2e/kit-snapshots.spec.mjs).
 */

/**
 * Prepares a page for its pictures, its iframes too; once, before it opens anything.
 *
 * Its date stays at `time`, and nothing else of its clock does. Playwright's own fixed clock also
 * replaces the timers, the animation frames and `performance.now`, which it carries on from one
 * page load to the next: a page that times its settling by them then settles elsewhere.
 *
 * And it counts what its workers have been asked and not yet answered (`workersOwe`, read by
 * `settled`): code takes its colours from one, which on a busy machine outlasts any pause.
 */
export async function holdStill(page, time) {
  await page.addInitScript((at) => {
    globalThis.Date = new Proxy(Date, {
      construct: (target, args, newTarget) =>
        Reflect.construct(target, args.length === 0 ? [at] : args, newTarget),
      apply: (target) => new target(at).toString(),
      get: (target, key) => (key === "now" ? () => at : Reflect.get(target, key)),
    });

    const asked = new Map();
    globalThis.workersOwe = () => [...asked.values()].reduce((sum, ids) => sum + ids.size, 0);
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (question, ...rest) {
      if (question?.id !== undefined) {
        if (!asked.has(this)) {
          asked.set(this, new Set());
          this.addEventListener("message", (answer) => asked.get(this).delete(answer.data?.id));
          this.addEventListener("error", () => asked.get(this).clear());
        }
        asked.get(this).add(question.id);
      }
      return postMessage.call(this, question, ...rest);
    };
  }, Date.parse(time));
}

const STEP_MS = 100;

/**
 * What the page and its iframes have drawn, in numbers; null while an iframe is still empty or a
 * worker owes an answer.
 */
async function drawn(page) {
  try {
    const frames = await Promise.all(
      page.frames().map((frame) =>
        frame.evaluate(() => ({
          loaded: document.readyState === "complete" && !globalThis.workersOwe?.(),
          elements: document.querySelectorAll("*").length,
          text: document.body.innerText.length,
        })),
      ),
    );
    if (frames.some((frame) => !frame.loaded || frame.text === 0)) return null;
    return frames.map((frame) => `${frame.elements}:${frame.text}`).join(" ");
  } catch {
    // An iframe left or navigated during the reading.
    return null;
  }
}

/**
 * Waits until a frame has stopped changing: the page's lazy code, its data, and a plugin's own app
 * in an iframe all land after `data-gallery-ready`. Playwright's `networkidle` does not say this:
 * it is reached before a lazy page has attached its iframe, and at times is never reached once it
 * has.
 *
 * Returns once `quiet` ms of readings in a row are the same. Each reading waits for the page's
 * main thread, so a busy page is given longer. A page still changing after `limit` ms is left as
 * it is: the picture then shows it.
 */
export async function settled(page, { quiet = 1500, limit = 30_000 } = {}) {
  const until = Date.now() + limit;
  let last = null;
  let still = 0;
  while (still < quiet && Date.now() < until) {
    await page.waitForTimeout(STEP_MS);
    const now = await drawn(page);
    still = now !== null && now === last ? still + STEP_MS : 0;
    last = now;
  }
}

/**
 * How the browser is started. On Linux, headless Chromium fits glyphs to whole pixels, which makes
 * text run wider than on macOS until a line breaks at another word; without hinting both lay it out
 * alike. Elsewhere the flag changes nothing.
 */
export const LAUNCH = { args: ["--font-render-hinting=none"] };

/** The windows a surface is photographed in: CSS pixels, and device pixels to each. */
export const VIEWS = {
  desktop: { width: 1440, height: 900, scale: 1 },
  phone: { width: 390, height: 844, scale: 2 },
};

/**
 * Opens a surface of the Gallery as its picture shows it, on the capture's date, and waits until
 * the page stands still. `base` is the served framed document (`…/app.html`); the page's own
 * context gives the window (`VIEWS`) and the timezone (`CAPTURE_CLOCK`). A page opened before
 * keeps its date, so one page can be led through many surfaces.
 */
export async function openSurface(page, base, surface, { mode, lang, quiet } = {}) {
  const url = new URL(base);
  const { route, signedOut, open, window, company } = surface;
  const query = {
    route,
    mode,
    lang,
    still: "1",
    auth: signedOut && "out",
    open,
    window,
    company: company && "1",
  };
  for (const [name, value] of Object.entries(query)) if (value) url.searchParams.set(name, value);
  // A machine at work on other things is slow, not wrong.
  const timeout = 120_000;
  await page.goto(url.href, { waitUntil: "load", timeout });
  await page.waitForSelector("html[data-gallery-ready]", { timeout });
  // A surface that opens Settings is not ready until its page is on screen.
  if (open) await page.waitForSelector("[data-settings-page]", { timeout });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await settled(page, { quiet });
}

/** The picture itself, with what loops for ever (a spinner, a shimmer) at the start of its loop. */
export function takePicture(page) {
  return page.screenshot({ animations: "disabled" });
}
