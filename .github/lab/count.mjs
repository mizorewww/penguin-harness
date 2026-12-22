// count.mjs <NODE_V8_COVERAGE dir>: how many modules each process loaded, by package.
import fs from "node:fs"; import path from "node:path";
for (const f of fs.readdirSync(process.argv[2])) { const r = JSON.parse(fs.readFileSync(path.join(process.argv[2], f))).result; const by = new Map(); for (const { url } of r) { const k = /node_modules\/\.pnpm\/[^/]*\/node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(url)?.[1] ?? /(packages|library|plugins)\/[^/]+/.exec(url)?.[0] ?? (url.startsWith("node:") ? "node:" : url.slice(0, 50)); by.set(k, (by.get(k) ?? 0) + 1); }
 console.log(`== ${f}: ${r.length} modules`); for (const [k, v] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(String(v).padStart(7), k); }
