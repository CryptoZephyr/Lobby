// Simulator tests for the full mechanism: enrollment, cross-app quests, rewards, admin and owner rules.
import { describe, it, expect, beforeEach } from 'vitest';
import { randomBytes } from 'node:crypto';
import { privateKeyToAccount } from 'viem/accounts';
import { humansModule, appModule, humansWitnesses, appWitnesses, zkPath, hp, ap } from '../src/contracts.js';
import {Snapshot, newKey, hex, fromHex, addrBytes, enrollArgs, id32 } from '../src/identity.js';
import { loadSnapshot } from '../src/snapshot-file.js';
import { World } from './sim.js';
import { CodeBatch } from '../src/codes.js';

// SYNTHETIC keys appended to the real Coinbase snapshot: we control no attested address.
const alice = newKey(), bob = newKey(), carol = newKey(), outsider = newKey();
const A = privateKeyToAccount(alice).address, B = privateKeyToAccount(bob).address, C = privateKeyToAccount(carol).address;
const { meta, snap } = loadSnapshot([A, B]);
const snap2 = new Snapshot([...meta.addresses.slice(0, 50), C]);

const admin = { adminSecret: randomBytes(32) };
const ownerA = { ownerSecret: randomBytes(32) }, ownerB = { ownerSecret: randomBytes(32) };
const color = randomBytes(32);
const user = () => ({ userSecret: randomBytes(32) });
const payee = () => ({ bytes: randomBytes(32) });
const Q = id32('follow-and-swap'), Q2 = id32('second-quest');
const batchA = new CodeBatch('seed-a', 'follow-and-swap', 64), batchB = new CodeBatch('seed-b', 'follow-and-swap', 64);
let nextCode = 0;
const voucherFor = (app: string) => (app === AppB ? batchB : batchA).voucher(nextCode++ % 64);

let w: World, H: string, AppA: string, AppB: string;
const dump = (a: string) =>
  JSON.stringify(w.ledger(a), (_k, v) => (v instanceof Uint8Array ? hex(v) : typeof v === 'bigint' ? v.toString() : v)).toLowerCase();
const enroll = async (key: `0x${string}`, u: { userSecret: Uint8Array }, s = snap) => w.call(H, 'enroll', u, ...(await enrollArgs(key, u.userSecret, H, s)));
const pathOf = (u: { userSecret: Uint8Array }) => w.ledger(H).enrolled.findPathForLeaf(hp.commitmentOf(u.userSecret));
const complete = (app: string, u: { userSecret: Uint8Array }, q: Uint8Array, to = payee(), voucher = voucherFor(app)) =>
  w.call(app, 'completeQuest', { ...u, path: pathOf(u), voucher }, q, to);

beforeEach(async () => {
  w = new World();
  H = await w.deploy(humansModule, humansWitnesses, zkPath('humans'), admin);
  await w.call(H, 'addRoot', admin, snap.root);
  const h = { bytes: fromHex(H) };
  AppA = await w.deploy(appModule, appWitnesses, zkPath('questapp'), ownerA, h);
  AppB = await w.deploy(appModule, appWitnesses, zkPath('questapp'), ownerB, h);
  await w.call(H, 'addApp', admin, fromHex(AppA));
  await w.call(H, 'addApp', admin, fromHex(AppB));
  await w.call(AppA, 'createQuest', ownerA, Q, color, 10n, 3n, batchA.root);
  await w.call(AppB, 'createQuest', ownerB, Q, color, 25n, 2n, batchB.root);
});

