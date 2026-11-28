// Sends tNIGHT from the dev wallet (A) to any Midnight address on the configured network.
// Usage: npm run send -- <mn_addr_preview1...> <amount in tNIGHT>
import { MidnightBech32m, UnshieldedAddress } from '@midnightntwrk/wallet-sdk';
import { unshieldedToken } from '@midnight-ntwrk/midnight-js-protocol/v9';
import * as Rx from 'rxjs';
import { NETWORK_ID, formatNight } from './net.js';
import { startWallet } from './wallet.js';

const [to, amountArg] = process.argv.slice(2);
if (!to || !amountArg || !/^\d+(\.\d{1,6})?$/.test(amountArg)) { console.error('Usage: npm run send -- <mn_addr_...> <amount in tNIGHT, up to 6 decimals>'); process.exit(1); }
const [whole, frac = ''] = amountArg.split('.');
const amount = BigInt(whole) * 1_000_000n + BigInt(frac.padEnd(6, '0'));
if (amount <= 0n || amount > 2_000_000_000n) { console.error('Amount must be between 0 and 2000 tNIGHT.'); process.exit(1); }

// Fails here if the address is for another network or is not an unshielded address.
const receiver = MidnightBech32m.parse(to).decode(UnshieldedAddress, NETWORK_ID);

const w = await startWallet('A');
try {
  const state: any = await w.wallet.waitForSyncedState();
  const NIGHT = unshieldedToken().raw;
  const have = state.unshielded.balances[NIGHT] ?? 0n;
  console.log(`Sending ${formatNight(amount)} tNIGHT on ${NETWORK_ID} to ${to}. Dev wallet holds ${formatNight(have)}.`);
  if (have < amount) throw new Error('Dev wallet balance is too low.');
  const recipe = await w.wallet.transferTransaction([{ type: 'unshielded', outputs: [{ amount, receiverAddress: receiver, type: NIGHT }] } as any], { ttl: new Date(Date.now() + 30 * 60_000) });
  const signed = await w.wallet.signRecipe(recipe, async (p: any) => w.keystore.signData(p));
  const id = await w.wallet.submitTransaction(await w.wallet.finalizeRecipe(signed));
  console.log(`Submitted. Transaction identifier: ${String(id)}`);
} finally {
  await w.stop();
}
process.exit(0);
