#!/bin/bash
# web.sh <tree>: where the web tests' time goes, on one twelfth of them.
set -uo pipefail; HERE=$(cd "$(dirname "$0")" && pwd); cd "$1/packages/web"; P=$HOME/lab; mkdir -p $P
node scripts/gen-web-table.mjs --tests >/dev/null
t() { local n=$1; shift; local t0=$(date +%s%N); /usr/bin/time -f "cpu %U+%S" -o $P/time env "$@" >$P/$n.log 2>&1; local rc=$?; echo "## $n: $(( ($(date +%s%N) - t0) / 100000000 ))e-1 s, $(cat $P/time | tr '\n' ' ') rc $rc $(grep -E '^ *Duration' $P/$n.log)"; }
V="npx vitest run --shard=1/12"
nproc; free -g | head -2; node -e 'console.log(require("os").cpus()[0].model)'
t base $V --experimental.importDurations.print --experimental.importDurations.limit=30
sed -n '/Import Duration/,$p' $P/base.log | head -60
t base-again $V
t workers4 $V --maxWorkers=4
t compile-cache-cold NODE_COMPILE_CACHE=$P/cc $V
t compile-cache-warm NODE_COMPILE_CACHE=$P/cc $V
du -sh $P/cc
t fs-cache-cold $V --experimental.fsModuleCache
t fs-cache-warm $V --experimental.fsModuleCache
t both-warm-4 NODE_COMPILE_CACHE=$P/cc $V --experimental.fsModuleCache --maxWorkers=4
t threads $V --pool=threads
t no-isolate $V --no-isolate
tail -30 $P/threads.log | cut -c1-200; grep -E "FAIL|Test Files|Tests " $P/no-isolate.log | head -20
F=$(npx vitest list --shard=1/12 --filesOnly 2>/dev/null | sed -n '5p;20p'); echo "files: $F"
for f in $F test/sidebar-apps.test.ts; do rm -rf $P/prof $P/cov; f=${f#packages/web/}
  t prof npx vitest run $f --maxWorkers=1 --execArgv=--cpu-prof --execArgv=--cpu-prof-dir=$P/prof; node $HERE/prof.mjs $P/prof
  t cov NODE_V8_COVERAGE=$P/cov npx vitest run $f --maxWorkers=1; node $HERE/count.mjs $P/cov | head -60
done
