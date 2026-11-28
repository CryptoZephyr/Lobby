// A proof provider that proves in-process with the zkir WASM prover: no proof server, so the user's
// secret never leaves the machine (or the browser tab). Key material comes from any zk config provider;
// public parameters (bls_midnight_2pK) from a loader the caller supplies.
import { provingProvider } from '@midnightntwrk/zkir-v3';
import { Transaction, CostModel } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { createProofProviderFromHandlers, zkConfigToProvingKeyMaterial, ZKConfigRegistry } from '@midnight-ntwrk/midnight-js-types';

/** Key material for a prover. zkProviders: one per compiled contract the transaction touches. */
export function keyMaterial(zkProviders: any[], getParams: (k: number) => Promise<Uint8Array>) {
  const registry = new ZKConfigRegistry(zkProviders);
  return {
    // Key locations look like contract:<address>/<circuit>?vk=<hash>; the registry matches them by verifier key.
    lookupKey: async (keyLocation: string) => {
      const cfg = await registry.resolveKeyLocation(keyLocation);
      if (cfg) return zkConfigToProvingKeyMaterial(cfg);
      for (const z of zkProviders) { try { return zkConfigToProvingKeyMaterial(await z.get(keyLocation)); } catch { /* next */ } }
      return undefined;
    },
    getParams,
  };
}

/** zkProviders: one per compiled contract the transaction touches (caller and callee for cross-contract). */
/** proveFn: optional replacement for in-thread proving (the browser runs it in a Web Worker). */
export type ProveFn = (preimage: Uint8Array, keyLocation: string, material: unknown, binding?: bigint) => Promise<Uint8Array>;
export function localProofProvider(zkProviders: any[], getParams: (k: number) => Promise<Uint8Array>, onProve?: (loc: string, ms: number) => void, proveFn?: ProveFn) {
  const km = keyMaterial(zkProviders, getParams);
  const inThread = provingProvider(km as any);
  const base = {
    check: (p: Uint8Array, loc: string) => inThread.check(p, loc),
    prove: async (p: Uint8Array, loc: string, b?: bigint) => (proveFn ? proveFn(p, loc, await km.lookupKey(loc), b) : inThread.prove(p, loc, b)),
  };
  const pp = {
    check: (p: Uint8Array, loc: string) => base.check(p, loc),
    prove: async (p: Uint8Array, loc: string, b?: bigint) => {
      const t = Date.now();
      try { return await base.prove(p, loc, b); } finally { onProve?.(loc, Date.now() - t); }
    },
    lookupKey: km.lookupKey,
    getParams,
  };
  return createProofProviderFromHandlers({
    v8: undefined,
    v9: (tx: any) => tx.deserialize({ v9: Transaction }).prove(pp, CostModel.initialCostModel()),
  } as any);
}
