// why.mjs <dump>: the text of every difference cmpapp.mjs wrote to <dump>/a and <dump>/b
import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process";
const [A, B] = ["a", "b"].map((d) => path.join(process.argv[2], d));
const cut = (t) => (t.length > 220 ? `${t.slice(0, 220)}…` : t);
if (!fs.existsSync(A)) { console.log("no difference to explain"); process.exit(0); }
for (const e of fs.readdirSync(A, { recursive: true, withFileTypes: true })) {
  if (!e.isFile()) continue;
  const a = path.join(e.parentPath, e.name), rel = path.relative(A, a), b = path.join(B, rel);
  if (!fs.existsSync(b)) continue;
  console.log(`--- ${rel}`);
  const [x, y] = [a, b].map((f) => fs.readFileSync(f));
  if (/\.map$/.test(rel)) {
    const [m, n] = [x, y].map((t) => JSON.parse(t));
    console.log(`  sources ${m.sources.length} ${n.sources.length}, mappings ${m.mappings === n.mappings ? "same" : "differ"}`);
    const by = new Map(m.sources.map((s, i) => [s, m.sourcesContent?.[i]]));
    n.sources.forEach((s, i) => { if (!by.has(s)) console.log("  only b:", s); else { if (by.get(s) !== n.sourcesContent?.[i]) console.log("  text differs:", s); by.delete(s); } });
    for (const s of by.keys()) console.log("  only a:", s);
    if (m.sources.join() !== n.sources.join() && m.sources.slice().sort().join() === n.sources.slice().sort().join()) console.log("  same sources, another order");
  } else if (/metafile.*\.json$/.test(rel)) {
    const flat = (t) => { const o = new Map(), m = JSON.parse(t); for (const [k, v] of Object.entries(m.inputs)) o.set(`in ${k}`, JSON.stringify(v)); for (const [k, v] of Object.entries(m.outputs)) { for (const [i, w] of Object.entries(v.inputs)) o.set(`out ${k} < ${i}`, JSON.stringify(w)); o.set(`out ${k}`, JSON.stringify({ ...v, inputs: 0 })); } return o; };
    const [m, n] = [flat(x), flat(y)]; let c = 0;
    for (const k of new Set([...m.keys(), ...n.keys()])) if (m.get(k) !== n.get(k) && c++ < 12) console.log(cut(`  ${k}: ${m.get(k)} | ${n.get(k)}`));
    console.log(`  ${c} entries differ${c === 0 ? ", so only their order does" : ""}`);
  } else if (x.includes(0) || y.includes(0)) console.log("  binary");
  else {
    const out = spawnSync("diff", [a, b], { maxBuffer: 1 << 30, encoding: "utf8" }).stdout.split("\n");
    console.log(`  ${out.filter((l) => /^[<>]/.test(l)).length} lines differ`); for (const l of out.slice(0, 24)) console.log(`  ${cut(l)}`);
  }
}
