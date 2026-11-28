import { Buffer } from 'node:buffer';
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  WalletSeeds, WalletFacade, ShieldedWallet, DustWallet, UnshieldedWallet, createKeystore, PublicKey,
  InMemoryTransactionHistoryStorage, WalletEntrySchema, mergeWalletEntries,
} from '@midnightntwrk/wallet-sdk';
import { CONFIG, NETWORK_ID } from './net.js';
import { ensureSeed } from './gen-wallet.js';

const CACHE_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)), '.wallet-cache');
const cacheFile = (name: string) => resolve(CACHE_DIR, name === 'A' ? `${NETWORK_ID}.json` : `${NETWORK_ID}.${name}.json`);

type Snapshot = { address: string; shielded: string; unshielded: string; dust: string };

function loadSnapshot(name: string, address: string): Snapshot | undefined {
  const f = cacheFile(name);
  // Hosts without a disk (free tiers) can pass the snapshot in WALLET_SNAPSHOT_B64; a newer file on disk wins.
  const fromEnv = process.env['WALLET_SNAPSHOT_B64'];
  if (!existsSync(f) && fromEnv) {
    try {
      const s = JSON.parse(Buffer.from(fromEnv, 'base64').toString('utf8')) as Snapshot;
      if (s.address === address) return s;
    } catch { /* ignore a bad value */ }
  }
  if (process.env['NO_WALLET_CACHE'] === '1' || !existsSync(f)) return undefined;
  try {
    const s = JSON.parse(readFileSync(f, 'utf8')) as Snapshot;
    return s.address === address ? s : undefined;
  } catch { return undefined; }
}

export async function saveSnapshot(wallet: WalletFacade, address: string, name = 'A') {
  const snap: Snapshot = {
    address,
    shielded: (await wallet.shielded.serializeState()) as unknown as string,
    unshielded: (await wallet.unshielded.serializeState()) as unknown as string,
    dust: (await wallet.dust.serializeState()) as unknown as string,
  };
  mkdirSync(CACHE_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(cacheFile(name), JSON.stringify(snap), { mode: 0o600 });
  chmodSync(cacheFile(name), 0o600);
}

/** Starts the dev wallet, restoring from a cached snapshot when one exists. Snapshots are saved every minute while syncing. */
export async function startWallet(name = 'A') {
  // Wallet A must already exist (npm run wallet:new). Other wallets are created on first use.
  const seed = name === 'A' ? (await import('./gen-wallet.js')).readSeed('A') : ensureSeed(name);
  if (!seed) throw new Error('No wallet seed. Run `npm run wallet:new` or set WALLET_SEED.');
  const seeds = WalletSeeds.fromMasterSeed(Buffer.from(seed, 'hex'));
  const keystore = createKeystore({ kind: 'schnorr', secret: seeds.unshielded }, NETWORK_ID);
  const address = String(keystore.getBech32Address());
  const snap = loadSnapshot(name, address);

  let wallet: WalletFacade;
  const configuration = {
    networkId: NETWORK_ID,
    indexerClientConnection: { indexerHttpUrl: CONFIG.indexerHttpUrl, indexerWsUrl: CONFIG.indexerWsUrl },
    // WALLET_PROVER=wasm proves the wallet's own parts (DUST spends) in-process, for hosts with no proof server.
    ...(process.env['WALLET_PROVER'] === 'wasm'
      ? { provers: { v9: { kind: 'wasm' as const } } }
      : { provingServerUrl: new URL(CONFIG.proofServer) }),
    relayURL: new URL(CONFIG.node),
    txHistoryStorage: new InMemoryTransactionHistoryStorage(WalletEntrySchema, mergeWalletEntries),
    costParameters: { additionalFeeOverhead: 300_000_000_000_000n, feeBlocksMargin: 5 },
  };
  const build = (restore: Snapshot | undefined) =>
    WalletFacade.init({
      configuration,
      shielded: (c) => (restore ? ShieldedWallet(c).restore(restore.shielded) : ShieldedWallet(c).startWithSeed(seeds.shielded)),
      unshielded: (c) => (restore ? UnshieldedWallet(c).restore(restore.unshielded) : UnshieldedWallet(c).startWithPublicKey(PublicKey.fromKeyStore(keystore))),
      dust: (c) => (restore ? DustWallet(c).restore(restore.dust) : DustWallet(c).startWithSeed(seeds.dust)),
    });
  try {
    wallet = await build(snap);
    if (snap) console.log('Restored wallet from cached snapshot.');
  } catch (e) {
    console.log(`Snapshot unusable (${String(e).slice(0, 120)}), starting fresh.`);
    wallet = await build(undefined);
  }
  await wallet.start(seeds);

  const timer = setInterval(() => { void saveSnapshot(wallet, address, name).catch(() => {}); }, 60_000);
  const stop = async () => {
    clearInterval(timer);
    await saveSnapshot(wallet, address, name).catch(() => {});
    await wallet.stop();
  };
  return { wallet, keystore, seeds, address, stop };
}
