/**
 * The marks that come and go on a whole page (`data-arriving`, `data-pane`, `data-composer-held`)
 * restyle only what they are about. The browser keeps, for each attribute, what the rules keyed on
 * it can reach, and it keeps that coarsely: of `:not([data-arriving] *)` it remembers "anything
 * inside", and of a rule that ends in `[data-slot=x]` "anything with a data-slot". Either restyled
 * a long conversation as a whole each time a page came or went. Such a rule ends in a class.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "./helpers/roots";

const MARKS = "data-(?:arriving|pane|leaving|stands|composer-held|page-switch|page-wait)";
/** Every stylesheet, and every file that can hold a class name. */
const SOURCES = [
  "packages/kit/src",
  "packages/ui/src",
  "packages/web/src",
  "library",
  "plugins",
].flatMap((dir) =>
  execFileSync("git", ["ls-files", "--", dir], { cwd: REPO_ROOT, encoding: "utf8" })
    .split("\n")
    .filter((file) => /\/src\/.*\.(css|tsx?)$/.test(file) && !/\/test\//.test(file)),
);

/** Rules, in a sheet or a class name, that go on from a mark to an element they name by no class. */
function coarse(source: string): string[] {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, "");
  return [
    ...(text.match(new RegExp(`:not\\(\\[${MARKS}[^)]*\\][\\s_]\\*\\)`, "g")) ?? []),
    ...(text.match(
      new RegExp(`\\[${MARKS}\\](?:_|\\s+(?=[^{};\\n]*\\{))[^\\s{"]*\\[data-slot[^\\s{"]*`, "g"),
    ) ?? []),
  ];
}

describe("the marks on a page", () => {
  it("reach what they are about by its class", () => {
    expect(SOURCES.length).toBeGreaterThan(500);
    const found = SOURCES.flatMap((file) => {
      const path = join(REPO_ROOT, file);
      // A file deleted and not committed yet is still listed.
      return existsSync(path)
        ? coarse(readFileSync(path, "utf8")).map((rule) => `${file}: ${rule}`)
        : [];
    });
    expect(found).toEqual([]);
  });

  it("the check sees the shapes that did it", () => {
    expect(coarse(".a:not([data-arriving] *) {}")).toHaveLength(1);
    expect(coarse('"[&:not([data-arriving]_*)]:starting:opacity-0"')).toHaveLength(1);
    expect(
      coarse('"[&[data-composer-held]_[data-pane]_:is([data-slot=x])]:opacity-0"'),
    ).toHaveLength(1);
    expect(coarse("[data-pane] [data-slot=x] {}")).toHaveLength(1);
    expect(coarse('"[&[data-composer-held]_[data-pane]_.chat-foot]:opacity-0"')).toEqual([]);
    expect(coarse("[data-arriving] .motion-fit {}")).toEqual([]);
  });
});
