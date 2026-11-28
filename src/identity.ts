// Off-chain side of enrollment: the snapshot Merkle tree of Coinbase Verified Account addresses and the
// EIP-191 signature the user's Ethereum wallet produces. Hashes come from the contract's own pure
// circuits, so they match the circuit bit for bit.
import { readFileSync } from 'node:fs';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { hexToBytes, recoverPublicKey, hashMessage, bytesToHex, parseSignature } from 'viem';
import { hp } from './contracts.js';

export const DEPTH = 20;
export const hex = (b: Uint8Array) => '0x' + Buffer.from(b).toString('hex');
export const fromHex = (s: string) => Uint8Array.from(Buffer.from(s.replace(/^0x/, ''), 'hex'));
export const addrBytes = (a: string) => hexToBytes(a as `0x${string}`);

/** 32-byte id from a short label, zero padded. */
export const id32 = (s: string) => {
  const e = new TextEncoder().encode(s);
  if (e.length > 32) throw new Error('id longer than 32 bytes');
  const b = new Uint8Array(32);
  b.set(e);
  return b;
};

export class Snapshot {
  levels: Map<number, Uint8Array>[] = [];
  zeros: Uint8Array[] = [];
  index = new Map<string, number>();
  constructor(public addresses: string[]) {
    this.zeros[0] = new Uint8Array(32);
    for (let i = 1; i <= DEPTH; i++) this.zeros[i] = hp.nodeOf(this.zeros[i - 1], this.zeros[i - 1]);
    const l0 = new Map<number, Uint8Array>();
    addresses.forEach((a, i) => {
      l0.set(i, hp.leafOf(addrBytes(a)));
      this.index.set(a.toLowerCase(), i);
    });
    this.levels[0] = l0;
    for (let d = 0; d < DEPTH; d++) {
      const next = new Map<number, Uint8Array>();
      for (const i of new Set([...this.levels[d].keys()].map((k) => k >> 1))) {
        next.set(i, hp.nodeOf(this.levels[d].get(2 * i) ?? this.zeros[d], this.levels[d].get(2 * i + 1) ?? this.zeros[d]));
      }
      this.levels[d + 1] = next;
    }
  }
  get root() {
    return this.levels[DEPTH].get(0) ?? this.zeros[DEPTH];
  }
  has(addr: string) {
    return this.index.has(addr.toLowerCase());
  }
  path(addr: string) {
    let i = this.index.get(addr.toLowerCase());
    if (i === undefined) throw new Error('address not in snapshot');
    const siblings: Uint8Array[] = [];
    const isRight: boolean[] = [];
    for (let d = 0; d < DEPTH; d++) {
      siblings.push(this.levels[d].get(i ^ 1) ?? this.zeros[d]);
      isRight.push((i & 1) === 1);
      i >>= 1;
    }
    return { siblings, isRight };
  }
}

/** Real Coinbase Verified Account recipients (src/snapshot.json, from fetch-snapshot.ts) plus extra addresses. */
export function loadSnapshot(extra: string[] = []) {
  const s = JSON.parse(readFileSync(new URL('./snapshot.json', import.meta.url), 'utf8'));
  return { meta: s, snap: new Snapshot([...s.addresses, ...extra]) };
}

/** The 32 bytes the Ethereum wallet signs for enrollment into a given Humans contract. */
export const enrollMessage = (userSecret: Uint8Array, humansAddress: string) =>
  hp.enrollMessageOf(hp.commitmentOf(userSecret), fromHex(humansAddress));

/** Turns a 65-byte personal_sign signature over `message` into circuit arguments. */
export async function sigArgs(signature: `0x${string}`, message: Uint8Array) {
  const { r, s } = parseSignature(signature);
  const pub = hexToBytes(await recoverPublicKey({ hash: hashMessage({ raw: message }), signature }));
  const pk = { x: BigInt(bytesToHex(pub.slice(1, 33))), y: BigInt(bytesToHex(pub.slice(33, 65))), identity: false };
  return { sig: { r: BigInt(r), s: BigInt(s) }, pk };
}

/** Signs like MetaMask personal_sign. For tests and scripts; the browser uses the user's own wallet. */
export async function personalSign(privateKey: `0x${string}`, message: Uint8Array) {
  const account = privateKeyToAccount(privateKey);
  const signature = await account.signMessage({ message: { raw: message } });
  return { address: account.address, signature, ...(await sigArgs(signature, message)) };
}
export const newKey = () => generatePrivateKey();

/** Full argument list for Humans.enroll. */
export async function enrollArgs(key: `0x${string}`, userSecret: Uint8Array, humansAddress: string, snap: Snapshot, pathFor?: string) {
  const s = await personalSign(key, enrollMessage(userSecret, humansAddress));
  const p = snap.path(pathFor ?? s.address);
  return [s.sig, s.pk, p.siblings, p.isRight] as unknown[];
}
