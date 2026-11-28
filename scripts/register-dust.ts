// Registers this wallet's tNIGHT for DUST generation, then waits for a spendable DUST balance.
// Usage: npm run dust            (register, then wait for DUST)
//        npm run dust:status     (sync and report only, sends nothing)
import * as Rx from 'rxjs';
import { DustAddress, MidnightBech32m } from '@midnightntwrk/wallet-sdk';
import { unshieldedToken } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { NETWORK_ID, formatNight, formatDust } from './net.js';
import { startWallet } from './wallet.js';

const statusOnly = process.argv.includes('--status');
const SYNC_TIMEOUT_MS = Number(process.env['SYNC_TIMEOUT_MS'] ?? 90 * 60_000);

const { wallet, keystore, stop } = await startWallet(process.env['WALLET_NAME'] ?? 'A');
console.log(`Network ${NETWORK_ID}. Wallet: ${keystore.getBech32Address()}`);

const timer = setInterval(async () => {
  const s = await Rx.firstValueFrom(wallet.state());
  const night = s.unshielded.balances[unshieldedToken().raw] ?? 0n;
  console.log(`  syncing... synced=${s.isSynced} tNIGHT=${formatNight(night)} DUST=${formatDust(s.dust.balance(new Date()))}`);
}, 15_000);

const fail = (msg: string): never => { clearInterval(timer); console.error(msg); void stop(); process.exit(1); };
const guard = setTimeout(() => fail(`Timed out after ${SYNC_TIMEOUT_MS / 1000}s. Re-run. Sync restarts from zero each run because wallet state is in memory.`), SYNC_TIMEOUT_MS);

try {
  const state = await wallet.waitForSyncedState();
  const night = state.unshielded.balances[unshieldedToken().raw] ?? 0n;
  console.log(`Synced. tNIGHT balance: ${formatNight(night)}`);
  const NIGHT = unshieldedToken().raw;
  // Only NIGHT can generate DUST. Other unshielded tokens in the wallet must be ignored.
  const unregistered = state.unshielded.availableCoins.filter((c) => c.utxo.type === NIGHT && c.meta?.registeredForDustGeneration !== true);

  if (night === 0n) fail('No tNIGHT in this wallet yet. Fund it from the faucet first.');
  if (statusOnly) {
    console.log(`Unregistered NIGHT UTXOs: ${unregistered.length}. DUST: ${formatDust(state.dust.balance(new Date()))}`);
  } else if (unregistered.length === 0) {
    console.log('All NIGHT is already registered for DUST generation.');
  } else {
    const target = String(DustAddress.encodePublicKey(NETWORK_ID, state.dust.publicKey));
    const dustReceiver = MidnightBech32m.parse(target).decode(DustAddress, NETWORK_ID);
    const { fee } = await wallet.estimateRegistration(unregistered);
    console.log(`Waiting for enough generated DUST to pay the registration fee (${formatDust(fee)})...`);
    await wallet.waitForGeneratedDust(unregistered, fee);
    const recipe = await wallet.registerNightUtxosForDustGeneration(
      unregistered,
      keystore.getPublicKey(),
      async (payload) => keystore.signData(payload),
      dustReceiver,
    );
    const finalized = await wallet.finalizeRecipe(recipe);
    const txId = await wallet.submitTransaction(finalized);
    console.log(`Registration submitted: ${String(txId)}`);
  }

  if (!statusOnly) {
    await Rx.firstValueFrom(
      wallet.state().pipe(Rx.throttleTime(5_000), Rx.filter((s) => s.isSynced), Rx.filter((s) => s.dust.balance(new Date()) > 0n)),
    );
    const dust = (await Rx.firstValueFrom(wallet.state())).dust.balance(new Date());
    console.log(`DUST balance: ${formatDust(dust)}`);
  }
} finally {
  clearTimeout(guard);
  clearInterval(timer);
  await stop();
}
process.exit(0);
