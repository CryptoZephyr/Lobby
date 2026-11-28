// Reusable DUST registration for any wallet started with startWallet().
import * as Rx from 'rxjs';
import { DustAddress, MidnightBech32m } from '@midnightntwrk/wallet-sdk';
import { unshieldedToken } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { NETWORK_ID, formatDust } from './net.js';

export async function registerForDust(wallet: any, keystore: any, log: (m: string) => void = console.log) {
  const state = await wallet.waitForSyncedState();
  const NIGHT = unshieldedToken().raw;
  const unregistered = state.unshielded.availableCoins.filter((c: any) => c.utxo.type === NIGHT && c.meta?.registeredForDustGeneration !== true);
  if (unregistered.length === 0) { log('All NIGHT already registered for DUST generation.'); return; }
  const target = String(DustAddress.encodePublicKey(NETWORK_ID, state.dust.publicKey));
  const receiver = MidnightBech32m.parse(target).decode(DustAddress, NETWORK_ID);
  const { fee } = await wallet.estimateRegistration(unregistered);
  log(`Waiting for enough generated DUST to pay the registration fee (${formatDust(fee)})...`);
  // The SDK's own wait gives up after a few minutes. A small wallet generates DUST slowly, so retry.
  for (let attempt = 1; ; attempt++) {
    try { await wallet.waitForGeneratedDust(unregistered, fee); break; }
    catch (e) { if (attempt >= 8) throw e; log(`still waiting for DUST to accrue (attempt ${attempt})...`); }
  }
  const recipe = await wallet.registerNightUtxosForDustGeneration(unregistered, keystore.getPublicKey(), async (p: any) => keystore.signData(p), receiver);
  const txId = await wallet.submitTransaction(await wallet.finalizeRecipe(recipe));
  log(`Registration submitted: ${String(txId)}`);
  await Rx.firstValueFrom(wallet.state().pipe(Rx.throttleTime(5_000), Rx.filter((s: any) => s.isSynced), Rx.filter((s: any) => s.dust.balance(new Date()) > 0n)));
  log(`DUST balance: ${formatDust((await Rx.firstValueFrom(wallet.state()) as any).dust.balance(new Date()))}`);
}
