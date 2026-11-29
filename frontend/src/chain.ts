// Browser side of the protocol: wallet connection (DApp Connector v4), providers, ledger reads,
// building and proving transactions, and fee payment (sponsored or by the user's own DUST).
import { CompiledContract } from '@midnight-ntwrk/midnight-js-protocol/v9/compact-js';
import { ContractState } from '@midnight-ntwrk/midnight-js-protocol/v9/compact-runtime';
import { createUnprovenCallTx } from '@midnight-ntwrk/midnight-js-contracts';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { FetchZkConfigProvider } from '@midnight-ntwrk/midnight-js-fetch-zk-config-provider';
import { MidnightBech32m, ShieldedCoinPublicKey, ShieldedEncryptionPublicKey, UnshieldedAddress } from '@midnightntwrk/wallet-sdk-address-format';
import * as humansModule from '../../contracts/managed/humans/contract/index.js';
import * as appModule from '../../contracts/managed/questapp/contract/index.js';
import { localProofProvider, keyMaterial } from '../../src/local-prover.js';
import { memoryPrivateState } from './private-state';

export { humansModule, appModule };
export const hp = humansModule.pureCircuits;
export const ap = appModule.pureCircuits;

export type Deployment = { network: string; humans: string; appA: string; appB: string; snapshotRoot: string; rewardColor: string;
  quests: { A: { id: string; reward: string; max: string }; B: { id: string; reward: string; max: string }; syntheticSnapshotAddresses: string[] } };
export const SPONSOR_URL = (import.meta as any).env?.VITE_SPONSOR_URL as string | undefined;

const need = (v: any, n: string) => { if (!v) throw new Error(`no ${n} in private state`); return v; };
const humansWitnesses = { adminSecret: () => { throw new Error('admin only'); }, userSecret: ({ privateState }: any) => [privateState, need(privateState.userSecret, 'userSecret')] };
const appWitnesses = {
  ownerSecret: () => { throw new Error('owner only'); },
  userSecret: humansWitnesses.userSecret,
  memberPath: ({ privateState }: any) => [privateState, need(privateState.path, 'member path')],
  questCode: ({ privateState }: any) => [privateState, need(privateState.voucher, 'quest code').code],
  codeSiblings: ({ privateState }: any) => [privateState, need(privateState.voucher, 'quest code').siblings],
  codeIsRight: ({ privateState }: any) => [privateState, need(privateState.voucher, 'quest code').isRight],
};
const CompiledHumans = CompiledContract.make('Humans', humansModule.Contract).pipe(
  CompiledContract.withWitnesses(humansWitnesses as any), CompiledContract.withCompiledFileAssets('/zk/humans'));
const CompiledQuestApp = CompiledContract.make('QuestApp', appModule.Contract).pipe(
  CompiledContract.withWitnesses(appWitnesses as any), CompiledContract.withCompiledFileAssets('/zk/questapp'));

// ---------------------------------------------------------------- wallet

export type MidnightWallet = { name: string; icon: string; api: any; config: any; coinPk: string; encPk: string; unshielded: string; payTo: { bytes: Uint8Array } };

export function listWallets(): { key: string; name: string; icon: string; apiVersion: string; connect: (n: string) => Promise<any> }[] {
  const m = (window as any).midnight ?? {};
  return Object.entries<any>(m).filter(([, w]) => w && typeof w.connect === 'function').map(([key, w]) => ({ key, ...w }));
}

const decodeKey = (s: string, kind: any, network: string) => {
  if (/^[0-9a-f]+$/i.test(s)) return s.toLowerCase();
  const d: any = MidnightBech32m.parse(s).decode(kind, network);
  const raw = d.data ?? d.bytes ?? d;
  return typeof raw === 'string' ? raw : Array.from(raw as Uint8Array, (b) => b.toString(16).padStart(2, '0')).join('');
};

