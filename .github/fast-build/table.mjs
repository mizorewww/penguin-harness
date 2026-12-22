import fs from "node:fs"; import path from "node:path";
const L=fs.readFileSync(process.argv[2],"utf8").split("\n").filter(l=>l.startsWith("{")).map(l=>{try{return JSON.parse(l)}catch{return null}}).filter(l=>l?.name==="pnpm:lifecycle"&&l.stage==="build");
const m=new Map(); for(const l of L){const k=l.wd.replace(/^.*\/m\/[^/]+\//,""); if(l.script&&!m.has(k))m.set(k,{s:l.time}); if("exitCode" in l)m.get(k).e=l.time;}
const t0=Math.min(...[...m.values()].map(v=>v.s));
const r=[...m].map(([k,v])=>({k,s:(v.s-t0)/1000,d:(v.e-v.s)/1000})).sort((a,b)=>process.argv[3]?a.s-b.s:b.d-a.d);
for(const x of r)console.log(x.k.padEnd(38),"start",x.s.toFixed(0).padStart(5),"took",x.d.toFixed(1).padStart(7),"end",(x.s+x.d).toFixed(0).padStart(5));
console.log("sum",r.reduce((a,x)=>a+x.d,0).toFixed(0),"wall",Math.max(...r.map(x=>x.s+x.d)).toFixed(0));
