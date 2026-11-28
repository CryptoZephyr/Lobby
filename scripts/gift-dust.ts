// Redirects wallet B's registered NIGHT so the DUST it generates goes to another wallet's DUST address.
// This is Midnight's documented "redesignation": DUST itself cannot be sent, but the DUST a registered NIGHT coin
// generates can be pointed at any DUST address. It applies to every registered NIGHT coin B passes in, and to NIGHT
// that arrives at B's address later. B pays the fee from its own DUST.
// Usage: npm run gift-dust -- <mn_dust_preview1...>
import * as Rx from 'rxjs';
import { DustAddress, MidnightBech32m } from '@midnightntwrk/wallet-sdk';
import { unshieldedToken } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { NETWORK_ID, formatNight, formatDust } from './net.js';
import { startWallet } from './wallet.js';

const [dustTo] = process.argv.slice(2);
if (!dustTo) { console.error('Usage: npm run gift-dust -- <mn_dust_preview1...>'); process.exit(1); }
// Throws for a wrong-network or non-DUST address, before anything starts.
const receiver = MidnightBech32m.parse(dustTo).decode(DustAddress, NETWORK_ID);

const NIGHT = unshieldedToken().raw;
const B = await startWallet('B');
try {
  const state: any = await B.wallet.waitForSyncedState();
  const registered = state.unshielded.availableCoins.filter((c: any) => c.utxo.type === NIGHT && c.meta?.registeredForDustGeneration === true);
  if (registered.length === 0) throw new Error('Wallet B has no registered NIGHT to redirect.');
  const total = registered.reduce((n: bigint, c: any) => n + BigInt(c.utxo.value), 0n);
  const dustNow = state.dust.balance(new Date());
  console.log(`Redirecting ${registered.length} registered NIGHT coin(s), ${formatNight(total)} tNIGHT, to ${dustTo.slice(0, 30)}...`);
  console.log(`B's own DUST (pays the fee): ${formatDust(dustNow)}`);

  const recipe = await B.wallet.registerNightUtxosForDustGeneration(registered, B.keystore.getPublicKey(), async (p: any) => B.keystore.signData(p), receiver);
  // Re-registering already registered NIGHT carries no fee payment, so balance it with DUST.
  const balanced = await B.wallet.balanceUnprovenTransaction((recipe as any).transaction, { ttl: new Date(Date.now() + 30 * 60_000), tokenKindsToBalance: ['dust'] } as any);
  const id = await B.wallet.submitTransaction(await B.wallet.finalizeRecipe(balanced));
  console.log('Redirect submitted', String(id));
  const after: any = await Rx.firstValueFrom(B.wallet.state());
  console.log(`B coins registered after submit: ${after.unshielded.availableCoins.filter((c: any) => c.meta?.registeredForDustGeneration).length}`);
} finally {
  await B.stop();
}
process.exit(0);
