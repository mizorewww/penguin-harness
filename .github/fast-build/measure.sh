#!/bin/bash
# measure.sh <tree> <tag> [electron-builder arguments]: the app's build, step by step, with the seconds of each package.
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); O=$HOME/m/out-$2; mkdir -p "$O"; cd "$1"
T0=$(date +%s); P=$T0
say() { local n; n=$(date +%s); echo "[$2] $1: $((n - P)) s (at $((n - T0)) s)" | tee -a "$O/summary.txt"; P=$n; }
export PENGUIN_BUILD_JS_ONLY=1 npm_config_verify_deps_before_run=false
/usr/bin/time -p -o "$O/time" pnpm -r --workspace-concurrency=4 --reporter=ndjson \
  --filter '!./packages/landing' --filter '!./packages/kit-site' --filter '!./packages/ui-gallery' --filter '!penguin-harness' \
  build >"$O/build.ndjson" 2>"$O/build.err" || { tail -c 3000 "$O/build.ndjson"; cat "$O/build.err"; exit 1; }
say packages "$2"; cat "$O/time"
node "$HERE/table.mjs" "$O/build.ndjson" s | tee "$O/table.txt"
node "$HERE/order.mjs" "$O/build.ndjson" "$([ "$2" = after ] && echo check)" | tee -a "$O/summary.txt"; [ "${PIPESTATUS[0]}" = 0 ] || exit 1
cd packages/desktop
node scripts/preflight.mjs >"$O/preflight.log" 2>&1 || { cat "$O/preflight.log"; exit 1; }
say preflight "$2"
${IMAGE:-pnpm run image} 2>&1 | node "$HERE/stamp.mjs" "$O/image.log"; [ "${PIPESTATUS[0]}" = 0 ] || exit 1
say image "$2"; grep -vE "warning|CLI |ESM |DTS " "$O/image.log"
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder ${3:---mac dir --arm64 -c.mac.identity=null} --publish never 2>&1 | node "$HERE/stamp.mjs" "$O/eb.log"; [ "${PIPESTATUS[0]}" = 0 ] || { cat "$O/eb.log"; exit 1; }
say electron-builder "$2"; cat "$O/eb.log"
