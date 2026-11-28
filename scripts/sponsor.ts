// Sponsored fees. The user's wallet builds, proves and balances only shielded/unshielded parts, signs and
// finalizes. The sponsor wallet adds the DUST fee only, signs, finalizes and submits. The user never needs
// NIGHT or DUST. Proven on Preview in spike 14.
import { createUnprovenCallTx } from '@midnight-ntwrk/midnight-js-contracts';
import { toHex, fromHex } from '@midnight-ntwrk/midnight-js-utils';
import { CompiledHumans, CompiledQuestApp } from '../src/contracts.js';

const ttl = () => new Date(Date.now() + 30 * 60_000);

/** USER SIDE: returns a finalized transaction with no DUST fee, hex encoded. */
export async function buildUnfunded(user: { wallet: any; keystore: any }, c: any, kind: 'humans' | 'app', addr: string, circuitId: string, ps: unknown, args: unknown[]) {
  await c.setPS(addr, ps);
  const prov = kind === 'humans' ? c.humansProv() : c.appProv();
  const compiledContract = kind === 'humans' ? CompiledHumans : CompiledQuestApp;
  const t0 = Date.now();
  const unproven: any = await createUnprovenCallTx(prov, { compiledContract, contractAddress: addr, privateStateId: 'ps', circuitId, args } as any);
  const t1 = Date.now();
  const proven: any = await prov.proofProvider.proveTx(unproven.private.unprovenTx);
  const t2 = Date.now();
  const handle = user.wallet.adoptTransaction(proven.serialize(), 'Unbound');
  const recipe = await user.wallet.balanceUnboundTransaction(handle, { ttl: ttl(), tokenKindsToBalance: ['shielded', 'unshielded'] } as any);
  const signed = await user.wallet.signRecipe(recipe, (p: any) => user.keystore.signDataAsync(p));
  const finalized: any = await user.wallet.finalizeRecipe(signed);
  return { txHex: toHex(finalized.serialize()), timings: { buildMs: t1 - t0, proveMs: t2 - t1, bindMs: Date.now() - t2 } };
}

/** SPONSOR SIDE: policy hook, add DUST, sign, finalize, submit. Returns the tx id. */
export async function sponsor(s: { wallet: any; keystore: any }, txHex: string, policy: (txHex: string) => void = () => {}) {
  policy(txHex);
  const handle = s.wallet.adoptTransaction(fromHex(txHex), 'Finalized');
  const recipe = await s.wallet.balanceFinalizedTransaction(handle, { ttl: ttl(), tokenKindsToBalance: ['dust'] } as any);
  const signed = await s.wallet.signRecipe(recipe, (p: any) => s.keystore.signDataAsync(p));
  const finalized = await s.wallet.finalizeRecipe(signed);
  return String(await s.wallet.submitTransaction(finalized));
}
