// A tiny multi-contract simulator over compact-runtime: deploy, call (with cross-contract calls),
// and read ledgers, all in memory. Unshielded balances are tracked from each call's effects.
import { readFileSync } from 'node:fs';
import { createConstructorContext, createCircuitContext, sampleContractAddress } from '@midnight-ntwrk/compact-runtime';

const coinPk = '00'.repeat(32);
type Entry = { mod: any; contract: any; state: any; zk: string };

export class World {
  contracts: Record<string, Entry> = {};
  /** contract address -> token color -> balance */
  balances: Record<string, Record<string, bigint>> = {};
  /** user address hex -> token color -> amount received */
  received: Record<string, Record<string, bigint>> = {};

  async deploy(mod: any, witnesses: any, zk: string, ps: any, ...args: unknown[]) {
    const addr = sampleContractAddress();
    const contract = new mod.Contract(witnesses);
    const init = await contract.initialState(createConstructorContext(ps, coinPk), ...args);
    const state = init.currentContractState;
    for (const op of state.operations()) {
      const o = state.operation(op);
      o.verifierKey = readFileSync(`${zk}/keys/${op}.verifier`);
      state.setOperation(op, o);
    }
    this.contracts[addr] = { mod, contract, state, zk };
    this.balances[addr] = {};
    return addr;
  }

  async call(addr: string, circuit: string, ps: any, ...args: unknown[]) {
    const e = this.contracts[addr];
    this.injectBalance(null, addr);
    const ctx: any = createCircuitContext({
      circuitId: circuit, contractAddress: addr, coinPublicKeyOrZswapState: coinPk,
      contractState: e.state, privateState: ps, parentBlockHash: '00'.repeat(32),
      crossContract: {
        stateProvider: { getContractState: async (_h: string, a: string) => this.contracts[a]?.state },
        moduleProvider: { resolve: (a: string) => (this.contracts[a] ? async () => this.contracts[a].mod : undefined) },
      },
    } as any);
    const res = await e.contract.impureCircuits[circuit](ctx, ...args);
    // Commit only after the whole call succeeded (a throw leaves every state untouched, like a failed tx).
    for (const [a, qc] of Object.entries<any>(res.context.queryContexts ?? { [addr]: res.context.currentQueryContext })) {
      if (this.contracts[a]) this.contracts[a].state.data = qc.state;
      this.applyEffects(a, qc.effects);
    }
    return res.result;
  }

  ledger(addr: string) {
    const e = this.contracts[addr];
    return e.mod.ledger(e.state.data);
  }

  private injectBalance(_ctx: any, _addr: string) {
    for (const [a, e] of Object.entries(this.contracts)) {
      const m = new Map<any, bigint>();
      for (const [c, v] of Object.entries(this.balances[a] ?? {})) m.set({ tag: 'unshielded', raw: c }, v);
      try { e.state.balance = m; } catch { /* older runtime */ }
    }
  }

  private applyEffects(addr: string, fx: any) {
    if (!fx) return;
    const b = (this.balances[addr] ??= {});
    const add = (m: Record<string, bigint>, k: string, v: bigint) => (m[k] = (m[k] ?? 0n) + v);
    for (const [k, v] of mapEntries(fx.unshieldedInputs)) add(b, colorOf(k), BigInt(v));
    for (const [k, v] of mapEntries(fx.unshieldedOutputs)) add(b, colorOf(k), -BigInt(v));
    for (const [k, v] of mapEntries(fx.claimedUnshieldedSpends)) {
      const [color, to] = Array.isArray(k) ? k : [k, 'unknown'];
      const who = typeof to === 'string' ? to : JSON.stringify(to);
      add((this.received[who] ??= {}), colorOf(color), BigInt(v));
    }
  }
}

function mapEntries(m: any): [any, any][] {
  if (!m) return [];
  if (m instanceof Map) return [...m.entries()];
  if (Array.isArray(m)) return m;
  return Object.entries(m);
}
function colorOf(k: any): string {
  if (typeof k === 'string') return k;
  if (k?.raw) return String(k.raw);
  if (k?.tag !== undefined && k?.raw !== undefined) return String(k.raw);
  return JSON.stringify(k);
}
