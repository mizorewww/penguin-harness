#!/bin/bash
# packs.sh <old tree> <new tree>: the builtin prefix by the present script, from nothing each time, and
# by the changed one, which keeps its cache, after each of several changes; compared file by file.
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); O=$1; N=$2; R=$HOME/m/prefix; mkdir -p "$R"
export PENGUIN_BUILD_JS_ONLY=1 npm_config_verify_deps_before_run=false
say() { echo "$*" | tee -a "$R/summary.txt"; }
stage() { # <tree> <out>
  local t0 t1; t0=$(date +%s.%N)
  (cd "$1" && node scripts/build-plugins.mjs --out "$2") >"$2.log" 2>&1 || { cat "$2.log"; exit 1; }
  t1=$(date +%s.%N); echo "$t1 - $t0" | bc | cut -d. -f1
}
round() { # <name>
  rm -rf "$O/node_modules/.cache/penguin-plugins"
  local old new; old=$(stage "$O" "$R/o"); new=$(stage "$N" "$R/n")
  local made; made=$(grep -c ": packed" "$R/n.log" || true)
  say "== $1: present script ${old} s, changed one ${new} s, $made plugins built"
  grep -E "not kept|builtin plugins:" "$R/n.log"
  node "$HERE/cmpapp.mjs" "$R/o" "$R/n" "$R/dump" | tee "$R/diff.txt" | head -60
  say "   $(head -1 "$R/diff.txt"), different: $(($(wc -l <"$R/diff.txt") - 1))"
}
both() { for t in "$O" "$N"; do (cd "$t" && "$@") || exit 1; done; }
build() { both pnpm --filter "$1" run build >"$R/build.log" 2>&1 || { tail -40 "$R/build.log"; exit 1; }; }
relock() { # <plugin> <package> <version> <specifier> <-D or nothing>: only the lockfile's answer changes
  cp package.json "$R/root.json"; cp "plugins/$1/package.json" "$R/plugin.json"
  pnpm --filter "@penguinharness/$1" add $5 "$2@$3" --ignore-scripts >"$R/add.log" 2>&1 || { tail -20 "$R/add.log"; exit 1; }
  cp "$R/plugin.json" "plugins/$1/package.json"
  P=$1 D=$2 V=$3 SP=$4 perl -0pi -e 's/(\n  plugins\/\Q$ENV{P}\E:\n(?:(?!\n  \S).)*?\n      '"'"'?\Q$ENV{D}\E'"'"'?:\n        specifier: )\Q$ENV{V}\E/$1$ENV{SP}/s' pnpm-lock.yaml
  pnpm install --frozen-lockfile --ignore-scripts --reporter=append-only | tail -2
}
both pnpm -r --workspace-concurrency=4 --filter '@penguinharness/*...' --filter '!penguin-harness' build >"$R/build.log" 2>&1 || { tail -60 "$R/build.log"; exit 1; }
round "clean tree"
say "== nothing changed: $(stage "$N" "$R/n") s, $(grep "builtin plugins:" "$R/n.log")"
both sh -c 'echo "export const probe = \"one plugin\";" >> plugins/computer-use/src/index.ts'
round "one changed plugin (computer-use)"
both sh -c 'echo "(globalThis as Record<string, unknown>).probeHttp = 1;" >> library/http/src/errors.ts'; build @prismshadow/penguin-library-http
round "a library source that some bundle (library/http)"
both sh -c 'echo "(globalThis as Record<string, unknown>).probeCore = 1;" >> packages/core/src/kernel/markers.ts'
say "== core changed and not built yet: $(stage "$N" "$R/n") s, not kept: $(grep -c "not kept" "$R/n.log")"
build @prismshadow/penguin-core
round "core built after that"
both bash -c "$(declare -f relock); R=$R; relock computer-use commander 13.0.0 ^13.0.0 -D"
round "one bundled package at another version in the lockfile (commander 13.0.0)"
K=$(npm view koffi versions --json | node -e 'const v=JSON.parse(require("fs").readFileSync(0)).filter(x=>/^3\.1\.\d+$/.test(x)&&x!=="3.1.6").sort((a,b)=>a.split(".")[2]-b.split(".")[2]);console.log(v.at(-1))')
both bash -c "$(declare -f relock); R=$R; relock sandbox-dsh koffi $K ^3.1.0 ''"
round "one native package at another version in the lockfile (koffi $K)"
cat "$R/summary.txt" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"; echo; cat "$R/summary.txt"
