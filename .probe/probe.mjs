// probe.mjs <worktree> <mode main|thread> <port> : a server on made-up data; what a person waits for while apps compile.
import { spawn } from "node:child_process"; import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { randomBytes } from "node:crypto";
const [W, mode, port] = process.argv.slice(2);
const tmp = fs.mkdtempSync(path.join(process.env.PROBE_DIR, "root-")); const data = path.join(tmp, "data"); fs.mkdirSync(data);
const PACK = process.env.PACKED; const worker = PACK ? path.join(PACK, "dist/workbench-compile-worker.mjs") : path.join(W, "packages/server/dist/workbench-compile-worker.mjs");
if (fs.existsSync(worker) !== (mode === "thread")) throw new Error("wrong dist for " + mode);
const pw = randomBytes(18).toString("hex"); const base = `http://localhost:${port}`;
const env = { PATH: process.env.PATH, HOME: tmp, TMPDIR: tmp, PENGUIN_HOME: data, PORT: port, HOST: "127.0.0.1", PENGUIN_WEB_DB: path.join(data, "web.db"), PENGUIN_WEB_DIST: path.join(W, "packages/web/dist"), PENGUIN_SEED_ADMIN_PASSWORD: pw, NO_PROXY: "*" };
if (PACK) { Object.assign(env, { HOST_USERDATA: path.join(tmp, "ud"), HOST_SERVER: path.join(PACK, "dist/server.js"), PENGUIN_WEB_DIST: [path.join(PACK, "dist/web"), path.join(PACK, "dist/node_modules/@prismshadow/penguin-web/dist"), path.join(PACK, "web-dist")].find((x) => fs.existsSync(path.join(x, "index.html"))) ?? env.PENGUIN_WEB_DIST }); }
const EL = process.env.ELECTRON; if (EL && !PACK) Object.assign(env, { HOST_USERDATA: path.join(tmp, "ud"), HOST_SERVER: path.join(W, "packages/server/dist/index.js") });
const srv = spawn(EL ?? process.execPath, [EL ? (process.env.HOST_DIR ?? path.join(process.env.PROBE_DIR, "host")) : path.join(W, "packages/server/dist/index.js")], { env, cwd: tmp, stdio: ["ignore", "pipe", "pipe"] });
let log = ""; srv.stdout.on("data", (d) => (log += d)); srv.stderr.on("data", (d) => (log += d));
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let cookie = "";
const get = async (p, o = {}) => { const r = await fetch(base + p, { ...o, headers: { cookie, "content-type": "application/json", ...o.headers } }); return r; };
const out = { mode, load: os.loadavg()[0].toFixed(0) };
try {
  for (let i = 0; ; i++) { try { const r = await get("/api/auth/login", { method: "POST", body: JSON.stringify({ userId: "admin", password: pw }) }); if (r.ok) { cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "); break; } } catch {} if (i > 300) throw new Error("no login"); await wait(200); }
  const P = (await (await get("/api/projects")).json()).projects[0].projectId;
  let agents = (await (await get(`/api/projects/${P}/agents`)).json()).agents;
  const A = agents[0].agentId;
  const find = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (!e.isDirectory()) continue; const f = path.join(d, e.name); if (e.name === "agent_state" && path.basename(d) === A) return f; const g = e.name === "node_modules" ? null : find(f); if (g) return g; } return null; };
  const wb = path.join(find(data), "workbenches"); fs.mkdirSync(wb, { recursive: true });
  const src = { slides: "use-bento-slides/workbenches/slides", images: "multimodal-tools/workbenches/images", support: "penguin-support/workbenches/support" };
  const put = (id, from) => fs.cpSync(path.join(W, "plugins", src[from]), path.join(wb, id), { recursive: true, filter: (f) => !f.includes("node_modules") && !f.includes(".build") });
  const U = `/api/projects/${P}/agents/${A}/workbenches`;
  await wait(4000);
  const during = async (name, work) => {
    let on = true; const lat = [];
    const pings = (async () => { while (on) { const t = performance.now(); await (await get("/api/me")).arrayBuffer(); lat.push(performance.now() - t); await wait(8); } })();
    await wait(400); lat.length = 0; const t = performance.now(); const note = await work(); const took = performance.now() - t; on = false; await pings;
    lat.sort((a, b) => a - b); out[name] = { took: Math.round(took), longest: Math.round(lat.at(-1)), p95: Math.round(lat[Math.floor(lat.length * 0.95)] ?? 0), median: +(lat[lat.length >> 1] ?? 0).toFixed(1), n: lat.length, ...(note ?? {}) };
    await wait(700);
  };
  const open = (id) => async () => { const r = await get(`${U}/${id}/ui/index.html`); await r.arrayBuffer(); if (!r.ok) throw new Error(`${id}: ${r.status}`); return {}; };
  const edit = (id) => fs.appendFileSync(path.join(wb, id, "index.ts"), `\n// ${Math.random()}\n`);
  const reload = (id) => async () => { const r = await get(`${U}/${id}/reload`, { method: "POST", body: "{}" }); const b = await r.json(); const e = (b.workbench ?? b).error; if (!r.ok || e) throw new Error(`${id}: ${r.status} ${e}`); return {}; };
  await during("idle", () => wait(1500));
  put("slides", "slides"); await during("slides_first", open("slides"));
  put("images", "images"); await during("images", open("images"));
  put("support", "support"); await during("support", open("support"));
  for (const k of [1, 2, 3]) { edit("slides"); await during("slides_edit" + k, reload("slides")); }
  put("two-a", "slides"); put("two-b", "images"); await during("two_at_once", async () => { await Promise.all([open("two-a")(), open("two-b")()]); });
  for (const id of ["slides", "images", "support", "two-a", "two-b"]) edit(id);
  await during("list_5_changed", async () => { const r = await (await get(U)).json(); const bad = r.workbenches.filter((w) => w.error); if (bad.length) throw new Error(bad.map((w) => `${w.id}: ${w.error}`).join("; ")); return { apps: r.workbenches.length }; });
  await during("slides_again", open("slides"));
} catch (e) { out.failed = String(e?.stack ?? e); out.log = log.slice(-1500); }
finally { const gone = new Promise((r) => srv.once("exit", r)); srv.kill("SIGTERM"); const t = performance.now(); await Promise.race([gone, wait(15000).then(() => srv.kill("SIGKILL"))]); out.quit = Math.round(performance.now() - t); const lines = log.split("\n").filter((l) => /workbench/i.test(l)); if (lines.length) out.said = lines.filter((l) => !/^(GET|POST)/.test(l)).slice(-4); fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(JSON.stringify(out));
