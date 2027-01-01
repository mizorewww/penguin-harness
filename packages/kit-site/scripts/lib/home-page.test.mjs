/**
 * What stands in the home page's files (src/pages/home.tsx, src/home/).
 *
 * Given the home page,
 * Then no penguin of the app is on it: the logo is the only one.
 * And each part that it names is a page of the docs, so that its name leads somewhere.
 */
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"

const src = path.join(import.meta.dirname, "../../src")
const home = fs.readFileSync(path.join(src, "pages/home.tsx"), "utf8")

test("no penguin of the app is on the page", () => {
  const files = fs.readdirSync(path.join(src, "home"), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => path.join(src, "home", f))
  assert.ok(files.length)
  for (const text of [home, ...files.map((file) => fs.readFileSync(file, "utf8"))]) assert.doesNotMatch(text, /AgentAvatar|avatars\/|penguin[-\w]*\.(svg|png|webp)/i)
})

test("each part that is named has its page", () => {
  const pages = [...home.matchAll(/page: "([\w-]+)"/g)].map(([, page]) => page)
  assert.equal(pages.length, 8)
  for (const page of pages) assert.ok(fs.existsSync(path.join(src, `content/components/${page}.mdx`)), page)
})
