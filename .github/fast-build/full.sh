#!/bin/bash
# full.sh <old tree> <new tree>: both workspaces built without the switch, and everything their builds wrote compared.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); R=$HOME/m/full; mkdir -p "$R"; export npm_config_verify_deps_before_run=false
for t in a c; do
  tree=$1; [ $t = c ] && tree=$2; T0=$(date +%s)
  (cd "$tree" && pnpm -r --workspace-concurrency=4 --reporter=append-only --filter '!./packages/landing' --filter '!./packages/docs' --filter '!./packages/ui-gallery' --filter '!./packages/desktop' --filter '!penguin-harness' build) >"$R/$t.log" 2>&1 || { tail -80 "$R/$t.log"; exit 1; }
  echo "$t: $(($(date +%s) - T0)) s" | tee -a "$R/summary.txt"
  mkdir -p "$R/$t"
  (cd "$tree" && find packages library plugins \( -name node_modules -o -name test \) -prune -o -type f \( -path '*/dist/*' -o -path 'plugins/*/docs/*' -o -name ifaces.json -o -name cli-ifaces.json -o -name '*.gen.ts' -o -name package.json \) -print0 | tar --null -T - -cf -) | tar -xf - -C "$R/$t"
done
node "$HERE/cmpapp.mjs" "$R/a" "$R/c" "$R/dump" >"$R/diff.txt"; head -200 "$R/diff.txt"
echo "$(head -1 "$R/diff.txt"), different: $(($(wc -l <"$R/diff.txt") - 1))" | tee -a "$R/summary.txt"
node "$HERE/why.mjs" "$R/dump"
cat "$R/summary.txt" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
