// Demo guest passes (testnet only). Anyone without a Coinbase-verified address can still try Lobby:
// 1,000 throwaway Ethereum keys come from a PUBLIC seed, and their addresses sit in a separate guest-list
// root. Each key can be stamped once (the enroll marker stops a second stamp), so the pool is a cap,
// not a secret. Real Coinbase checking is unchanged for everyone else.
import { sha256 } from '@noble/hashes/sha2.js';
import { privateKeyToAccount } from 'viem/accounts';

export const DEMO_PASSES = 1000;
const enc = new TextEncoder();
const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export function demoKey(i: number): `0x${string}` {
  return `0x${toHex(sha256(enc.encode(`lobby:demo-pass:v1:${i}`)))}`;
}
export const demoAddress = (i: number) => privateKeyToAccount(demoKey(i)).address;
export const demoAddresses = () => Array.from({ length: DEMO_PASSES }, (_, i) => demoAddress(i));
