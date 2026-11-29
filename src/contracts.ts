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
export type AppPS = { ownerSecret?: Uint8Array; userSecret?: Uint8Array; path?: unknown; voucher?: { code: bigint; siblings: bigint[]; isRight: boolean[] } };

import { humansWitnesses, appWitnesses } from './witnesses.js';
export { humansWitnesses, appWitnesses };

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
