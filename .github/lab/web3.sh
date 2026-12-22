#!/bin/bash
# web3.sh <tree>: the web tests with all bundles.
set -uo pipefail; HERE=$(cd "$(dirname "$0")" && pwd); cd "$1/packages/web"; P=$HOME/lab; mkdir -p $P
node scripts/gen-web-table.mjs --tests >/dev/null
t() { local n=$1; shift; local t0=$(date +%s%N); /usr/bin/time -f "cpu %U+%S" -o $P/time env "$@" >$P/$n.log 2>&1; local rc=$?; echo "## $n: $(( ($(date +%s%N) - t0) / 100000000 ))e-1 s, $(cat $P/time | tr '\n' ' ') rc $rc $(grep -E '^ *Duration' $P/$n.log)"; }
V="npx vitest run --shard=1/12"
t first $V
t again $V --experimental.importDurations.print --experimental.importDurations.limit=60; sed -n '/Import Duration/,/Total import time/p' $P/again.log
t workers4 $V --maxWorkers=4
t cc-cold NODE_COMPILE_CACHE=$P/cc $V --maxWorkers=4
t cc-warm NODE_COMPILE_CACHE=$P/cc $V --maxWorkers=4
t fs-cold $V --maxWorkers=4 --experimental.fsModuleCache
t fs-warm $V --maxWorkers=4 --experimental.fsModuleCache
for f in test/sidebar-apps.test.ts test/shortcuts-conflicts.test.ts; do rm -rf $P/prof
  t prof npx vitest run $f --maxWorkers=1 --execArgv=--cpu-prof --execArgv=--cpu-prof-dir=$P/prof; node $HERE/prof.mjs $P/prof
done
t whole npx vitest run --maxWorkers=4 --reporter=default --reporter=json --outputFile.json=$P/whole.json; tail -8 $P/whole.log; grep -E "FAIL" $P/whole.log | head
node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1]));const l=r.testResults.flatMap(f=>f.assertionResults.map(a=>a.status+" "+f.name.replace(/^.*tree\//,"")+" > "+a.fullName)).sort();console.log("tests",l.length,"files",r.testResults.length,"sha",require("crypto").createHash("sha256").update(l.join("\n")).digest("hex").slice(0,16));console.log("slowest",r.testResults.map(f=>[Math.round(f.endTime-f.startTime),f.name.replace(/^.*tree\//,"")]).sort((a,b)=>b[0]-a[0]).slice(0,25).map(x=>x.join(" ")).join("\n"))' $P/whole.json
grep -E "✓|❯|×" $P/whole.log | sed 's/^/list /' | grep -E "test\.tsx? \(" 
