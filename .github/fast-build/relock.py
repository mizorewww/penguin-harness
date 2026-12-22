"""relock.py <package> <version> <new version> <its integrity>: the lockfile resolves the package to another version everywhere, and that is installed."""
import json, os, re, shutil, subprocess, sys
name, old, version, integrity = sys.argv[1:5]
q, v = re.escape(name), re.escape(old)
lock = open("pnpm-lock.yaml").read()
# The importers' entries, the snapshots' dependencies, and every key or peer suffix that names it.
lock, a = re.subn(rf"(\n      '?{q}'?:\n        specifier: \S+\n        version: ){v}(?=[\n(])", rf"\g<1>{version}", lock)
lock, b = re.subn(rf"(\n      '?{q}'?: ){v}(?=[\n(])", rf"\g<1>{version}", lock)
lock, c = re.subn(rf"(?<![\w/@-]){q}@{v}(?![\w.-])", f"{name}@{version}", lock)
lock, d = re.subn(rf"(\n  '?{q}@{re.escape(version)}'?:\n    resolution: \{{integrity: )[^}}]+", rf"\g<1>{integrity}", lock)
assert a and c >= 2 and d == 1, (a, b, c, d)
open("pnpm-lock.yaml", "w").write(lock)
if os.environ.get("RELOCK_ONLY"): sys.exit(f"{name}: {a} importers, {b} dependencies, {c} names")
# pnpm fails now and then on links it hoisted before (ENOENT on unlink); it makes them again from nothing.
shutil.rmtree("node_modules/.pnpm/node_modules", ignore_errors=True)
subprocess.run(["pnpm", "install", "--frozen-lockfile", "--ignore-scripts", "--reporter=append-only"], check=True)
importer = re.search(rf"\n  (\S+):\n(?:    .*\n)*?      '?{q}'?:\n", lock[: lock.index("\npackages:\n")])[1]
got = json.load(open(f"{importer}/node_modules/{name}/package.json"))["version"]
assert got == version, (got, version)
print(f"{importer}: {name} is {got} now")
