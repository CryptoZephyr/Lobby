// One-time quest codes. A room derives a batch of codes from its secret seed, publishes only the batch's
// Merkle root on chain (QuestApp.createQuest / setCodeRoot), and hands a code plus its path to a person
// after checking they did the action. Hashes come from the contract's own pure circuits.
import { createHash } from 'node:crypto';
import { pureCircuits as qp } from '../contracts/managed/questapp/contract/index.js';

export const CODE_DEPTH = 16;
const FIELD_BYTES = 31; // < the field modulus, so every code is a valid field element

/** Code i of a room's batch: H(seed, quest, i) truncated to 31 bytes. */
export function codeAt(seed: string, quest: string, i: number): bigint {
  const h = createHash('sha256').update(`lobby:code:v1:${seed}:${quest}:${i}`).digest();
  return BigInt('0x' + h.subarray(0, FIELD_BYTES).toString('hex'));
}

/** Which code a given person (GitHub user, demo visitor nonce) gets: stable per person. */
export function indexFor(seed: string, quest: string, who: string, size: number): number {
  const h = createHash('sha256').update(`lobby:who:v1:${seed}:${quest}:${who.toLowerCase()}`).digest();
  return h.readUInt32BE(0) % size;
}

export class CodeBatch {
  levels: Map<number, bigint>[] = [];
  zeros: bigint[] = [];
  constructor(public seed: string, public quest: string, public size: number) {
    if (size > 2 ** CODE_DEPTH) throw new Error('batch too large');
    this.zeros[0] = 0n;
    for (let i = 1; i <= CODE_DEPTH; i++) this.zeros[i] = qp.codeNodeOf(this.zeros[i - 1], this.zeros[i - 1]);
    const l0 = new Map<number, bigint>();
    for (let i = 0; i < size; i++) l0.set(i, qp.codeLeafOf(codeAt(seed, quest, i)));
    this.levels[0] = l0;
    for (let d = 0; d < CODE_DEPTH; d++) {
      const next = new Map<number, bigint>();
      for (const i of new Set([...this.levels[d].keys()].map((k) => k >> 1))) {
        next.set(i, qp.codeNodeOf(this.levels[d].get(2 * i) ?? this.zeros[d], this.levels[d].get(2 * i + 1) ?? this.zeros[d]));
      }
      this.levels[d + 1] = next;
    }
  }
  get root(): bigint { return this.levels[CODE_DEPTH].get(0) ?? this.zeros[CODE_DEPTH]; }
  /** The code for index i and the path the circuit needs. */
  voucher(i: number) {
    const code = codeAt(this.seed, this.quest, i);
    const siblings: bigint[] = []; const isRight: boolean[] = [];
    let k = i;
    for (let d = 0; d < CODE_DEPTH; d++) { siblings.push(this.levels[d].get(k ^ 1) ?? this.zeros[d]); isRight.push((k & 1) === 1); k >>= 1; }
    return { code, siblings, isRight };
  }
  voucherFor(who: string) { return this.voucher(indexFor(this.seed, this.quest, who, this.size)); }
}

/** JSON-safe form for HTTP (bigints as decimal strings). */
export const voucherToJson = (v: { code: bigint; siblings: bigint[]; isRight: boolean[] }) =>
  ({ code: v.code.toString(), siblings: v.siblings.map(String), isRight: v.isRight });
export const voucherFromJson = (j: { code: string; siblings: string[]; isRight: boolean[] }) =>
  ({ code: BigInt(j.code), siblings: j.siblings.map((x) => BigInt(x)), isRight: j.isRight });
