/**
 * An app's folder as each of its requests asks for it (src/store.ts, currentFolder):
 *
 * - Given nothing changed, then no source file is read again, and the app's own data
 *   (state.json) does not count as a change.
 * - Given any change, then the next answer is what is on disk: a file of the same size with its old
 *   time put back, one moved over another, one added, one deleted, one that becomes a link, a
 *   package.json behind a link, an icon that is no part of the source.
 * - Given a disk whose clock ticks every two seconds, then two edits within one tick are both seen.
 * - Given an edit while the folder is being read, then what was read is not kept.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentFolder, readFolder } from "../src/store.js";

const SVG = (d: string) => `<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`;
let dir: string;
const at = (rel: string) => path.join(dir, rel);
const ask = () => currentFolder(dir, "board");

beforeEach(async () => {
  dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "current-folder-")));
  await fs.mkdir(at("ui"));
  await fs.mkdir(at(".art"));
  const pkg = { name: "board", version: "1.0.0", penguin: { icon: ".art/icon.svg" } };
  await fs.writeFile(at("package.json"), JSON.stringify(pkg));
  await fs.writeFile(at("index.ts"), "export const n = 1;");
  await fs.writeFile(at("ui/app.js"), "let a = 1;");
  await fs.writeFile(at(".art/icon.svg"), SVG("M0 0h1"));
  // Whole seconds, so that a test can put them back exactly.
  for (const rel of ["index.ts", "ui/app.js"])
    await fs.utimes(at(rel), 1_700_000_000, 1_700_000_000);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(dir, { recursive: true, force: true });
});

/** The files have lain there for a minute. */
function settled() {
  const now = Date.now.bind(Date);
  vi.spyOn(Date, "now").mockImplementation(() => now() + 60_000);
}

describe("an app's folder, asked for again and again", () => {
  it("is not read again while nothing changes", async () => {
    settled();
    const first = await ask();
    expect(first).toEqual(await readFolder(dir, "board"));
    const read = vi.spyOn(fs, "readFile");
    expect(await ask()).toEqual(first);
    await fs.writeFile(at("state.json"), "{}");
    expect(await ask()).toEqual(first);
    expect(read).not.toHaveBeenCalled();
  });

  const changes: Record<string, () => Promise<unknown>> = {
    "a file of the same size, its old time put back": async () => {
      const { atime, mtime } = await fs.stat(at("index.ts"));
      await fs.writeFile(at("index.ts"), "export const n = 2;");
      await fs.utimes(at("index.ts"), atime, mtime);
    },
    "a file moved over another": async () => {
      const { atime, mtime } = await fs.stat(at("ui/app.js"));
      await fs.writeFile(at(".art/next"), "let a = 2;");
      await fs.utimes(at(".art/next"), atime, mtime);
      await fs.rename(at(".art/next"), at("ui/app.js"));
    },
    "a file added": () => fs.writeFile(at("ui/more.js"), ""),
    "a file deleted": () => fs.rm(at("ui/app.js")),
    "a file renamed": () => fs.rename(at("ui/app.js"), at("ui/main.js")),
    "a file that becomes a link": async () => {
      await fs.rename(at("ui/app.js"), at(".art/app.js"));
      await fs.symlink(at(".art/app.js"), at("ui/app.js"));
    },
    "the package.json": () => fs.writeFile(at("package.json"), JSON.stringify({ name: "other" })),
    "an icon that is no part of the source": () => fs.writeFile(at(".art/icon.svg"), SVG("M1 1h1")),
  };
  for (const [what, change] of Object.entries(changes)) {
    it(`is read again after: ${what}`, async () => {
      settled();
      const before = await ask();
      await change();
      const after = await ask();
      expect(after).not.toEqual(before);
      expect(after).toEqual(await readFolder(dir, "board"));
    });
  }

  it("sees a package.json change behind its link", async () => {
    await fs.rename(at("package.json"), at(".art/package.json"));
    await fs.symlink(at(".art/package.json"), at("package.json"));
    settled();
    expect((await ask())?.pkg.name).toBe("board");
    await fs.writeFile(at(".art/package.json"), JSON.stringify({ name: "other" }));
    expect((await ask())?.pkg.name).toBe("other");
  });

  it("sees two edits within one tick of a coarse clock", async () => {
    const lstat = fs.lstat.bind(fs) as (file: string, how: object) => Promise<object>;
    const tick = 2_000_000_000n;
    vi.spyOn(fs, "lstat").mockImplementation((async (file: string, how: object) => {
      const stat = (await lstat(file, how)) as { mtimeNs: bigint; ctimeNs: bigint };
      const time = (stat.ctimeNs / tick) * tick;
      const ms = time / 1_000_000n;
      return Object.assign(stat, { mtimeNs: time, ctimeNs: time, mtimeMs: ms, ctimeMs: ms });
    }) as never);
    const seen = new Set<string>();
    for (let n = 0; n < 10; n++) {
      await fs.writeFile(at("index.ts"), `export const n = ${n};`);
      const folder = await ask();
      expect(folder).toEqual(await readFolder(dir, "board"));
      seen.add(folder!.revision);
    }
    expect(seen.size).toBe(10);
  });

  it("does not keep what was read while a file changed", async () => {
    settled();
    const readFile = fs.readFile.bind(fs) as (...args: unknown[]) => Promise<Buffer>;
    let edited = false;
    vi.spyOn(fs, "readFile").mockImplementation((async (file: string, ...how: unknown[]) => {
      const body = await readFile(file, ...how);
      if (!edited && file.endsWith("index.ts")) {
        edited = true;
        await fs.writeFile(file, "export const n = 2;");
      }
      return body;
    }) as never);
    const old = await ask();
    expect(edited).toBe(true);
    const now = await ask();
    expect(now?.revision).not.toBe(old?.revision);
    expect(now).toEqual(await readFolder(dir, "board"));
  });

  it("is no app once its package.json is gone, and one again when it is back", async () => {
    settled();
    const before = await ask();
    await fs.rename(at("package.json"), at(".art/package.json"));
    expect(await ask()).toBeNull();
    await fs.rename(at(".art/package.json"), at("package.json"));
    expect(await ask()).toEqual(before);
  });
});
