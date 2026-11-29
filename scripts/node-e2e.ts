// Node-only end-to-end enroll against the live Preview deployment.
// No browser: builds, proves (in-process zkir), signs, and submits through the live sponsor.
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CompiledContract } from '@midnight-ntwrk/midnight-js-protocol/v9/compact-js';
import { createUnprovenCallTx } from '@midnight-ntwrk/midnight-js-contracts';
import { NodeZkConfigProvider } from '@midnight-ntwrk/midnight-js-node-zk-config-provider';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { createProofProviderFromHandlers, ZKConfigRegistry } from '@midnight-ntwrk/midnight-js-types';
import { Transaction, CostModel } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { provingProvider } from '@midnightntwrk/zkir-v3';
import { privateKeyToAccount } from 'viem/accounts';
import * as fs from 'node:fs/promises';
import { Snapshot, enrollMessage, sigArgs, hex } from '../src/identity.js';
import { demoKey, demoAddress } from '../src/demo-pass.js';
import * as humansModule from '../contracts/managed/humans/contract/index.js';
import { startWallet } from './wallet.js';
import { CONFIG, NETWORK_ID } from './net.js';
import { fromHex, toHex } from '@midnight-ntwrk/midnight-js-utils';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const snapData = JSON.parse(readFileSync(resolve(root, 'frontend/public/snapshot.json'), 'utf8'));
const dep = JSON.parse(readFileSync(resolve(root, 'frontend/public/deployment.json'), 'utf8'));
const sponsor = 'https://quest-layer-sponsor.onrender.com';

const humansWitnesses = {
  adminSecret: () => { throw new Error('admin only'); },
  userSecret: ({ privateState }: any) => [privateState, privateState.userSecret],
};
const CompiledHumans = CompiledContract.make('Humans', humansModule.Contract).pipe(
  CompiledContract.withWitnesses(humansWitnesses as any),
  CompiledContract.withCompiledFileAssets(resolve(root, 'contracts/managed/humans')),
);

const getParams = async (k: number) => new Uint8Array(await fs.readFile(`/tmp/claude-0/zk-params/bls_midnight_2p${k}`));
const zkHum = new NodeZkConfigProvider<string>(resolve(root, 'contracts/managed/humans'));
const registry = new ZKConfigRegistry([zkHum] as any);
const material: any = {
  lookupKey: async (loc: string) => {
    const cfg = await (registry as any).resolveKeyLocation(loc);
    if (cfg) return (await import('@midnight-ntwrk/midnight-js-types')).zkConfigToProvingKeyMaterial(cfg);
    try { const c = await (zkHum as any).get(loc); return (await import('@midnight-ntwrk/midnight-js-types')).zkConfigToProvingKeyMaterial(c); }
    catch { return undefined; }
  },
  getParams: async (k: number) => new Uint8Array(await fs.readFile(`/tmp/claude-0/zk-params/bls_midnight_2p${k}`)),
};
const inproc: any = provingProvider(material as any);
const proofProvider = createProofProviderFromHandlers({
  v8: undefined,
  v9: (tx: any) => tx.deserialize({ v9: Transaction }).prove(
    { check: (p: Uint8Array, l: string) => inproc.check(p, l), prove: (p: Uint8Array, l: string, b?: bigint) => inproc.prove(p, l, b), lookupKey: material.lookupKey, getParams: material.getParams },
    CostModel.initialCostModel(),
  ),
} as any);

const publicDataProvider = indexerPublicDataProvider(CONFIG.indexerHttpUrl, CONFIG.indexerWsUrl);
const zkConfigProvider = zkHum;

const U = await startWallet('A');
const state = await U.wallet.waitForSyncedState();
const coinPk = state.shielded.coinPublicKey.toHexString();
const encPk = state.shielded.encryptionPublicKey.toHexString();
console.log('wallet', U.address);

const snap = new Snapshot([...snapData.addresses, ...(snapData.extra ?? [])]);
// Find an unused demo pass: a demo address whose marker is not set. Try the first 100.
let used = -1;
for (let i = 0; i < 100; i++) {
  const addr = demoAddress(i);
  if (!snap.has(addr)) { console.log('demo address not in snapshot', addr); continue; }
  used = i; break;
}
if (used < 0) throw new Error('no demo pass found');
const demoAddr = demoAddress(used);
const p = snap.path(demoAddr);
const secret = new Uint8Array(32);
crypto.getRandomValues(secret);
const msg = enrollMessage(secret, dep.humans);
const sig = await privateKeyToAccount(demoKey(used)).signMessage({ message: { raw: msg } });
const { sig: rs, pk } = await sigArgs(sig, msg);
console.log('signing demo pass', used, demoAddr);

const ps = { userSecret: secret };
const unproven = await createUnprovenCallTx(
  { zkConfigProvider, publicDataProvider, proofProvider,
    walletProvider: { getCoinPublicKey: () => coinPk, getEncryptionPublicKey: () => encPk, supportedEras: ['v9'] },
    privateStateProvider: {
      forContract: () => ({ get: async () => ps, set: async () => {}, exists: async () => true }),
    },
    contractModuleProvider: { resolve: (a: string) => (a === dep.humans ? async () => humansModule : undefined) },
    config: { networkId: 'preview', ttlSeconds: 1800 },
  } as any,
  { compiledContract: CompiledHumans, contractAddress: dep.humans, privateStateId: 'ps', circuitId: 'enroll', args: [rs, pk, p.siblings, p.isRight] } as any,
);
console.log('unproven built; proving...');
const proven: any = await proofProvider.proveTx(unproven.private.unprovenTx);
const txHex = toHex(proven.serialize());
console.log('proved, bytes', txHex.length / 2);

// Balance with the wallet (no fees), then sponsor pays DUST.
const handle = U.wallet.adoptTransaction(fromHex(txHex), 'Unbound');
const recipe = await U.wallet.balanceUnboundTransaction(handle, { tokenKindsToBalance: ['shielded', 'unshielded'] } as any);
const signed = await U.wallet.signRecipe(recipe, (pdata: any) => U.keystore.signDataAsync(pdata));
const balHex = Buffer.from((await U.wallet.finalizeRecipe(signed)).serialize()).toString('hex');
const r = await fetch(`${sponsor}/sponsor`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ txHex: balHex, contract: dep.humans }) });
const j = await r.json().catch(() => ({}));
console.log('sponsor', r.status, JSON.stringify(j).slice(0, 200));
await U.stop();