export async function connectWallet(w: { name: string; icon: string; connect: (n: string) => Promise<any> }, network: string): Promise<MidnightWallet> {
  const api = await w.connect(network);
  const [config, sh, un] = await Promise.all([api.getConfiguration(), api.getShieldedAddresses(), api.getUnshieldedAddress()]);
  const coinPk = decodeKey(sh.shieldedCoinPublicKey, ShieldedCoinPublicKey, network);
  const encPk = decodeKey(sh.shieldedEncryptionPublicKey, ShieldedEncryptionPublicKey, network);
  const unBytes = MidnightBech32m.parse(un.unshieldedAddress).decode(UnshieldedAddress, network) as any;
  const payTo = { bytes: Uint8Array.from(unBytes.data ?? unBytes) };
  return { name: w.name, icon: w.icon, api, config, coinPk, encPk, unshielded: un.unshieldedAddress, payTo };
}

// ---------------------------------------------------------------- providers and reads

const INDEXER = { http: 'https://indexer.preview.midnight.network/api/v4/graphql', ws: 'wss://indexer.preview.midnight.network/api/v4/graphql/ws' };
let pdp: any;
const publicData = () => (pdp ??= indexerPublicDataProvider(INDEXER.http, INDEXER.ws));

export async function readLedgers(d: Deployment) {
  const read = async (addr: string, f: (s: any) => any) => {
    const st: any = await publicData().queryContractState(addr);
    if (!st) throw new Error(`contract ${addr} not found`);
    return f(st.contractState.deserialize({ v9: ContractState }).data);
  };
  const [h, a, b] = await Promise.all([read(d.humans, humansModule.ledger), read(d.appA, appModule.ledger), read(d.appB, appModule.ledger)]);
  return { humans: h, appA: a, appB: b };
}

/** zk config provider that falls back to a second folder (cross-contract proofs need keys of both). */
const combined = (a: FetchZkConfigProvider<string>, b: FetchZkConfigProvider<string>) => new Proxy(a as any, {
  get(t, p) { const v = t[p]; if (typeof v !== 'function') return v;
    return async (...x: unknown[]) => { try { return await v.apply(t, x); } catch { return (b as any)[p](...x); } }; },
}) as any;
/** fetch that transparently reassembles files the build split into 8 MB parts (see build-web.sh). */
export async function chunkedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const r = await fetch(input, init);
  if (r.ok && !(r.headers.get('content-type') ?? '').includes('text/html')) return r;
  const m = await fetch(`${url}.parts.json`);
  if (!m.ok || (m.headers.get('content-type') ?? '').includes('text/html')) return r;
  const { parts } = await m.json();
  const bufs = await Promise.all(Array.from({ length: parts }, (_, i) =>
    fetch(`${url}.part${String(i).padStart(3, '0')}`).then((x) => { if (!x.ok) throw new Error(`missing part ${i} of ${url}`); return x.arrayBuffer(); })));
  return new Response(new Blob(bufs), { status: 200, headers: { 'content-type': 'application/octet-stream' } });
}
const zk = (name: string) => new FetchZkConfigProvider<string>(`${location.origin}/zk/${name}`, { verify: 'warn', fetchFunc: chunkedFetch } as any);

// Public parameters for the local prover, served from our own origin (Midnight's host sends no CORS headers).
const paramsCache = new Map<number, Promise<Uint8Array>>();
const getParams = (k: number) => {
  if (!paramsCache.has(k)) paramsCache.set(k, chunkedFetch(`/zk-params/bls_midnight_2p${k}`).then(async (r) => {
    if (!r.ok) throw new Error(`params 2^${k} not available (${r.status})`);
    return new Uint8Array(await r.arrayBuffer());
  }));
  return paramsCache.get(k)!;
};

export type ProverMode = 'device' | 'wallet';
const circuitName = (loc: string) => loc.replace(/^contract:[0-9a-f]+\//, '').replace(/\?.*$/, '');

/** One Web Worker per proof, terminated afterwards (frees WASM memory, keeps the page responsive). */
function proveInWorker(preimage: Uint8Array, _loc: string, material: unknown, binding?: bigint): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./prove-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      if (e.data.ready) return worker.postMessage({ preimage, material, binding: binding === undefined ? undefined : String(binding) });
      worker.terminate();
      e.data.ok ? resolve(new Uint8Array(e.data.proof)) : reject(new Error(e.data.error));
    };
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || 'prover worker failed')); };
  });
}
export type Log = (msg: string) => void;

