#!/usr/bin/env bash
# Starts (or repairs) the local Midnight proof server for this container.
# Fixes two failure modes found in spikes 13 and 15:
#  1. The container's HTTPS_PROXY goes stale when the session proxy port changes, so it cannot download
#     proving parameters it has not cached yet. We always pass the CURRENT proxy and recreate the container if it differs.
#  2. Small circuits need parameter files below k=10 that the server does not fetch at startup.
#     We pre-download k=4..18 on the host (through the working proxy) and copy them into the container.
# Usage: bash spikes/scripts/proof-server.sh [--restart]
set -euo pipefail
IMG=midnightntwrk/proof-server:9.0.2
PARAMS_DIR=/tmp/claude-0/zk-params
CA=/root/.ccr/ca-bundle.crt
pgrep dockerd >/dev/null || { mkdir -p /tmp/claude-0/dk; setsid nohup env HTTPS_PROXY="$HTTPS_PROXY" SSL_CERT_FILE="$CA" dockerd >/tmp/claude-0/dk/dockerd.log 2>&1 < /dev/null & sleep 10; }
current=$(docker inspect ps --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | sed -n 's/^HTTPS_PROXY=//p' || true)
if [[ "${1:-}" == "--restart" || -z "$current" || "$current" != "$HTTPS_PROXY" ]]; then
  echo "(re)creating proof server with proxy $HTTPS_PROXY (was: ${current:-none})"
  docker rm -f ps >/dev/null 2>&1 || true
  docker run -d --restart unless-stopped --name ps --network host \
    -e HTTPS_PROXY="$HTTPS_PROXY" -e https_proxy="$HTTPS_PROXY" -e SSL_CERT_FILE=/ca.crt \
    -v "$CA":/ca.crt:ro -v "$CA":/etc/ssl/certs/ca-certificates.crt:ro "$IMG" >/dev/null
fi
mkdir -p "$PARAMS_DIR"
for k in $(seq 4 18); do
  f="bls_midnight_2p$k"
  [[ -s "$PARAMS_DIR/$f" ]] || curl -fsSL --max-time 600 -o "$PARAMS_DIR/$f" "https://srs.midnight.network/$f"
done
docker exec ps mkdir -p /var/cache/midnight/zk-params
for f in "$PARAMS_DIR"/bls_midnight_2p*; do
  name=$(basename "$f")
  docker exec ps test -s "/var/cache/midnight/zk-params/$name" 2>/dev/null || docker cp "$f" "ps:/var/cache/midnight/zk-params/$name"
done
for i in $(seq 1 30); do curl -s -m 3 localhost:6300/health && echo && exit 0; sleep 3; done
echo "proof server did not become healthy" >&2; exit 1
