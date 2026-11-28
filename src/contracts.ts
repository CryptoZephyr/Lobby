// Compiled contract bindings, witnesses and private state shapes for Humans and QuestApp.
import { CompiledContract } from '@midnight-ntwrk/midnight-js-protocol/v9/compact-js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as humansModule from '../contracts/managed/humans/contract/index.js';
import * as appModule from '../contracts/managed/questapp/contract/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export { humansModule, appModule };
export const zkPath = (name: 'humans' | 'questapp') => path.resolve(here, '..', 'contracts', 'managed', name);

/** Humans private state. adminSecret only on the operator's machine, userSecret only on the user's. */
export type HumansPS = { adminSecret?: Uint8Array; userSecret?: Uint8Array };
/** QuestApp private state. path is the user's Merkle path into the Humans enrolled tree. */
export type AppPS = { ownerSecret?: Uint8Array; userSecret?: Uint8Array; path?: unknown };

const need = (v: Uint8Array | undefined, n: string) => {
  if (!v) throw new Error(`no ${n} in private state`);
  return v;
};
export const humansWitnesses = {
  adminSecret: ({ privateState }: any) => [privateState, need(privateState.adminSecret, 'adminSecret')],
  userSecret: ({ privateState }: any) => [privateState, need(privateState.userSecret, 'userSecret')],
};
export const appWitnesses = {
  ownerSecret: ({ privateState }: any) => [privateState, need(privateState.ownerSecret, 'ownerSecret')],
  userSecret: humansWitnesses.userSecret,
  memberPath: ({ privateState }: any) => {
    if (!privateState.path) throw new Error('no member path in private state');
    return [privateState, privateState.path];
  },
};

export const CompiledHumans = CompiledContract.make('Humans', humansModule.Contract).pipe(
  CompiledContract.withWitnesses(humansWitnesses as any),
  CompiledContract.withCompiledFileAssets(zkPath('humans')),
);
export const CompiledQuestApp = CompiledContract.make('QuestApp', appModule.Contract).pipe(
  CompiledContract.withWitnesses(appWitnesses as any),
  CompiledContract.withCompiledFileAssets(zkPath('questapp')),
);

export const hp = humansModule.pureCircuits;
export const ap = appModule.pureCircuits;
