// prefix every line with seconds since start
import readline from "node:readline"; import fs from "node:fs";
const t0=Date.now(); const out=fs.createWriteStream(process.argv[2]);
readline.createInterface({input:process.stdin}).on("line",l=>out.write(((Date.now()-t0)/1000).toFixed(1)+"\t"+l+"\n"));
