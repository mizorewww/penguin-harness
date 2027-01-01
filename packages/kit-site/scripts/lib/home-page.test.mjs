/**
 * What stands in the home page's files (src/pages/home.tsx, src/home/).
 *
 * Given the home page,
 * Then no penguin of the app is on it: the logo is the only one.
 * And each part that it names can be imported from the kit by that very name, and its link leads to the page
 *   of the file that it comes from.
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

test("each part that is named can be imported by its name, and has its page", () => {
  const named = [...home.matchAll(/name: "(\w+)", page: "([\w-]+)"/g)]
  assert.equal(named.length, 8)
  const kit = path.join(src, "../../kit/src")
  const index = fs.readFileSync(path.join(kit, "index.ts"), "utf8")
  for (const [, name, page] of named) {
    assert.ok(index.includes(`export * from "./components/${page}"`), `the kit has no ${page}`)
    const lists = [...fs.readFileSync(path.join(kit, `components/${page}.tsx`), "utf8").matchAll(/^export \{([^}]*)\}/gm)]
    const names = lists.flatMap(([, list]) => list.split(",").map((one) => one.trim()))
    assert.ok(names.includes(name), `<${name} /> can't be imported from the kit`)
    assert.ok(fs.existsSync(path.join(src, `content/components/${page}.mdx`)), `${page} has no page`)
  }
})
