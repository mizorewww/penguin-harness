"""relock.py <importer> <package> <version>: this importer resolves the package to another version, the manifest unchanged."""
import json, re, shutil, subprocess, sys
importer, name, version = sys.argv[1:4]
manifest = f"{importer}/package.json"
root, own = open("package.json").read(), open(manifest).read()
m = json.loads(own); kind = next(k for k in ("dependencies", "devDependencies") if name in m.get(k, {})); wanted = m[kind][name]
subprocess.run(["pnpm", "--filter", f"./{importer}", "add", "-D" if kind == "devDependencies" else "-P", f"{name}@{version}", "--lockfile-only", "--ignore-scripts", "--reporter=append-only"], check=True)
open(manifest, "w").write(own); open("package.json", "w").write(root)
lock = open("pnpm-lock.yaml").read()
at = lock.index(f"\n  {importer}:\n"); end = lock.find("\n\n  ", at + 1); end = len(lock) if end < 0 else end; part = lock[at:end]
new, n = re.subn(rf"(\n      '?{re.escape(name)}'?:\n        specifier: )\S+", lambda k: k[1] + wanted, part)
assert n == 1, (n, importer, name)
open("pnpm-lock.yaml", "w").write(lock[:at] + new + lock[end:])
# pnpm fails now and then on links it hoisted before (ENOENT on unlink); it makes them again from nothing.
shutil.rmtree("node_modules/.pnpm/node_modules", ignore_errors=True)
subprocess.run(["pnpm", "install", "--frozen-lockfile", "--ignore-scripts", "--reporter=append-only"], check=True)
got = json.load(open(f"{importer}/node_modules/{name}/package.json"))["version"]
assert got == version, (got, version)
print(f"{importer}: {name} is {got} now")
