// Creates a throwaway Midnight dev wallet. Offline: no network calls.
// The master seed is written to .env (gitignored, mode 600) and never printed.
// Only PUBLIC addresses are printed. Safe to paste into a faucet or share.
import { Buffer } from 'node:buffer';
import { existsSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WalletSeeds, generateRandomSeed, createKeystore } from '@midnightntwrk/wallet-sdk';

const ENV_PATH = resolve(fileURLToPath(new URL('..', import.meta.url)), '.env');

const varName = (name: string) => (name === 'A' ? 'WALLET_SEED' : `WALLET_SEED_${name}`);

export function readSeed(name = 'A'): string | undefined {
  // An environment variable (64 hex chars) wins over the .env file. Wallet A is WALLET_SEED, wallet B is WALLET_SEED_B.
  const v = varName(name);
  const fromEnv = process.env[v]?.trim();
  if (fromEnv && /^[0-9a-f]{64}$/.test(fromEnv)) return fromEnv;
  if (!existsSync(ENV_PATH)) return undefined;
  const m = readFileSync(ENV_PATH, 'utf8').match(new RegExp(`^${v}=([0-9a-f]{64})$`, 'm'));
  return m?.[1];
}

/** Returns the named wallet's seed, creating and saving a new one to .env if it does not exist. Never prints the seed. */
export function ensureSeed(name: string): string {
  const existing = readSeed(name);
  if (existing) return existing;
  const seed = Buffer.from(generateRandomSeed()).toString('hex');
  const prev = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, 'utf8') : '';
  writeFileSync(ENV_PATH, `${prev}${prev && !prev.endsWith('\n') ? '\n' : ''}${varName(name)}=${seed}\n`, { mode: 0o600 });
  chmodSync(ENV_PATH, 0o600);
  return seed;
}

export function addressesFor(seedHex: string, networkId: string) {
  const seeds = WalletSeeds.fromMasterSeed(Buffer.from(seedHex, 'hex'));
  const keystore = createKeystore({ kind: 'schnorr', secret: seeds.unshielded }, networkId);
  return { unshielded: String(keystore.getBech32Address()) };
}

function main() {
  const networkId = process.env['MIDNIGHT_NETWORK'] ?? 'preview';
  let seed = readSeed();
  if (seed) {
    console.log('Reusing existing dev wallet (WALLET_SEED env var or .env)');
  } else {
    seed = Buffer.from(generateRandomSeed()).toString('hex');
    writeFileSync(ENV_PATH, `WALLET_SEED=${seed}\n`, { flag: 'wx', mode: 0o600 });
    chmodSync(ENV_PATH, 0o600);
    console.log('Created a new dev wallet. Seed saved to .env (gitignored). Back it up if you fund it.');
  }
  const { unshielded } = addressesFor(seed, networkId);
  console.log(`Network:    ${networkId}`);
  console.log(`Unshielded: ${unshielded}`);
  console.log('Send test tNIGHT to the unshielded address above, then register it for DUST.');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main();
