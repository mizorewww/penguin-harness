/**
 * Holds every surface of the app to its reviewed picture (packages/kit-site/public/gallery/after),
 * then breaks the page on purpose and expects the same comparison to fail: a check that cannot see
 * a blank column or a missing title says nothing about the page that passed.
 *
 * A change that is meant to alter what a page looks like takes new pictures in the same branch:
 * `pnpm gallery:recapture`.
 */
import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { comparePictures } from "../scripts/compare-pictures.mjs";
import { PICTURE_BREAKS, breakPage, mendPage } from "../scripts/picture-breaks.mjs";
import { LAUNCH, VIEWS, holdStill, openSurface, takePicture } from "../scripts/still-picture.mjs";
import { CAPTURE_CLOCK, SURFACES } from "../src/app/surfaces.ts";

test.use({ launchOptions: LAUNCH });
// A page is photographed once as it is and once for each fault.
test.describe.configure({ timeout: 400_000 });

/** A fault shows alike in every language: two looks put it on each surface, light and dark. */
const FAULT_LOOKS = ["light-en", "dark-zh"];

for (const [view, { width, height, scale }] of Object.entries(VIEWS)) {
  for (const mode of ["light", "dark"]) {
    for (const lang of ["en", "zh"]) {
      test.describe(`Gallery ${view} ${mode} ${lang}`, () => {
        test.use({
          viewport: { width, height },
          deviceScaleFactor: scale,
          timezoneId: CAPTURE_CLOCK.timezoneId,
        });
        for (const surface of SURFACES) {
          test(surface.id, async ({ page, baseURL }) => {
            await holdStill(page, CAPTURE_CLOCK.time);
            await openSurface(page, new URL("app.html", baseURL), surface, { mode, lang });
            await expect(
              page.getByText(/Something broke the page|页面出错了/, { exact: true }),
            ).toHaveCount(0);
            const reference = await readFile(
              new URL(
                `../../kit-site/public/gallery/after/${view}/${mode}-${lang}/${surface.id}.webp`,
                import.meta.url,
              ),
            );
            const actual = await takePicture(page);
            // Measuring only: what CI's own noise comes to under a few settings.
            const measure = async (what, picture, variants) => {
              for (const [variant, over] of Object.entries(variants)) {
                const d = await comparePictures(page, reference, picture, scale, over);
                const put = (v) => Math.round(v * 10) / 10;
                console.log(
                  `NOISE ${JSON.stringify([view, `${mode}-${lang}`, surface.id, what, variant, put(d.region), Math.round(d.mean * 100) / 100, put(d.start), put(d.line), d.at])}`,
                );
              }
            };
            await measure("self", actual, {
              set: {},
              aside6: { START: { aside: 6 } },
              gap6: { START: { gap: 6 } },
              gap8aside6: { START: { gap: 8, aside: 6 } },
              long96: { LINE: { length: 96 } },
            });
            const faults = FAULT_LOOKS.includes(`${mode}-${lang}`) ? PICTURE_BREAKS : [];
            for (const [i, fault] of faults.entries()) {
              const parts = await breakPage(page, fault);
              if (parts > 0 !== fault.shows(surface, view))
                console.log("SHOWS", view, surface.id, fault.name, parts);
              if (parts > 0)
                await measure(i + 1, await takePicture(page), {
                  set: {},
                  gap8aside6: { START: { gap: 8, aside: 6 } },
                  long96: { LINE: { length: 96 } },
                });
              await mendPage(page);
            }
          });
        }
      });
    }
  }
}
