/**
 * How far two pictures of one page are apart: what the picture check fails on
 * (e2e/kit-snapshots.spec.mjs) and what tells the capture script which pictures are out of date
 * (kit-site's capture-gallery.mjs).
 *
 * Both pictures are averaged over cells of 8 CSS px, so WebP and antialiasing drop out. A cell
 * counts as changed by how far it lies outside the colours of its counterpart and that one's
 * neighbours to the left and right: text drawn on another system runs a few pixels ahead or
 * behind, and a nudge of less than a cell along the line is no change. Up or down, any is.
 *
 * Two numbers come out, 0 to 255. `region` is the mean of the worst stretch of 48 × 24 px, about a
 * word of text or a small button, and `at` its corner: a fault in one place shows there however
 * much of the page is right. `mean` is that of the whole picture: a plane that took another
 * colour, too faint to stand out anywhere, shows there.
 */
const CELL = 8;
const REGION = { cols: 6, rows: 3 };

/**
 * Measured on 22 December 2026 over 32 surfaces, two windows, light and dark, two languages.
 * CI's Linux against the pictures taken on macOS: region 16.6 at most (a word that wraps
 * elsewhere), 9.5 for nine in ten; mean 2.0 at most. The faults of picture-breaks.mjs: region 29
 * at least (a short title gone), 36 where sidebar rows overlap, 67 without a composer.
 */
export const LIMITS = { region: 24, mean: 3 };

/** Too far apart to be the same page. */
export function pictureFails(drift) {
  return drift.region > LIMITS.region || drift.mean > LIMITS.mean;
}

/**
 * The page has moved, though the check may still let it pass: time for a new picture. On one
 * machine the same page comes out at region 5.4 and mean 0.6 at most.
 */
export function pictureMoved(drift) {
  return drift.region > LIMITS.region / 2 || drift.mean > LIMITS.mean / 2;
}

/**
 * Compares a WebP (the reference) with a PNG in `page`, any page: the pictures are decoded and
 * read there. `scale` is device pixels to a CSS pixel. Null when the sizes differ.
 */
export function comparePictures(page, reference, actual, scale) {
  return page.evaluate(
    async ({ sources, step, cell, region }) => {
      const cells = async (source) => {
        const image = new Image();
        image.src = source;
        await image.decode();
        const { width, height } = image;
        const g = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
        g.drawImage(image, 0, 0);
        const { data } = g.getImageData(0, 0, width, height);
        const cols = Math.ceil(width / step);
        const rows = Math.ceil(height / step);
        const colour = new Float64Array(cols * rows * 3);
        const count = new Float64Array(cols * rows);
        for (let y = 0; y < height; y++)
          for (let x = 0; x < width; x++) {
            const at = Math.floor(y / step) * cols + Math.floor(x / step);
            const pixel = (y * width + x) * 4;
            for (let c = 0; c < 3; c++) colour[at * 3 + c] += data[pixel + c];
            count[at]++;
          }
        return {
          width,
          height,
          cols,
          rows,
          colour: colour.map((v, i) => v / count[Math.floor(i / 3)]),
        };
      };
      const [a, b] = await Promise.all(sources.map(cells));
      if (a.width !== b.width || a.height !== b.height) return null;
      const { cols, rows } = a;
      // How far a cell of `one` lies outside what the same cell of `other` and its neighbours span.
      const outside = (one, other, x, y) => {
        let worst = 0;
        for (let c = 0; c < 3; c++) {
          const span = [x - 1, x, x + 1]
            .filter((at) => at >= 0 && at < cols)
            .map((at) => other.colour[(y * cols + at) * 3 + c]);
          const value = one.colour[(y * cols + x) * 3 + c];
          worst = Math.max(worst, Math.min(...span) - value, value - Math.max(...span));
        }
        return worst;
      };
      // Sums over the rectangle from the corner to each cell, so a region's sum is four look-ups.
      const sums = new Float64Array((cols + 1) * (rows + 1));
      const sum = (x, y) => sums[y * (cols + 1) + x];
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const gap = Math.max(outside(a, b, x, y), outside(b, a, x, y));
          sums[(y + 1) * (cols + 1) + x + 1] = gap + sum(x, y + 1) + sum(x + 1, y) - sum(x, y);
        }
      const found = { region: 0, at: [0, 0], mean: sum(cols, rows) / (cols * rows) };
      for (let y = 0; y + region.rows <= rows; y++)
        for (let x = 0; x + region.cols <= cols; x++) {
          const [right, below] = [x + region.cols, y + region.rows];
          const total = sum(right, below) - sum(right, y) - sum(x, below) + sum(x, y);
          const mean = total / (region.cols * region.rows);
          if (mean > found.region) Object.assign(found, { region: mean, at: [x * cell, y * cell] });
        }
      return found;
    },
    {
      sources: [
        `data:image/webp;base64,${reference.toString("base64")}`,
        `data:image/png;base64,${actual.toString("base64")}`,
      ],
      step: CELL * scale,
      cell: CELL,
      region: REGION,
    },
  );
}
