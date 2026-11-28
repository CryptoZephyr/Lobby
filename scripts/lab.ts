// Shared helper for on-chain spikes: connects the dev wallet and Midnight providers.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pino from 'pino';
import { ContractState } from '@midnight-ntwrk/midnight-js-protocol/v9/compact-runtime';
import { NETWORK_ID } from './net.js';
import { startWallet } from './wallet.js';
import { buildProviders } from './providers.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export async function connect(opts: { zkConfigPath: string; storeName: string }) {
  const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info', transport: { target: 'pino-pretty' } });
  const w = await startWallet();
  logger.info(`Network ${NETWORK_ID}. Wallet ${w.address}`);
  const synced = await w.wallet.waitForSyncedState();
  logger.info(`Synced. DUST available: ${synced.dust.balance(new Date())}`);
  const providers = await buildProviders(logger, w.wallet, w.seeds, w.keystore, w.address, opts);
  return { logger, providers, ...w };
}

/** Reads a deployed contract's public ledger through the indexer. */
export async function readLedger<L>(providers: any, address: string, ledgerFn: (state: any) => L): Promise<L> {
  const st = await providers.publicDataProvider.queryContractState(address);
  if (!st) throw new Error(`Contract ${address} not found`);
  return ledgerFn(st.contractState.deserialize({ v9: ContractState }).data);
}

export function saveDeployment(spike: string, data: Record<string, unknown>) {
  mkdirSync(resolve(root, 'deployments'), { recursive: true });
  const f = resolve(root, 'deployments', `${spike}.${NETWORK_ID}.json`);
  writeFileSync(f, JSON.stringify({ network: NETWORK_ID, ...data, at: new Date().toISOString() }, null, 2) + '\n');
  return f;
}

export function loadDeployment(spike: string): { contractAddress: string } & Record<string, unknown> {
  const f = resolve(root, 'deployments', `${spike}.${NETWORK_ID}.json`);
  if (!existsSync(f)) throw new Error(`No deployment for spike ${spike} on ${NETWORK_ID}. Run its onchain script first.`);
  return JSON.parse(readFileSync(f, 'utf8'));
}

/** Runs a step, logs pass/fail with timing, and never throws. Returns the outcome for the report. */
export async function step<T>(logger: pino.Logger, name: string, fn: () => Promise<T>) {
  const t = Date.now();
  try {
    const value = await fn();
    logger.info(`PASS ${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
    return { ok: true as const, value };
  } catch (e) {
    logger.error(`FAIL ${name}: ${String((e as Error)?.message ?? e).slice(0, 300)}`);
    return { ok: false as const, error: String((e as Error)?.message ?? e) };
  }
}
