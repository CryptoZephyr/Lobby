// Node-only: loads src/snapshot.json (real Coinbase Verified Account holders from fetch-snapshot.ts).
import { readFileSync } from 'node:fs';
import { Snapshot } from './identity.js';

/** Real Coinbase Verified Account recipients (src/snapshot.json, from fetch-snapshot.ts) plus extra addresses. */
export function loadSnapshot(extra: string[] = []) {
  const s = JSON.parse(readFileSync(new URL('./snapshot.json', import.meta.url), 'utf8'));
  return { meta: s, snap: new Snapshot([...s.addresses, ...extra]) };
}

