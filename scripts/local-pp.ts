import { provingProvider } from '@midnightntwrk/zkir-v3';
import { zkConfigToProvingKeyMaterial, ZKConfigRegistry } from '@midnight-ntwrk/midnight-js-types';
import { NodeZkConfigProvider } from '@midnight-ntwrk/midnight-js-node-zk-config-provider';
import { zkPath } from '../src/contracts.js';

// Local in-process prover over ZK artifacts mirrored from the live deployment.
const registry = new ZKConfigRegistry([
  new NodeZkConfigProvider(zkPath('humans')),
  new NodeZkConfigProvider(zkPath('questapp')),
] as any);
const fs = await import('node:fs/promises');
const path = await import('node:path');
const getParams = async (k: number): Promise<Uint8Array> => {
  const p = path.resolve('/tmp/claude-0/zk-params', `bls_midnight_2p${k}`);
  return new Uint8Array(await fs.readFile(p));
};
const material = {
  lookupKey: async (loc: string) => {
    const cfg = await (registry as any).resolveKeyLocation(loc);
    return cfg ? zkConfigToProvingKeyMaterial(cfg) : undefined;
  },
  getParams,
};
const inproc: any = provingProvider(material as any);
export const pp = {
  check: (pre: Uint8Array, loc: string) => inproc.check(pre, loc),
  prove: (pre: Uint8Array, loc: string, b?: bigint) => inproc.prove(pre, loc, b),
};
