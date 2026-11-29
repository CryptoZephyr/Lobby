import type * as __compactRuntime from '@midnight-ntwrk/compact-runtime';

export type Witnesses<PS> = {
  adminSecret(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
  userSecret(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
}

export type ImpureCircuits<PS> = {
  addRoot(context: __compactRuntime.CircuitContext<PS>, root_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  removeRoot(context: __compactRuntime.CircuitContext<PS>, root_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  addApp(context: __compactRuntime.CircuitContext<PS>, app_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
  removeApp(context: __compactRuntime.CircuitContext<PS>, app_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
  enroll(context: __compactRuntime.CircuitContext<PS>,
         sig_0: { r: bigint, s: bigint },
         pk_0: __compactRuntime.Secp256k1Point,
         siblings_0: bigint[],
         isRight_0: boolean[]): Promise<__compactRuntime.CircuitResults<PS, []>>;
  recordQuest(context: __compactRuntime.CircuitContext<PS>,
              root_0: { field: bigint },
              nullifier_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
}

export type ProvableCircuits<PS> = {
  addRoot(context: __compactRuntime.CircuitContext<PS>, root_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  removeRoot(context: __compactRuntime.CircuitContext<PS>, root_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  addApp(context: __compactRuntime.CircuitContext<PS>, app_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
  removeApp(context: __compactRuntime.CircuitContext<PS>, app_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
  enroll(context: __compactRuntime.CircuitContext<PS>,
         sig_0: { r: bigint, s: bigint },
         pk_0: __compactRuntime.Secp256k1Point,
         siblings_0: bigint[],
         isRight_0: boolean[]): Promise<__compactRuntime.CircuitResults<PS, []>>;
  recordQuest(context: __compactRuntime.CircuitContext<PS>,
              root_0: { field: bigint },
              nullifier_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
}

export type PureCircuits = {
  adminOf(sk_0: Uint8Array): Uint8Array;
  leafOf(addr_0: Uint8Array): bigint;
  nodeOf(l_0: bigint, r_0: bigint): bigint;
  enrollNullifierOf(addr_0: Uint8Array): Uint8Array;
  commitmentOf(sk_0: Uint8Array): Uint8Array;
  enrollMessageOf(commitment_0: Uint8Array, self_0: Uint8Array): Uint8Array;
  eip191Digest(m_0: Uint8Array): Uint8Array;
}

export type Circuits<PS> = {
  adminOf(context: __compactRuntime.CircuitContext<PS>, sk_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
  leafOf(context: __compactRuntime.CircuitContext<PS>, addr_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, bigint>>;
  nodeOf(context: __compactRuntime.CircuitContext<PS>, l_0: bigint, r_0: bigint): Promise<__compactRuntime.CircuitResults<PS, bigint>>;
  enrollNullifierOf(context: __compactRuntime.CircuitContext<PS>,
                    addr_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
  commitmentOf(context: __compactRuntime.CircuitContext<PS>, sk_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
  enrollMessageOf(context: __compactRuntime.CircuitContext<PS>,
                  commitment_0: Uint8Array,
                  self_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
  eip191Digest(context: __compactRuntime.CircuitContext<PS>, m_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
  addRoot(context: __compactRuntime.CircuitContext<PS>, root_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  removeRoot(context: __compactRuntime.CircuitContext<PS>, root_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  addApp(context: __compactRuntime.CircuitContext<PS>, app_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
  removeApp(context: __compactRuntime.CircuitContext<PS>, app_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
  enroll(context: __compactRuntime.CircuitContext<PS>,
         sig_0: { r: bigint, s: bigint },
         pk_0: __compactRuntime.Secp256k1Point,
         siblings_0: bigint[],
         isRight_0: boolean[]): Promise<__compactRuntime.CircuitResults<PS, []>>;
  recordQuest(context: __compactRuntime.CircuitContext<PS>,
              root_0: { field: bigint },
              nullifier_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
}

export type Ledger = {
  readonly admin: Uint8Array;
  snapshotRoots: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: bigint): boolean;
    [Symbol.iterator](): Iterator<bigint>
  };
  apps: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
  enrollNullifiers: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
  enrolled: {
    isFull(): boolean;
    checkRoot(rt_0: { field: bigint }): boolean;
    root(): __compactRuntime.MerkleTreeDigest;
    firstFree(): bigint;
    pathForLeaf(index_0: bigint, leaf_0: Uint8Array): __compactRuntime.MerkleTreePath<Uint8Array>;
    findPathForLeaf(leaf_0: Uint8Array): __compactRuntime.MerkleTreePath<Uint8Array> | undefined;
    history(): Iterator<__compactRuntime.MerkleTreeDigest>
  };
  questNullifiers: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
  readonly enrollments: bigint;
  readonly completions: bigint;
}

export declare class Contract<PS = any, W extends Witnesses<PS> = Witnesses<PS>> {
  witnesses: W;
  circuits: Circuits<PS>;
  impureCircuits: ImpureCircuits<PS>;
  provableCircuits: ProvableCircuits<PS>;
  constructor(witnesses: W);
  initialState(context: __compactRuntime.ConstructorContext<PS>): Promise<__compactRuntime.ConstructorResult<PS>>;
}

export declare function ledger(state: __compactRuntime.StateValue | __compactRuntime.ChargedState): Ledger;
export declare const pureCircuits: PureCircuits;
export declare const expectedVk: Record<string, string>;
export declare const circuitSignatures: __compactRuntime.CircuitSignatures;
export declare const declaredInterfaces: __compactRuntime.DeclaredInterfaces;
