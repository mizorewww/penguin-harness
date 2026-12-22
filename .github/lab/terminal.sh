#!/bin/bash
# The terminal panel's test that trembles, and the one web test file no run includes.
lab=$(dirname "$(realpath "$0")"); cd "$1/packages/web"; f=test/terminal-panel.test.ts
node scripts/gen-web-table.mjs --tests > /dev/null
run() { echo "## $1"; shift; npx vitest run "$@" 2>&1 | grep -E "✓|×|FAIL|Error|Tests |Test Files|passed|failed" | cut -c1-200 | head -40; }
slow() { python3 - <<'P'
p='test/terminal-panel.test.ts'; t=open(p).read()
a="    await leave();\n    await settle();\n\n    expect(tabs()"; assert t.count(a)==1
open(p,'w').write(t.replace(a,"    await leave();\n    await new Promise((resolve) => globalThis.setTimeout(resolve, 1700));\n    await settle();\n\n    expect(tabs()"))
P
}
run "as it is" $f
slow; run "as it is, on a slow machine: the refreshes of an earlier kill arrive" $f
git checkout -q $f; git -C "$1" apply "$lab/terminal-fix.patch"; git diff --stat | cat
run "repaired" $f
slow; run "repaired, on a slow machine" $f
cat > lab.config.ts <<'P'
import config from "./vitest.config";
export default { ...config, test: { ...config.test, include: ["test/contributions.test.tsx"] } };
P
run "contributions.test.tsx" --config lab.config.ts
exit 0