function providers(w: MidnightWallet, kind: 'humans' | 'app', d: Deployment, mode: ProverMode, log: Log) {
  const parts = kind === 'humans' ? [zk('humans')] : [zk('questapp'), zk('humans')];
  const zkc = parts.length === 1 ? parts[0] : combined(parts[0], parts[1]);
  const proofProvider = mode === 'device'
    ? localProofProvider(parts, getParams, (loc, ms) => log(`proved ${circuitName(loc)} on this device in ${(ms / 1000).toFixed(1)}s`), proveInWorker)
    : walletProofProvider(w, parts, log);
  return {
    publicDataProvider: publicData(),
    privateStateProvider: memoryPrivateState(),
    zkConfigProvider: zkc,
    proofProvider,
    walletProvider: { getCoinPublicKey: () => w.coinPk, getEncryptionPublicKey: () => w.encPk, supportedEras: ['v9'] },
    contractModuleProvider: { resolve: (a: string) => (a === d.humans ? async () => humansModule : undefined) },
    config: { networkId: 'preview', ttlSeconds: 1800 },
  } as any;
}

/** Proving through the wallet's own prover (1AM proves on its server: it sees the witnesses). */
function walletProofProvider(w: MidnightWallet, parts: any[], log: Log) {
  let inner: any;
  return {
    supportedEras: ['v9'],
    async proveTx(tx: any, cfg?: any) {
      if (!inner) {
        const { createProofProviderFromHandlers } = await import('@midnight-ntwrk/midnight-js-types');
        const { Transaction, CostModel } = await import('@midnight-ntwrk/midnight-js-protocol/v9');
        const km = keyMaterial(parts, getParams);
        const wp = await w.api.getProvingProvider(km);
        // Ledger v9 also asks the provider for key material; DApp Connector wallets expose only check/prove.
        const pp = { check: wp.check.bind(wp), prove: wp.prove.bind(wp), lookupKey: km.lookupKey, getParams };
        inner = createProofProviderFromHandlers({ v8: undefined, v9: (t: any) => { log('proving with the wallet prover'); return t.deserialize({ v9: Transaction }).prove(pp, CostModel.initialCostModel()); } } as any);
      }
      return inner.proveTx(tx, cfg);
    },
  };
}

// ---------------------------------------------------------------- transactions

const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export async function runCall(opts: {
  w: MidnightWallet; d: Deployment; kind: 'humans' | 'app'; contract: string; circuitId: string; ps: unknown; args: unknown[];
  mode: ProverMode; fee: 'sponsor' | 'self'; log: Log;
}) {
  const { w, d, kind, contract, circuitId, ps, args, mode, fee, log } = opts;
  const pr = providers(w, kind, d, mode, log);
  await pr.privateStateProvider.forContract(contract).set('ps', ps);
  const t0 = performance.now();
  log('running the circuit locally');
  const unproven: any = await createUnprovenCallTx(pr, { compiledContract: kind === 'humans' ? CompiledHumans : CompiledQuestApp,
    contractAddress: contract, privateStateId: 'ps', circuitId, args } as any);
  const t1 = performance.now();
  log(`building the proof (${mode === 'device' ? 'on this device, your secret stays here' : 'with the wallet prover'})`);
  const proven: any = await pr.proofProvider.proveTx(unproven.private.unprovenTx);
  const t2 = performance.now();
  log(`proof ready in ${((t2 - t1) / 1000).toFixed(1)}s, asking the wallet to sign`);
  const txHex = toHex(proven.serialize());
  if (fee === 'sponsor') {
    if (!SPONSOR_URL) throw new Error('no sponsor configured for this site');
    const bal = await w.api.balanceUnsealedTransaction(txHex, { payFees: false });
    log('sending to the fee sponsor');
    const r = await fetch(`${SPONSOR_URL}/sponsor`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ txHex: bal.tx, contract }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`sponsor refused: ${j.error ?? r.status}`);
    log(`submitted, fee paid by the sponsor (tx ${String(j.txId).slice(0, 16)}...)`);
  } else {
    const bal = await w.api.balanceUnsealedTransaction(txHex, { payFees: true });
    await w.api.submitTransaction(bal.tx);
    log('submitted, fee paid from your DUST');
  }
  return { circuitMs: t1 - t0, proveMs: t2 - t1 };
}
