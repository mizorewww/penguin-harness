// prof.mjs <dir of .cpuprofile>: self time by where the code is, and the largest functions.
import fs from "node:fs"; import path from "node:path";
const kind = (u, f) => u === "" ? `(${f})`.replace("((", "(").replace("))", ")") : /^node:/.test(u) ? `node:internal ${u.replace("node:internal/", "").split("/").slice(0, 2).join("/")}` : (/node_modules\/\.pnpm\/[^/]*\/node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(u)?.[1]?.replace(/^/, "nm ") ?? (/(packages|library|plugins)\/[^/]+/.exec(u)?.[0] ?? u.slice(0, 60)));
for (const f of fs.readdirSync(process.argv[2]).filter((f) => f.endsWith(".cpuprofile"))) {
  const p = JSON.parse(fs.readFileSync(path.join(process.argv[2], f))); const by = new Map(), fn = new Map(); const node = new Map(p.nodes.map((n) => [n.id, n]));
  let total = 0; p.samples.forEach((id, i) => { const n = node.get(id), d = p.timeDeltas[i] / 1000; total += d; const c = n.callFrame, k = kind(c.url, c.functionName); by.set(k, (by.get(k) ?? 0) + d); const q = `${c.functionName || "(anonymous)"} ${c.url.slice(-70)}:${c.lineNumber}`; fn.set(q, (fn.get(q) ?? 0) + d); });
  if (total < 1500) continue;
  console.log(`== ${f} ${Math.round(total)} ms`);
  for (const [k, v] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 22)) console.log(String(Math.round(v)).padStart(7), k);
  console.log("  -- functions"); for (const [k, v] of [...fn].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(String(Math.round(v)).padStart(7), k);
}
