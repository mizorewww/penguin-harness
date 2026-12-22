#!/bin/bash
# web2.sh <tree>: the web tests with Kubai's icons bundled.
set -uo pipefail; HERE=$(cd "$(dirname "$0")" && pwd); cd "$1/packages/web"; P=$HOME/lab; mkdir -p $P
node scripts/gen-web-table.mjs --tests >/dev/null
t() { local n=$1; shift; local t0=$(date +%s%N); /usr/bin/time -f "cpu %U+%S" -o $P/time env "$@" >$P/$n.log 2>&1; local rc=$?; echo "## $n: $(( ($(date +%s%N) - t0) / 100000000 ))e-1 s, $(cat $P/time | tr '\n' ' ') rc $rc $(grep -E '^ *Duration' $P/$n.log)"; }
V="npx vitest run --shard=1/12"
t first $V; tail -5 $P/first.log
t again $V
t workers4 $V --maxWorkers=4
t cc-cold NODE_COMPILE_CACHE=$P/cc $V
t cc-warm NODE_COMPILE_CACHE=$P/cc $V; du -sh $P/cc
t fs-cold $V --experimental.fsModuleCache
t fs-warm $V --experimental.fsModuleCache
t all-warm-4 NODE_COMPILE_CACHE=$P/cc $V --experimental.fsModuleCache --maxWorkers=4
for f in test/sidebar-apps.test.ts; do rm -rf $P/prof $P/cov
  t prof npx vitest run $f --maxWorkers=1 --execArgv=--cpu-prof --execArgv=--cpu-prof-dir=$P/prof; node $HERE/prof.mjs $P/prof
  t cov NODE_V8_COVERAGE=$P/cov npx vitest run $f --maxWorkers=1; node $HERE/count.mjs $P/cov | head -60
done
t whole npx vitest run --maxWorkers=4 --reporter=default --reporter=json --outputFile.json=$P/whole.json; tail -8 $P/whole.log; grep -E "FAIL" $P/whole.log | head
node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1]));const l=r.testResults.flatMap(f=>f.assertionResults.map(a=>a.status+" "+f.name.replace(/^.*tree\//,"")+" > "+a.fullName)).sort();console.log("tests",l.length,"files",r.testResults.length,"sha",require("crypto").createHash("sha256").update(l.join("\n")).digest("hex").slice(0,16))' $P/whole.json