describe('enrollment', () => {
  it('only an enroll nullifier and a commitment reach the ledger', async () => {
    const u = user();
    await enroll(alice, u);
    const l = w.ledger(H);
    expect(l.enrollments).toBe(1n);
    expect([...l.enrollNullifiers].map(hex)).toEqual([hex(hp.enrollNullifierOf(addrBytes(A)))]);
    expect(pathOf(u)).toBeTruthy();
    expect(dump(H)).not.toContain(A.slice(2).toLowerCase());
    expect(dump(H)).not.toContain(hex(u.userSecret).slice(2));
  });
  it('the same address cannot enroll twice, even with a new secret', async () => {
    await enroll(alice, user());
    await expect(enroll(alice, user())).rejects.toThrow(/already enrolled/);
  });
  it('a stolen signature cannot enroll a different secret', async () => {
    const victim = user(), thief = user();
    const args = await enrollArgs(alice, victim.userSecret, H, snap);
    await expect(w.call(H, 'enroll', thief, ...args)).rejects.toThrow(/Bad signature/);
  });
  it('a signature made for another Humans deployment is refused', async () => {
    const H2 = await w.deploy(humansModule, humansWitnesses, zkPath('humans'), admin);
    await w.call(H2, 'addRoot', admin, snap.root);
    const u = user();
    const args = await enrollArgs(alice, u.userSecret, H2, snap); // signed for H2
    await expect(w.call(H, 'enroll', u, ...args)).rejects.toThrow(/Bad signature/);
    await w.call(H2, 'enroll', u, ...args);
  });
  it('rejects an address outside every accepted snapshot', async () => {
    await expect(w.call(H, 'enroll', user(), ...(await enrollArgs(outsider, user().userSecret, H, snap, A)))).rejects.toThrow();
    const u = user();
    await expect(w.call(H, 'enroll', u, ...(await enrollArgs(outsider, u.userSecret, H, snap, A)))).rejects.toThrow(/not in an accepted snapshot/);
  });
  it('snapshot roots rotate: new root accepted, old root still valid, removed root refused', async () => {
    await expect(enroll(carol, user(), snap2)).rejects.toThrow(/not in an accepted snapshot/);
    await w.call(H, 'addRoot', admin, snap2.root);
    await enroll(carol, user(), snap2);
    await enroll(alice, user());
    await w.call(H, 'removeRoot', admin, snap.root);
    await expect(enroll(bob, user())).rejects.toThrow(/not in an accepted snapshot/);
    expect(w.ledger(H).enrollments).toBe(2n);
  });
  it('only the admin manages roots and apps', async () => {
    const bad = { adminSecret: randomBytes(32) };
    await expect(w.call(H, 'addRoot', bad, snap2.root)).rejects.toThrow(/Only admin/);
    await expect(w.call(H, 'addApp', bad, randomBytes(32))).rejects.toThrow(/Only admin/);
    await expect(w.call(H, 'removeApp', bad, fromHex(AppA))).rejects.toThrow(/Only admin/);
  });
});

describe('quests across apps', () => {
  it('one enrollment completes a quest in two apps, with unlinkable nullifiers', async () => {
    const u = user();
    await enroll(alice, u);
    await complete(AppA, u, Q);
    await complete(AppB, u, Q); // same local id in another app is a different quest
    const nuls = [...w.ledger(H).questNullifiers].map(hex);
    const nA = hex(ap.questNullifierOf(u.userSecret, ap.questIdOf(fromHex(AppA), Q)));
    const nB = hex(ap.questNullifierOf(u.userSecret, ap.questIdOf(fromHex(AppB), Q)));
    expect(nuls.sort()).toEqual([nA, nB].sort());
    expect(nA).not.toBe(nB);
    for (const n of [nA, nB]) {
      expect(n).not.toBe(hex(hp.commitmentOf(u.userSecret)));
      expect(n).not.toBe(hex(hp.enrollNullifierOf(addrBytes(A))));
    }
    expect(dump(H)).not.toContain(A.slice(2).toLowerCase());
    expect(w.ledger(H).completions).toBe(2n);
    expect(w.ledger(AppA).completions).toBe(1n);
    expect(w.ledger(AppB).completions).toBe(1n);
  });
  it('one reward per member per quest', async () => {
    const u = user();
    await enroll(alice, u);
    await complete(AppA, u, Q);
    await expect(complete(AppA, u, Q)).rejects.toThrow(/already completed/);
  });
  it('a second enrollment is a second member (the up-to-3-addresses-per-Coinbase-account limit)', async () => {
    const u1 = user(), u2 = user();
    await enroll(alice, u1);
    await enroll(bob, u2);
    await complete(AppA, u1, Q);
    await complete(AppA, u2, Q);
    expect(w.ledger(AppA).quests.lookup(Q).remaining).toBe(1n);
  });
  it('non-members and forged paths are refused', async () => {
    const u = user();
    await enroll(alice, u);
    const stranger = user();
    const forged = { ...(pathOf(u) as any), leaf: hp.commitmentOf(stranger.userSecret) };
    await expect(w.call(AppA, 'completeQuest', { ...stranger, path: forged, voucher: voucherFor(AppA) }, Q, payee())).rejects.toThrow(/Not an enrolled member/);
    await expect(w.call(AppA, 'completeQuest', { ...stranger, path: pathOf(u), voucher: voucherFor(AppA) }, Q, payee())).rejects.toThrow(/different leaf/);
  });
  it('an app that is not allowlisted cannot record quests', async () => {
    const Rogue = await w.deploy(appModule, appWitnesses, zkPath('questapp'), ownerA, { bytes: fromHex(H) });
    await w.call(Rogue, 'createQuest', ownerA, Q, color, 1n, 1n, batchA.root);
    const u = user();
    await enroll(alice, u);
    await expect(complete(Rogue, u, Q)).rejects.toThrow(/not allowlisted/);
    await w.call(H, 'removeApp', admin, fromHex(AppA));
    await expect(complete(AppA, u, Q)).rejects.toThrow(/not allowlisted/);
  });
  it('recordQuest cannot be called directly by a user', async () => {
    await expect(w.call(H, 'recordQuest', admin, { field: 0n }, randomBytes(32))).rejects.toThrow(/No caller|not a contract/);
  });
  it('a member enrolled after a proof was built still works (historic roots)', async () => {
    const u = user();
    await enroll(alice, u);
    const oldPath = pathOf(u);
    await enroll(bob, user()); // tree root changes
    await w.call(AppA, 'completeQuest', { ...u, path: oldPath, voucher: voucherFor(AppA) }, Q, payee());
  });
});

