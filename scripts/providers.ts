import { createHash } from 'node:crypto';
import type pino from 'pino';
import { MidnightWalletProvider, type EnvironmentConfiguration } from '@midnight-ntwrk/testkit-js';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { httpClientProofProvider } from '@midnight-ntwrk/midnight-js-http-client-proof-provider';
import { NodeZkConfigProvider } from '@midnight-ntwrk/midnight-js-node-zk-config-provider';
import { levelPrivateStateProvider } from '@midnight-ntwrk/midnight-js-level-private-state-provider';
import { CONFIG, NETWORK_ID } from './net.js';

// Needs upper, lower, digit and special characters and no sequential patterns.
export function derivePassword(material: string) {
  for (let i = 0; ; i++) {
    const hex = createHash('sha256').update(`private-state:${i}:${material}`).digest('hex');
    const pw = `Pw@${hex.slice(0, 24).toUpperCase()}x${hex.slice(24, 48)}!`;
    if (!/(0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef|ABCD|BCDE|CDEF)/.test(pw)) return pw;
  }
}

export async function buildProviders(
  logger: pino.Logger,
  wallet: any,
  seeds: any,
  keystore: any,
  address: string,
  opts: { zkConfigPath: string; storeName: string },
) {
  const env: EnvironmentConfiguration = {
    walletNetworkId: NETWORK_ID, networkId: NETWORK_ID,
    indexer: CONFIG.indexerHttpUrl, indexerWS: CONFIG.indexerWsUrl,
    node: CONFIG.node.replace(/^ws/, 'http'), nodeWS: CONFIG.node,
    faucet: '', proofServer: CONFIG.proofServer,
  };
  const walletProvider = await MidnightWalletProvider.withWallet(logger, env, wallet, seeds, keystore);
  const zkConfigProvider = new NodeZkConfigProvider<string>(opts.zkConfigPath);
  return {
    privateStateProvider: levelPrivateStateProvider({
      privateStateStoreName: `${opts.storeName}-${NETWORK_ID}`,
      privateStoragePasswordProvider: () =>
        process.env['PRIVATE_STATE_PASSWORD'] ?? derivePassword(`${seeds.shielded.toString()}:${address}`),
      accountId: walletProvider.getCoinPublicKey(),
    }),
    publicDataProvider: indexerPublicDataProvider(CONFIG.indexerHttpUrl, CONFIG.indexerWsUrl),
    zkConfigProvider,
    proofProvider: httpClientProofProvider(CONFIG.proofServer, zkConfigProvider),
    walletProvider,
    midnightProvider: walletProvider,
    config: { networkId: NETWORK_ID, ttlSeconds: 3600 },
  } as any;
}
