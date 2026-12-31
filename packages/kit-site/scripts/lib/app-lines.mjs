/**
 * Counts what the home page says of the apps it shows, all of them together: the lines the Agent wrote,
 * drawings included, and the lines of the kit behind the parts they import (kit-lines.mjs), a part that
 * several take once. Counted as the site is built (vite.config.ts), so a number on the page is never older
 * than the code.
 */
import fs from "node:fs"
import path from "node:path"

import { agentCode } from "../../src/home/agent-code.ts"
import { kitLines } from "./kit-lines.mjs"

const apps = path.join(import.meta.dirname, "../../src/home/apps")

const taken = (text) => (text.match(/import \{([^}]*)\} from "@prismshadow\/penguin-kit"/)?.[1] ?? "").split(",").map((name) => name.trim())

/** @param {string[]} texts the files, whole */
export function count(texts) {
  const names = [...new Set(texts.flatMap(taken))].filter((name) => name && !name.startsWith("type "))
  return { lines: texts.reduce((sum, text) => sum + agentCode(text).split("\n").length, 0), kit: kitLines(names) }
}

export const countApps = () => count(fs.readdirSync(apps, { recursive: true }).filter((file) => /\.tsx?$/.test(file)).map((file) => fs.readFileSync(path.join(apps, file), "utf8")))