describe('one-time codes', () => {
  it('a made-up code is refused', async () => {
    const u = user(); await enroll(alice, u);
    const v = batchA.voucher(1);
    await expect(complete(AppA, u, Q, payee(), { ...v, code: v.code + 1n })).rejects.toThrow(/Not a valid code/);
  });
  it('a code works once, even for a different person', async () => {
    const u1 = user(), u2 = user(); await enroll(alice, u1); await enroll(bob, u2);
    const v = batchA.voucher(7);
    await complete(AppA, u1, Q, payee(), v);
    await expect(complete(AppA, u2, Q, payee(), v)).rejects.toThrow(/Code already used/);
  });
  it("another room's code is refused", async () => {
    const u = user(); await enroll(alice, u);
    await expect(complete(AppA, u, Q, payee(), batchB.voucher(3))).rejects.toThrow(/Not a valid code/);
  });
  it('the owner can publish a new batch; old codes stop working', async () => {
    const u = user(); await enroll(alice, u);
    const fresh = new CodeBatch('seed-a2', 'follow-and-swap', 8);
    await w.call(AppA, 'setCodeRoot', ownerA, Q, fresh.root);
    await expect(complete(AppA, u, Q, payee(), batchA.voucher(9))).rejects.toThrow(/Not a valid code/);
    await complete(AppA, u, Q, payee(), fresh.voucher(0));
    await expect(w.call(AppA, 'setCodeRoot', ownerB, Q, 0n)).rejects.toThrow(/Only owner/);
  });
});

describe('rewards', () => {
  it('createQuest pulls the full budget into the app', async () => {
    expect(w.balances[AppA][Object.keys(w.balances[AppA])[0]]).toBe(30n);
    expect(w.balances[AppB][Object.keys(w.balances[AppB])[0]]).toBe(50n);
  });
  it('pays the reward to the chosen address and stops at the cap', async () => {
    const users = [user(), user(), user()];
    await enroll(alice, users[0]);
    await enroll(bob, users[1]);
    const to = payee();
    await complete(AppB, users[0], Q, to);
    await complete(AppB, users[1], Q, to);
    const k = Object.keys(w.balances[AppB])[0];
    expect(w.balances[AppB][k]).toBe(0n);
    expect(Object.values(w.received).flatMap((m) => Object.values(m)).reduce((a, b) => a + b, 0n)).toBe(50n);
    await w.call(H, 'addRoot', admin, snap2.root);
    await enroll(carol, users[2], snap2);
    await expect(complete(AppB, users[2], Q)).rejects.toThrow(/fully claimed/);
  });
  it('closed and unknown quests pay nothing', async () => {
    const u = user();
    await enroll(alice, u);
    await expect(complete(AppA, u, Q2)).rejects.toThrow(/No such quest/);
    await w.call(AppA, 'closeQuest', ownerA, Q);
    await expect(complete(AppA, u, Q)).rejects.toThrow(/Quest closed/);
  });
  it('only the owner creates, closes and withdraws; withdraw is bounded by the balance', async () => {
    await expect(w.call(AppA, 'createQuest', ownerB, Q2, color, 1n, 1n, 0n)).rejects.toThrow(/Only owner/);
    await expect(w.call(AppA, 'closeQuest', ownerB, Q)).rejects.toThrow(/Only owner/);
    await expect(w.call(AppA, 'withdraw', ownerB, color, 1n, payee())).rejects.toThrow(/Only owner/);
    await expect(w.call(AppA, 'withdraw', ownerA, color, 31n, payee())).rejects.toThrow(/Insufficient balance/);
    await w.call(AppA, 'withdraw', ownerA, color, 30n, payee());
    await expect(w.call(AppA, 'createQuest', ownerA, Q, color, 1n, 1n, 0n)).rejects.toThrow(/Quest exists/);
    await expect(w.call(AppA, 'createQuest', ownerA, Q2, color, 0n, 1n, 0n)).rejects.toThrow(/Empty quest/);
  });
});
