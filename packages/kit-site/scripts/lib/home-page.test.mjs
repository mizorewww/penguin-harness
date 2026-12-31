/**
 * What the home page says and shows (src/pages/home.tsx, src/home/).
 *
 * Given the apps' files,
 * Then the page's numbers are counted from them: the lines of all of them, with the drawings and what they
 *   share, and the code behind the kit's names they import, each of its files once. The notes for our own
 *   checks are no line of the Agent's.
 *
 * And no penguin of the app is on the page but the logo.
 */
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"

import { count, countApps } from "./app-lines.mjs"
import { codeLines, kitLines, reached } from "./kit-lines.mjs"

const src = path.join(import.meta.dirname, "../../src")

test("the apps are counted together, a part that two of them take once", () => {
  const app = 'import * as React from "react"\nimport { Button, type Color } from "@prismshadow/penguin-kit"\n\n// ui-allow raw-color: a note\nexport default () => <Button />\n'
  assert.deepEqual(count([app, app, "// a leaf\nexport const Leaf = null\n"]), { lines: 10, kit: kitLines(["Button"]) })
  const { lines, kit } = countApps()
  assert.ok(lines > 100 && kit > lines, `${lines} and ${kit}`)
})

test("the kit's lines are the code behind the names", () => {
  assert.equal(codeLines("// a\nconst a = 1\n\n/** b\n c */\nexport const b = () => <p>\n {/* note */}\n hi\n</p>\n"), 4)
  assert.equal(kitLines(["FieldLabel", "Field"]), kitLines(["Field"]))
  const files = reached(["Button"]).map((file) => path.basename(file))
  assert.ok(files.includes("button.tsx") && !files.includes("index.ts") && !files.some((file) => /test/.test(file)), files.join())
  assert.throws(() => kitLines(["NoSuchPart"]))
})

test("no penguin of the app is on the page", () => {
  const files = fs.readdirSync(path.join(src, "home"), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => path.join(src, "home", f))
  for (const file of [path.join(src, "pages/home.tsx"), ...files]) assert.doesNotMatch(fs.readFileSync(file, "utf8"), /AgentAvatar|avatars\/|penguin[-\w]*\.(svg|png|webp)/i, file)
})
