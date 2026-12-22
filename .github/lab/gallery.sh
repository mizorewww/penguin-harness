#!/bin/bash
# gallery.sh <tree>: what a picture costs, on 32 of the 256.
set -uo pipefail; cd "$1/packages/ui-gallery"; P=$HOME/lab; mkdir -p $P; export GALLERY_SERVE=build CI=1
t() { local n=$1; shift; local t0=$(date +%s%N); /usr/bin/time -f "cpu %U+%S" -o $P/time env "$@" >$P/$n.log 2>&1; local rc=$?; echo "## $n: $(( ($(date +%s%N) - t0) / 100000000 ))e-1 s, $(cat $P/time | tr '\n' ' ') rc $rc $(grep -E ' (passed|failed)' $P/$n.log | tr '\n' ' ')"; }
V="npx playwright test -c e2e/playwright.config.mjs kit-snapshots.spec.mjs --fully-parallel --shard=2/8"
nproc
t base $V --workers=2; grep "✓" $P/base.log | sed 's/.*›//' | head -40
t trace-off $V --workers=2 --trace=off
for w in 3 4 6 8; do t workers$w $V --workers=$w; t workers$w-trace-off $V --workers=$w --trace=off; done
O="npx playwright test -c e2e/playwright.config.mjs chat-layers.spec.mjs composer-phone.spec.mjs kit-prebuilt.spec.mjs kit-themes.spec.mjs narrow-content.spec.mjs"
t others $O --workers=1; grep "✓" $P/others.log | sed 's/^.*e2e.//' | cut -c1-150
t others-trace-off $O --workers=1 --trace=off
t others-2 $O --workers=2; t others-parallel-4 $O --workers=4 --fully-parallel; tail -5 $P/others-parallel-4.log
