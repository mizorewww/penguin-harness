#!/bin/bash
# pairs.sh <pairs> <out> <worktree>
D=$(cd "$(dirname "$0")" && pwd); export PROBE_DIR=${PROBE_DIR:-$D}; W=$3; F=$W/packages/server/dist/workbench-compile-worker.mjs; [ -n "$PACKED" ] && F=$PACKED/dist/workbench-compile-worker.mjs
[ -f "$F.away" ] && mv "$F.away" "$F"
for i in $(seq 1 "$1"); do
  node "$D/probe.mjs" "$W" thread 7471 >> "$2"
  mv "$F" "$F.away"; node "$D/probe.mjs" "$W" main 7471 >> "$2"; mv "$F.away" "$F"
done
