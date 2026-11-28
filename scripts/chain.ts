// Shared on-chain helpers: providers for Humans and QuestApp, private state, calls, ledger reads.
import { deployContract, submitCallTx } from '@midnight-ntwrk/midnight-js-contracts';
import { NodeZkConfigProvider } from '@midnight-ntwrk/midnight-js-node-zk-config-provider';
import { httpClientProofProvider } from '@midnight-ntwrk/midnight-js-http-client-proof-provider';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG, NETWORK_ID } from './net.js';
import { localProofProvider } from '../src/local-prover.js';
import { readLedger } from './lab.js';
import { CompiledHumans, CompiledQuestApp, humansModule, appModule, zkPath } from '../src/contracts.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Operator secrets (admin and app owners). Gitignored, never printed. */
const SECRETS = resolve(root, '.operator.json');
export function operatorSecrets(): { admin: string; ownerA: string; ownerB: string } {
  if (!existsSync(SECRETS)) throw new Error('no .operator.json; run scripts/deploy.ts first');
  return JSON.parse(readFileSync(SECRETS, 'utf8'));
}
export function saveOperatorSecrets(s: { admin: string; ownerA: string; ownerB: string }) {
  writeFileSync(SECRETS, JSON.stringify(s, null, 2), { mode: 0o600 });
}

export type Deployment = { network: string; humans: string; appA: string; appB: string; snapshotRoot: string; rewardColor: string; quests: Record<string, unknown>; at: string };
const DEPLOY = resolve(root, 'deployments', `${NETWORK_ID}.json`);
export const loadDeployment = (): Deployment => JSON.parse(readFileSync(DEPLOY, 'utf8'));
export const saveDeployment = (d: Omit<Deployment, 'network' | 'at'>) =>
  writeFileSync(DEPLOY, JSON.stringify({ network: NETWORK_ID, ...d, at: new Date().toISOString() }, null, 2) + '\n');

/** zk config provider that falls back to a second compiled folder (cross-contract proofs need both). */
export const combinedZk = (a: string, b: string) => {
  const primary: any = new NodeZkConfigProvider<string>(a), secondary: any = new NodeZkConfigProvider<string>(b);
  return new Proxy(primary, {
    get(t, p) {
      const v = t[p];
      if (typeof v !== 'function') return v;
      return async (...x: unknown[]) => { try { return await v.apply(t, x); } catch { return secondary[p](...x); } };
    },
  }) as any;
};

const PARAMS = process.env['ZK_PARAMS_DIR'] ?? '/tmp/claude-0/zk-params';
export const proveLog: { loc: string; ms: number }[] = [];
const fileParams = async (k: number) => new Uint8Array(readFileSync(resolve(PARAMS, `bls_midnight_2p${k}`)));

/** prover 'server' uses the proof server; 'local' proves in-process with the WASM prover. */
export function chain(pr: any, humansAddr = () => '', prover: 'server' | 'local' = 'server') {
  const proofFor = (zk: any, parts: any[] = [zk]) => prover === 'local'
    ? localProofProvider(parts, fileParams, (loc, ms) => proveLog.push({ loc, ms }))
    : httpClientProofProvider(CONFIG.proofServer, zk);
  const humansProv = () => {
    const zk = new NodeZkConfigProvider<string>(zkPath('humans'));
    return { ...pr, zkConfigProvider: zk, proofProvider: proofFor(zk) };
  };
  const appProv = () => {
    const zk = combinedZk(zkPath('questapp'), zkPath('humans'));
    const parts = [new NodeZkConfigProvider<string>(zkPath('questapp')), new NodeZkConfigProvider<string>(zkPath('humans'))];
    return { ...pr, zkConfigProvider: zk, proofProvider: proofFor(zk, parts),
      contractModuleProvider: { resolve: (a: string) => (a === humansAddr() ? async () => humansModule : undefined) } };
  };
  const setPS = (addr: string, ps: unknown) => pr.privateStateProvider.forContract(addr).set('ps', ps);
  return {
    humansProv, appProv, setPS,
    deployHumans: async (ps: unknown) => {
      const r: any = await deployContract(humansProv(), { compiledContract: CompiledHumans, privateStateId: 'ps', initialPrivateState: ps } as any);
      return r.deployTxData.public.contractAddress as string;
    },
    deployApp: async (ps: unknown, humans: string) => {
      const r: any = await deployContract(appProv(), { compiledContract: CompiledQuestApp, privateStateId: 'ps', initialPrivateState: ps,
        args: [{ bytes: Uint8Array.from(Buffer.from(humans, 'hex')) }] } as any);
      return r.deployTxData.public.contractAddress as string;
    },
    humans: async (addr: string, circuitId: string, ps: unknown, args: unknown[]) => {
      await setPS(addr, ps);
      return submitCallTx(humansProv(), { compiledContract: CompiledHumans, contractAddress: addr, privateStateId: 'ps', circuitId, args } as any);
    },
    app: async (addr: string, circuitId: string, ps: unknown, args: unknown[]) => {
      await setPS(addr, ps);
      return submitCallTx(appProv(), { compiledContract: CompiledQuestApp, contractAddress: addr, privateStateId: 'ps', circuitId, args } as any);
    },
    humansLedger: (addr: string) => readLedger(pr, addr, humansModule.ledger),
    appLedger: (addr: string) => readLedger(pr, addr, appModule.ledger),
  };
}

export const errChain = (e: any) => [e?.message, e?.cause?.message, e?.cause?.cause?.message].filter(Boolean).join(' | ');
export async function rejects(fn: () => Promise<unknown>, re: RegExp) {
  try { await fn(); } catch (e: any) {
    const c = errChain(e);
    if (re.test(c)) return c.match(re)![0];
    throw new Error(`unexpected error: ${c.slice(0, 300)}`);
  }
  throw new Error('call unexpectedly succeeded');
}
