"""red.py <kit-checks.yml> <ref>: the same workflow over a tree that is broken in one place per job."""
import sys
t=open(sys.argv[1]).read(); ref=sys.argv[2]
def sub(a,b):
    global t
    assert t.count(a)==1,(a,t.count(a)); t=t.replace(a,b)
sub("name: Kit Checks","name: Kit Lab Red"); i=t.index("  push:"); j=t.index("permissions:"); t=t[:i]+"  push:\n    branches: [kit/fast-build]\n\n"+t[j:]
sub("          - suite: Kit and docs\n","          - suite: Types and app\n            build: full\n            broken: css\n")
sub("    name: ${{ matrix.suite }}\n","    name: ${{ matrix.suite }} ${{ matrix.broken }}\n")
sub("      - uses: actions/checkout@v5\n",f"""      - uses: actions/checkout@v5
        with:
          ref: {ref}
      - name: Break one thing
        run: |
          case "${{{{ matrix.suite }}}} ${{{{ matrix.broken }}}}" in
            Web*) printf 'import {{ expect, it }} from "vitest";\\nit("lab: broken on purpose", () => expect(1).toBe(2));\\n' > packages/web/test/lab-broken.test.ts ;;
            Gallery*) echo 'export const = ;' >> plugins/storage/src/index.ts ;;
            *css) echo '@import "./lab-missing.css";' | cat - packages/web/src/styles.css > x && mv x packages/web/src/styles.css ;;
            Types*) echo 'export const lab: number = "broken on purpose";' >> packages/web/src/lib/file-path.ts ;;
          esac
          git status --short
""")
open('.github/workflows/kit-lab-red.yml','w').write(t)
