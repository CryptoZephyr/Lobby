#!/usr/bin/env bash
# Copies what the browser needs into frontend/public: compiled contract keys, public parameters,
# the deployment and the snapshot (with any SYNTHETIC demo addresses), then builds the site.
set -euo pipefail
cd "$(dirname "$0")/.."
NET="${MIDNIGHT_NETWORK:-preview}"
PARAMS="${ZK_PARAMS_DIR:-/tmp/claude-0/zk-params}"
P=frontend/public
rm -rf "$P/zk" "$P/zk-params"; mkdir -p "$P/zk" "$P/zk-params"
cp -r contracts/managed/humans contracts/managed/questapp "$P/zk/"
rm -rf "$P"/zk/*/contract  # bindings are bundled; only keys, zkir and the manifest are fetched
# Netlify\'s CDN handles files over ~10 MB poorly: split big files into 8 MB parts (+ .parts.json);
# the frontend reassembles them before integrity checks.
split_big() { find "$1" -type f -size +9M | while read -r f; do
  split -b 8M -d -a 3 "$f" "$f.part"; n=$(ls "$f".part* | wc -l)
  printf '{"parts":%d,"size":%d}' "$n" "$(stat -c %s "$f")" > "$f.parts.json"; rm "$f"; done; }
for k in $(seq 4 17); do cp "$PARAMS/bls_midnight_2p$k" "$P/zk-params/"; done
split_big "$P/zk"; split_big "$P/zk-params"
cp "deployments/$NET.json" "$P/deployment.json"
node -e "
const fs=require('fs');const s=JSON.parse(fs.readFileSync('src/snapshot.json'));const d=JSON.parse(fs.readFileSync('deployments/$NET.json'));
fs.writeFileSync('$P/snapshot.json',JSON.stringify({fetchedAt:s.fetchedAt,source:s.source,schema:s.schema,attester:s.attester,addresses:s.addresses,extra:d.quests.syntheticSnapshotAddresses||[]}));"
if [[ "${1:-}" != "--no-build" ]]; then npx vite build --config frontend/vite.config.ts && cp frontend/vercel.json frontend/dist/vercel.json; fi
