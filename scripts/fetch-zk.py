#!/usr/bin/env python3
"""Mirror ZK artifacts from the live Lobby deployment into contracts/managed.

The browser-e2e harness checks proofs against LOCAL artifacts via NodeZkConfigProvider.
Those must match the verifier keys of the deployed contract. Fetch them from the live
site and reassemble any files the build split into .partNNN chunks.
"""
import json, os, urllib.request, urllib.error

BASE = "https://lobbyhq.vercel.app/zk"
ROOT = os.path.join(os.path.dirname(__file__), "..", "contracts", "managed")

def get(url):
    with urllib.request.urlopen(url, timeout=120) as r:
        return r.read()

def fetch_file(name_url, dest):
    # Try the plain file; if it's a split artifact, .parts.json lists the chunks.
    try:
        data = get(name_url)
        # Vercel SPA fallback returns an HTML page with 200 for missing files.
        if data[:15].lower().startswith(b"<!doctype html"):
            raise urllib.error.HTTPError(name_url, 404, "html fallback", None, None)
        with open(dest, "wb") as f:
            f.write(data)
        return
    except urllib.error.HTTPError:
        pass
    meta = json.loads(get(name_url + ".parts.json").decode())
    parts = meta["parts"]
    buf = bytearray()
    for i in range(parts):
        buf += get("%s.part%03d" % (name_url, i))
    assert len(buf) == meta["size"], (dest, len(buf), meta["size"])
    with open(dest, "wb") as f:
        f.write(buf)

for name in ("humans", "questapp"):
    man_url = "%s/%s/compiler/contract-manifest.json" % (BASE, name)
    manifest = json.loads(get(man_url).decode())
    d = os.path.join(ROOT, name)
    # keep existing contract bindings; add compiler, keys, zkir
    for group in ("compiler", "keys", "zkir"):
        for fname in manifest.get(group, {}).get("type") and [] or []:
            pass
    # manifest groups map group -> {"type":..., "<file>":...}; keys are filenames
    for group in ("compiler", "keys", "zkir"):
        g = manifest.get(group, {})
        files = [k for k in g.keys() if k != "type"]
        for fname in files:
            outdir = os.path.join(d, group)
            os.makedirs(outdir, exist_ok=True)
            url = "%s/%s/%s/%s" % (BASE, name, group, fname)
            fetch_file(url, os.path.join(outdir, fname))
            print(name, group, fname)
print("DONE")
