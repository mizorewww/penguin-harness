#!/bin/bash
# gallery2.sh <tree>: do the pictures wait for the server's compression?
set -uo pipefail; HERE=$(cd "$(dirname "$0")" && pwd); cd "$1/packages/ui-gallery"; P=$HOME/lab; mkdir -p $P; export GALLERY_SERVE=build
t() { local n=$1; shift; local a=$(awk '/^cpu /{print $2+$3+$4+$7+$8}' /proc/stat) t0=$(date +%s%N); env "$@" >$P/$n.log 2>&1; local rc=$?; echo "## $n: $(( ($(date +%s%N) - t0) / 100000000 ))e-1 s, machine cpu $(( ($(awk '/^cpu /{print $2+$3+$4+$7+$8}' /proc/stat) - a) / 100 )) s rc $rc $(grep -E ' (passed|failed|flaky)' $P/$n.log | tr '\n' ' ')"; }
V="npx playwright test -c e2e/playwright.config.mjs kit-snapshots.spec.mjs --fully-parallel --shard=2/8 --trace=off"
ls -laS dist/assets | head -8; du -sh dist
for w in 4 6; do t preview-$w CI=1 $V --workers=$w; done
node $HERE/static.mjs dist & S=$!; sleep 1
for w in 4 6; do t static-$w -u CI $V --workers=$w; done
kill $S
cp e2e/kit-snapshots.spec.mjs $P/k.mjs
echo "--- a picture that fails once, then passes: named, and green"
sed -i 's|await fixDate(page, CAPTURE_CLOCK.time);|if (testInfo.retry === 0 \&\& surface.id === "agents") throw new Error("lab: fails once"); await fixDate(page, CAPTURE_CLOCK.time);|' e2e/kit-snapshots.spec.mjs
GITHUB_STEP_SUMMARY=$P/sum.md t once CI=1 npx playwright test -c e2e/playwright.config.mjs kit-snapshots.spec.mjs --fully-parallel --shard=2/8 --workers=4 --max-failures=10 --retries=1 --trace=on-first-retry --reporter=list,./e2e/repeated-reporter.mjs; tail -12 $P/once.log; echo "summary:"; cat $P/sum.md; ls -R test-results | head -12
echo "--- one that always fails: red"
sed -i 's|testInfo.retry === 0 \&\& ||' e2e/kit-snapshots.spec.mjs
t always CI=1 npx playwright test -c e2e/playwright.config.mjs kit-snapshots.spec.mjs --fully-parallel --shard=2/8 --workers=4 --max-failures=10 --retries=1 --trace=on-first-retry --reporter=list,./e2e/repeated-reporter.mjs; tail -8 $P/always.log; ls -R test-results | head -12
