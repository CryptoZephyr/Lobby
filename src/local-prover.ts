// A proof provider that proves in-process with the zkir WASM prover: no proof server, so the user's
// secret never leaves the machine (or the browser tab). Key material comes from any zk config provider;
// public parameters (bls_midnight_2pK) from a loader the caller supplies.
import { provingProvider } from '@midnightntwrk/zkir-v3';
import { Transaction, CostModel } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { createProofProviderFromHandlers, zkConfigToProvingKeyMaterial } from '@midnight-ntwrk/midnight-js-types';

export function localProofProvider(zkConfigProvider: any, getParams: (k: number) => Promise<Uint8Array>, onProve?: (loc: string, ms: number) => void) {
  const km = {
    lookupKey: async (keyLocation: string) => {
      const cfg = await zkConfigProvider.get(keyLocation);
      return cfg ? zkConfigToProvingKeyMaterial(cfg) : undefined;
    },
    getParams,
  };
  const base = provingProvider(km as any);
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
    v9: (tx: any) => tx.deserialize({ v9: Transaction }).prove(pp, CostModel.initialCostModel()),
  } as any);
}
