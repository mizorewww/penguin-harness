#!/bin/bash
# packs.sh <old tree> <new tree>: the builtin prefix by the present script, from nothing each time, and
# by the changed one, which keeps its cache, after each of several changes; compared file by file.
# Any step that fails fails the job; so does a difference the present script does not make by itself.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); O=$1; N=$2; R=$HOME/m/prefix; mkdir -p "$R"
export PENGUIN_BUILD_JS_ONLY=1 npm_config_verify_deps_before_run=false
say() { echo "$*" | tee -a "$R/summary.txt"; }
SECS=0
stage() { # <tree> <out>
  local t0; t0=$(date +%s); rm -rf "$2"
  (cd "$1" && node scripts/build-plugins.mjs --out "$2") >"$2.log" 2>&1 || { cat "$2.log"; exit 1; }
  SECS=$(($(date +%s) - t0)); [ -d "$2/node_modules/@penguinharness" ] || { echo "no prefix in $2"; exit 1; }
}
present() { rm -rf "$O/node_modules/.cache/penguin-plugins"; stage "$O" "$R/$1"; }
compare() { # <a> <b>
  rm -rf "$R/dump"; node "$HERE/cmpapp.mjs" "$R/$1" "$R/$2" "$R/dump" >"$R/diff.txt"; head -60 "$R/diff.txt"
  say "   $(head -1 "$R/diff.txt"), different: $(($(wc -l <"$R/diff.txt") - 1))"; node "$HERE/why.mjs" "$R/dump"
}
round() { # <name>
  present o; local old=$SECS; stage "$N" "$R/n"
  say "== $1: present script ${old} s, changed one $SECS s, $(grep -c ": packed" "$R/n.log" || true) plugins built"
  grep -E "not kept|made again|builtin plugins:" "$R/n.log" | cut -c1-200 || true
  compare o n
}
both() { for t in "$O" "$N"; do (cd "$t" && "$@") || exit 1; done; }
build() { both pnpm --filter "$1" run build >"$R/build.log" 2>&1 || { tail -40 "$R/build.log"; exit 1; }; }
both pnpm -r --workspace-concurrency=4 --filter '@penguinharness/*...' --filter '!penguin-harness' build >"$R/build.log" 2>&1 || { tail -60 "$R/build.log"; exit 1; }
if [ "${3:-sources}" = sources ]; then
  present o1; present o2; say "== the present script twice"; compare o1 o2
  round "clean tree"
  stage "$N" "$R/n"; say "== nothing changed: $SECS s, $(grep "builtin plugins:" "$R/n.log")"
  both sh -c 'echo "export const probe = \"one plugin\";" >> plugins/computer-use/src/index.ts'
  round "one changed plugin (computer-use)"
  both sh -c 'echo "(globalThis as Record<string, unknown>).probeHttp = 1;" >> library/http/src/errors.ts'; build @prismshadow/penguin-library-http
  round "a library source that some bundle (library/http)"
  both sh -c 'echo "(globalThis as Record<string, unknown>).probeCore = 1;" >> packages/core/src/kernel/markers.ts'
  stage "$N" "$R/n"; say "== core changed and not built yet: $SECS s, not kept: $(grep -c "not kept" "$R/n.log" || true)"
  build @prismshadow/penguin-core
  round "core built after that"
else
  round "clean tree"
  both perl -0pi -e 's/(    format: \["esm"\],\n)/$1    minify: true,\n/' packages/core/tsup.config.ts; both grep -c "minify: true" packages/core/tsup.config.ts; build @prismshadow/penguin-core
  round "core built another way from the same sources (minify)"
  both sh -c 'echo "one more line" >> LICENSE'
  round "the root LICENSE, which pnpm packs into plugins without their own"
  both python3 "$HERE/relock.py" library/http fflate 0.8.4; build @prismshadow/penguin-library-http
  round "a package a library bundles for some plugins (library/http, fflate 0.8.4)"
  both python3 "$HERE/relock.py" plugins/sandbox-dsh @deepseek-ai/cordis 4.0.2
  round "a package the prefix installs, at another version in the lockfile (sandbox-dsh, cordis 4.0.2)"
fi
cat "$R/summary.txt" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"; echo; cat "$R/summary.txt"
