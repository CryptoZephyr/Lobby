#!/usr/bin/env bash
# Compiles contracts/*.compact -> contracts/managed/<name> (circuits, keys, TS bindings).
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/bin:$PATH"
for f in contracts/${1:-*}.compact; do
  name="$(basename "$f" .compact)"
  echo "compiling $f"
  compact compile "$f" "contracts/managed/$name" 2>&1 | tail -3
done
