"""lockcheck.py <prefix> <package> <version>: the prefix holds this version."""
import json, sys
prefix, name, version = sys.argv[1:4]
got = json.load(open(f"{prefix}/node_modules/{name}/package.json"))["version"]
assert got == version, (got, version)
print(f"   the prefix holds {name} {got}")
