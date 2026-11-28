// Sponsor side of fee sponsorship: add the DUST fee to a user's finalized transaction and submit.
// No contract imports, so the hosted sponsor needs only npm ci.
import { fromHex } from '@midnight-ntwrk/midnight-js-utils';

const ttl = () => new Date(Date.now() + 30 * 60_000);

/** SPONSOR SIDE: policy hook, add DUST, sign, finalize, submit. Returns the tx id. */
export async function sponsor(s: { wallet: any; keystore: any }, txHex: string, policy: (txHex: string) => void = () => {}) {
  policy(txHex);
  const handle = s.wallet.adoptTransaction(fromHex(txHex), 'Finalized');
  const recipe = await s.wallet.balanceFinalizedTransaction(handle, { ttl: ttl(), tokenKindsToBalance: ['dust'] } as any);
  const signed = await s.wallet.signRecipe(recipe, (p: any) => s.keystore.signDataAsync(p));
  const finalized = await s.wallet.finalizeRecipe(signed);
  return String(await s.wallet.submitTransaction(finalized));
}
