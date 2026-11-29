import type * as __compactRuntime from '@midnight-ntwrk/compact-runtime';

export type Witnesses<PS> = {
  ownerSecret(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
  userSecret(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
  memberPath(context: __compactRuntime.WitnessContext<Ledger, PS>,
             leaf_0: Uint8Array): [PS, { leaf: Uint8Array,
                                         path: { sibling: { field: bigint },
                                                 goes_left: boolean
                                               }[]
                                       }];
  questCode(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, bigint];
  codeSiblings(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, bigint[]];
  codeIsRight(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, boolean[]];
}

export type ImpureCircuits<PS> = {
  createQuest(context: __compactRuntime.CircuitContext<PS>,
              localId_0: Uint8Array,
              color_0: Uint8Array,
              reward_0: bigint,
              maxClaims_0: bigint,
              codeRoot_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  closeQuest(context: __compactRuntime.CircuitContext<PS>, localId_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
  setCodeRoot(context: __compactRuntime.CircuitContext<PS>,
              localId_0: Uint8Array,
              codeRoot_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  withdraw(context: __compactRuntime.CircuitContext<PS>,
           color_0: Uint8Array,
           amount_0: bigint,
           to_0: { bytes: Uint8Array }): Promise<__compactRuntime.CircuitResults<PS, []>>;
  completeQuest(context: __compactRuntime.CircuitContext<PS>,
                localId_0: Uint8Array,
                recipient_0: { bytes: Uint8Array }): Promise<__compactRuntime.CircuitResults<PS, []>>;
}

export type ProvableCircuits<PS> = {
  createQuest(context: __compactRuntime.CircuitContext<PS>,
              localId_0: Uint8Array,
              color_0: Uint8Array,
              reward_0: bigint,
              maxClaims_0: bigint,
              codeRoot_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  closeQuest(context: __compactRuntime.CircuitContext<PS>, localId_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
  setCodeRoot(context: __compactRuntime.CircuitContext<PS>,
              localId_0: Uint8Array,
              codeRoot_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  withdraw(context: __compactRuntime.CircuitContext<PS>,
           color_0: Uint8Array,
           amount_0: bigint,
           to_0: { bytes: Uint8Array }): Promise<__compactRuntime.CircuitResults<PS, []>>;
  completeQuest(context: __compactRuntime.CircuitContext<PS>,
                localId_0: Uint8Array,
                recipient_0: { bytes: Uint8Array }): Promise<__compactRuntime.CircuitResults<PS, []>>;
}

export type PureCircuits = {
  ownerOf(sk_0: Uint8Array): Uint8Array;
  commitmentOf(sk_0: Uint8Array): Uint8Array;
  questIdOf(app_0: Uint8Array, localId_0: Uint8Array): Uint8Array;
  questNullifierOf(sk_0: Uint8Array, questId_0: Uint8Array): Uint8Array;
  codeLeafOf(code_0: bigint): bigint;
  codeNodeOf(l_0: bigint, r_0: bigint): bigint;
  codeUsedOf(code_0: bigint): bigint;
}

export type Circuits<PS> = {
  ownerOf(context: __compactRuntime.CircuitContext<PS>, sk_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
  commitmentOf(context: __compactRuntime.CircuitContext<PS>, sk_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
  questIdOf(context: __compactRuntime.CircuitContext<PS>,
            app_0: Uint8Array,
            localId_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
  questNullifierOf(context: __compactRuntime.CircuitContext<PS>,
                   sk_0: Uint8Array,
                   questId_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
  codeLeafOf(context: __compactRuntime.CircuitContext<PS>, code_0: bigint): Promise<__compactRuntime.CircuitResults<PS, bigint>>;
  codeNodeOf(context: __compactRuntime.CircuitContext<PS>,
             l_0: bigint,
             r_0: bigint): Promise<__compactRuntime.CircuitResults<PS, bigint>>;
  codeUsedOf(context: __compactRuntime.CircuitContext<PS>, code_0: bigint): Promise<__compactRuntime.CircuitResults<PS, bigint>>;
  createQuest(context: __compactRuntime.CircuitContext<PS>,
              localId_0: Uint8Array,
              color_0: Uint8Array,
              reward_0: bigint,
              maxClaims_0: bigint,
              codeRoot_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  closeQuest(context: __compactRuntime.CircuitContext<PS>, localId_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, []>>;
  setCodeRoot(context: __compactRuntime.CircuitContext<PS>,
              localId_0: Uint8Array,
              codeRoot_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  withdraw(context: __compactRuntime.CircuitContext<PS>,
           color_0: Uint8Array,
           amount_0: bigint,
           to_0: { bytes: Uint8Array }): Promise<__compactRuntime.CircuitResults<PS, []>>;
  completeQuest(context: __compactRuntime.CircuitContext<PS>,
                localId_0: Uint8Array,
                recipient_0: { bytes: Uint8Array }): Promise<__compactRuntime.CircuitResults<PS, []>>;
}

export type Ledger = {
  readonly owner: Uint8Array;
  readonly humans: { bytes: Uint8Array };
  quests: {
    isEmpty(): boolean;
    size(): bigint;
    member(key_0: Uint8Array): boolean;
    lookup(key_0: Uint8Array): { color: Uint8Array,
                                 reward: bigint,
                                 remaining: bigint,
                                 active: boolean,
                                 codeRoot: bigint
                               };
    [Symbol.iterator](): Iterator<[Uint8Array, { color: Uint8Array,
  reward: bigint,
  remaining: bigint,
  active: boolean,
  codeRoot: bigint
}]>
  };
  readonly completions: bigint;
  usedCodes: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: bigint): boolean;
    [Symbol.iterator](): Iterator<bigint>
  };
}

export declare class Contract<PS = any, W extends Witnesses<PS> = Witnesses<PS>> {
  witnesses: W;
  circuits: Circuits<PS>;
  impureCircuits: ImpureCircuits<PS>;
  provableCircuits: ProvableCircuits<PS>;
  constructor(witnesses: W);
  initialState(context: __compactRuntime.ConstructorContext<PS>,
               h_0: { bytes: Uint8Array }): Promise<__compactRuntime.ConstructorResult<PS>>;
}

export declare function ledger(state: __compactRuntime.StateValue | __compactRuntime.ChargedState): Ledger;
export declare const pureCircuits: PureCircuits;
export declare const expectedVk: Record<string, string>;
export declare const circuitSignatures: __compactRuntime.CircuitSignatures;
export declare const declaredInterfaces: __compactRuntime.DeclaredInterfaces;
