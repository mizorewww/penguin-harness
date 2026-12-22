/**
 * No rule goes on from `:last-child` (or `:first-child`, `:only-child`) to an element it does not
 * name, as `tr:last-child > *` does. The browser remembers, for each such pseudo-class, what the
 * rules keyed on it can reach. One rule that can reach any element makes it restyle everything
 * inside every element, anywhere in the app, that becomes or stops being a last child: a whole
 * transcript, when a button mounts beside it. Give the parent a variable that the child reads.
 */
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const PACKAGES = fileURLToPath(new URL("../..", import.meta.url))
const SHEETS = ["kit/src", "ui/src", "web/src"].flatMap((dir) =>
  readdirSync(join(PACKAGES, dir), { recursive: true, encoding: "utf8" })
    .filter((rel) => rel.endsWith(".css"))
    .map((rel) => join(dir, rel))
)

/** The structural pseudo-class, a combinator (or a Tailwind `_`), then a compound that names nothing. */
const OPEN_ENDED =
  /:(?:last|first|only)-child\)?(?:\s*[>+~]\s*|[\s_]+)(?:\*|:(?!:|is\(|where\())[^,{\]]*/g

const openEnded = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "").match(OPEN_ENDED) ?? []

describe("rules keyed on a last child", () => {
  it("name what they reach", () => {
    expect(SHEETS.length).toBeGreaterThan(0)
    const found = SHEETS.flatMap((rel) =>
      openEnded(readFileSync(join(PACKAGES, rel), "utf8")).map((rule) => `${rel}: ${rule}`)
    )
    expect(found).toEqual([])
  })

  it("the check sees the shapes that did it", () => {
    expect(openEnded(".a { @apply [&_tr:last-child>*]:shadow-none; }")).toHaveLength(1)
    expect(openEnded(".b > blockquote:last-child > :last-child::after {}")).toHaveLength(1)
    expect(openEnded(".c tr:last-child {} .c > :last-child {} .c > ul:last-child > li {}")).toEqual([])
  })
})
