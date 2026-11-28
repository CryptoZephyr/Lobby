// Fetches recent Coinbase "Verified Account" attestations on Base from EAS GraphQL and writes snapshot.json.
// Only non-revoked, non-expired, onchain attestations from the Coinbase attester are kept.
import { writeFileSync } from 'node:fs';
export const SCHEMA = '0xf8b05c79f090979bf4a80270aba232dff11a10d9ca55c4f88de95317970f0de9';
export const ATTESTER = '0x357458739F90461b99789350868CD7CF330Dd7EE';
const take = Number(process.argv[2] ?? 256);
const query = `{ attestations(take: ${take}, orderBy: {time: desc}, where: { schemaId: {equals: "${SCHEMA}"}, attester: {equals: "${ATTESTER}"}, revoked: {equals: false} }) { id recipient time expirationTime isOffchain data } }`;
const res = await fetch('https://base.easscan.org/graphql', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query }) });
const j: any = await res.json();
const now = Math.floor(Date.now() / 1000);
const rows = j.data.attestations.filter((a: any) => !a.isOffchain && (a.expirationTime === 0 || a.expirationTime > now) && a.data.endsWith('1'));
const addrs = [...new Set(rows.map((a: any) => a.recipient.toLowerCase()))];
writeFileSync(new URL('./snapshot.json', import.meta.url), JSON.stringify({
  source: 'https://base.easscan.org/graphql', schema: SCHEMA, attester: ATTESTER, fetchedAt: new Date().toISOString(),
  newestAttestationTime: rows[0]?.time, oldestAttestationTime: rows.at(-1)?.time, attestationIds: rows.map((a: any) => a.id), addresses: addrs,
}, null, 1));
console.log(`fetched ${j.data.attestations.length}, kept ${rows.length}, unique addresses ${addrs.length}`);
