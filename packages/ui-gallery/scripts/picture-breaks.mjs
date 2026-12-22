/**
 * Deliberate faults, each of which the picture check must see on every surface that shows the
 * thing it breaks (e2e/kit-snapshots.spec.mjs puts them on the page it has just compared). A
 * comparison that lets one through is too loose, whatever it says about an unbroken page.
 *
 * `shows` says where the thing is on screen, and the page has to agree: a renamed part must not
 * quietly take its fault out of the check. `parts` finds it, `only` takes one of the parts instead
 * of all, `style` breaks what was taken, and `onto` lays it over the first of those parts.
 */

/** A plugin's own app fills the page, in an iframe: its title is none of ours. */
const framed = (surface) => surface.route.startsWith("/apps?app=");
/** On a phone Settings opens on its categories: rows of the sidebar's kind, under no title. */
const categories = (surface, view) => view === "phone" && surface.id === "settings";
const HIDDEN = { visibility: "hidden" };

export const PICTURE_BREAKS = [
  { name: "the main column blank", parts: "main > *", style: HIDDEN, shows: () => true },
  {
    name: "no page title",
    parts: 'h1, [data-slot$="header-title"]',
    style: HIDDEN,
    // Storage opens at a card further down, its title scrolled away.
    shows: (surface, view) =>
      !framed(surface) && !categories(surface, view) && surface.id !== "settings-storage",
  },
  {
    name: "no composer",
    parts: '[data-slot="prompt-input"]',
    style: HIDDEN,
    shows: (surface) => surface.group === "conversation" || surface.id === "company-channel",
  },
  {
    name: "a sidebar row half over the one above it",
    parts: '[data-sidebar="menu-item"]',
    only: 2,
    style: { translate: "0 -50%" },
    shows: (surface, view) =>
      categories(surface, view) || (view === "desktop" && !surface.signedOut),
  },
  {
    name: "the header's buttons under the window's",
    parts: '[data-slot="page-header-actions"]',
    onto: '[data-slot="window-nav"] button',
    shows: (surface) => Boolean(surface.window),
  },
];

/** Puts a fault on the page and returns how many of its parts are on screen; `mendPage` undoes it. */
export function breakPage(page, { parts, only, style = {}, onto }) {
  return page.evaluate(
    ({ parts, only, style, onto }) => {
      const shown = (selector) =>
        [...document.querySelectorAll(selector)].filter((el) => {
          const box = el.getBoundingClientRect();
          return (
            el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
            Math.min(box.width, box.height) > 2 &&
            box.bottom > 0 &&
            box.right > 0 &&
            box.top < innerHeight &&
            box.left < innerWidth
          );
        });
      const found = shown(parts);
      const taken = only === undefined ? found : found.slice(only, only + 1);
      const at = onto && shown(onto)[0]?.getBoundingClientRect();
      const from = taken[0]?.getBoundingClientRect();
      if (at && from) style = { translate: `${at.x - from.x}px ${at.y - from.y}px` };
      globalThis.mendPicture = taken.map((el) => {
        const was = el.style.cssText;
        const put = (styles) => {
          for (const [name, value] of Object.entries(styles))
            el.style.setProperty(name, value, "important");
        };
        put({ transition: "none", ...style });
        return () => {
          el.style.cssText = was;
          put({ transition: "none" });
          // Laid out once without a transition, the part is back at once and does not glide there.
          el.getBoundingClientRect();
          el.style.cssText = was;
        };
      });
      return Object.keys(style).length > 0 ? taken.length : 0;
    },
    { parts, only, style, onto },
  );
}

export function mendPage(page) {
  return page.evaluate(() => globalThis.mendPicture.forEach((mend) => mend()));
}
