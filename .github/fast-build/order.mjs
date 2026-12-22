// order.mjs <build.ndjson>: every shipped plugin's own build has ended before the desktop app's starts.
import fs from "node:fs";
const start = new Map(), end = new Map(); let i = 0;
for (const line of fs.readFileSync(process.argv[2], "utf8").split("\n")) {
  i++; let e; try { e = JSON.parse(line); } catch { continue; }
  if (e.name !== "pnpm:lifecycle" || e.stage !== "build") continue;
  const at = /(packages|library|plugins)\/[^/]+$/.exec(e.wd ?? e.depPath ?? "")?.[0]; if (!at) continue;
  if (e.script) start.set(at, i); if ("exitCode" in e) end.set(at, i);
}
const desktop = start.get("packages/desktop"); if (!desktop) throw new Error("no desktop build in the log");
const plugins = [...start.keys()].filter((k) => k.startsWith("plugins/"));
const late = plugins.filter((k) => !(end.get(k) < desktop));
console.log(`${plugins.length} plugin builds, ${plugins.length - late.length} ended before the desktop app's started`);
if (process.argv[3] === "check" && late.length) { console.log("late:", late.join(" ")); process.exit(1); }
