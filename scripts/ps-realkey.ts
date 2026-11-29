// Build a real enroll preimage and POST it to ProofStation WITH the real prover key,
// measuring peak RSS. Tests whether the hosted prover completes where local proving OOMs.
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CompiledContract } from '@midnight-ntwrk/midnight-js-protocol/v9/compact-js';
import { createUnprovenCallTx } from '@midnight-ntwrk/midnight-js-contracts';
import { NodeZkConfigProvider } from '@midnight-ntwrk/midnight-js-node-zk-config-provider';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { createProofProviderFromHandlers, zkConfigToProvingKeyMaterial } from '@midnight-ntwrk/midnight-js-types';
import { Transaction, CostModel, createProvingPayload } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { privateKeyToAccount } from 'viem/accounts';
import { Snapshot, enrollMessage, sigArgs } from '../src/identity.js';
import { demoKey, demoAddress } from '../src/demo-pass.js';
import * as humansModule from '../contracts/managed/humans/contract/index.js';
import { startWallet } from './wallet.js';
import { CONFIG } from './net.js';
import { createCheckPayload, parseCheckResult } from '@midnight-ntwrk/midnight-js-protocol/v9';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const snapData = JSON.parse(readFileSync(resolve(root, 'frontend/public/snapshot.json'), 'utf8'));
const dep = JSON.parse(readFileSync(resolve(root, 'frontend/public/deployment.json'), 'utf8'));
const URLP = 'https://api-preview.1am.xyz';
const zkHum = new NodeZkConfigProvider<string>(resolve(root, 'contracts/managed/humans'));

const witnesses = { adminSecret: () => { throw new Error('admin'); }, userSecret: ({ privateState }: any) => [privateState, privateState.userSecret] };
const CompiledHumans = CompiledContract.make('Humans', humansModule.Contract).pipe(
  CompiledContract.withWitnesses(witnesses as any),
  CompiledContract.withCompiledFileAssets(resolve(root, 'contracts/managed/humans')),
);

// Provider whose check/prove hit ProofStation over HTTP with the real key.
const remote = (url: string) => ({
  check: async (pre: Uint8Array, loc: string) => {
    const cid = loc.replace(/^contract:[0-9a-f]+\//, '').replace(/\?.*$/, '');
    const cfg = await zkHum.get(cid);
    const mat = zkConfigToProvingKeyMaterial(cfg);
    const body = createCheckPayload(pre, mat.ir);
    const r = await fetch(`${url}/check`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body });
    if (!r.ok) throw new Error(`check ${r.status} ${(await r.text()).slice(0, 200)}`);
    return parseCheckResult(new Uint8Array(await r.arrayBuffer()));
  },
  prove: async (pre: Uint8Array, loc: string, b?: bigint) => {
    const cid = loc.replace(/^contract:[0-9a-f]+\//, '').replace(/\?.*$/, '');
    const cfg = await zkHum.get(cid);
    const mat = zkConfigToProvingKeyMaterial(cfg);
    const body = createProvingPayload(pre, b, mat);
    const r = await fetch(`${url}/prove`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body });
    if (!r.ok) throw new Error(`prove ${r.status} ${(await r.text()).slice(0, 300)}`);
    return new Uint8Array(await r.arrayBuffer());
  },
  lookupKey: async (loc: string) => { const cid = loc.replace(/^contract:[0-9a-f]+\//, '').replace(/\?.*$/, ''); return zkConfigToProvingKeyMaterial(await zkHum.get(cid)); },
  getParams: async (k: number) => new Uint8Array(readFileSync(`/tmp/claude-0/zk-params/bls_midnight_2p${k}`)),
});
const rp = remote(URLP);
const proofProvider = createProofProviderFromHandlers({
  v8: undefined,
  v9: (tx: any) => tx.deserialize({ v9: Transaction }).prove(
    { check: rp.check, prove: rp.prove, lookupKey: rp.lookupKey, getParams: rp.getParams },
    CostModel.initialCostModel(),
  ),
} as any);

const U = await startWallet('A');
const st = await U.wallet.waitForSyncedState();
const snap = new Snapshot([...snapData.addresses, ...(snapData.extra ?? [])]);
const i = 0;
const addr = demoAddress(i);
const p = snap.path(addr);
const secret = new Uint8Array(32); crypto.getRandomValues(secret);
const msg = enrollMessage(secret, dep.humans);
const sig = await privateKeyToAccount(demoKey(i)).signMessage({ message: { raw: msg } });
const { sig: rs, pk } = await sigArgs(sig, msg);
console.log('building unproven tx');
const unproven = await createUnprovenCallTx(
  { zkConfigProvider: zkHum, publicDataProvider: indexerPublicDataProvider(CONFIG.indexerHttpUrl, CONFIG.indexerWsUrl),
    proofProvider, walletProvider: { getCoinPublicKey: () => st.shielded.coinPublicKey.toHexString(), getEncryptionPublicKey: () => st.shielded.encryptionPublicKey.toHexString(), supportedEras: ['v9'] },
    privateStateProvider: { forContract: () => ({ get: async () => ({ userSecret: secret }), set: async () => {}, exists: async () => true }) },
    contractModuleProvider: { resolve: (a: string) => (a === dep.humans ? async () => humansModule : undefined) },
    config: { networkId: 'preview', ttlSeconds: 1800 } } as any,
  { compiledContract: CompiledHumans, contractAddress: dep.humans, privateStateId: 'ps', circuitId: 'enroll', args: [rs, pk, p.siblings, p.isRight] } as any,
);
console.log('proving via ProofStation');
const t0 = Date.now();
try {
  const proven: any = await proofProvider.proveTx(unproven.private.unprovenTx);
  console.log('PROVED via ProofStation in', ((Date.now() - t0) / 1000).toFixed(1), 's; bytes', proven.serialize().length);
} catch (e: any) {
  console.log('PROVE FAILED', String(e).slice(0, 400));
}
await U.stop();
