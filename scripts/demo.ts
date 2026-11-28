// End-to-end user journey on Preview with a wallet that holds no NIGHT and no DUST:
//   1. enroll once (Ethereum signature + Coinbase snapshot proof), fee sponsored
//   2. complete a quest in app A and in app B, fees sponsored, rewards paid to the user's address
//   3. repeat quest refused; the ledger holds no Ethereum address
// Usage: npm run demo   (after npm run deploy). The demo Ethereum key is SYNTHETIC (see deploy.ts).
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import * as Rx from 'rxjs';
import { MidnightBech32m, UnshieldedAddress } from '@midnightntwrk/wallet-sdk';
import { unshieldedToken } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { connect, step } from './lab.js';
import { startWallet } from './wallet.js';
import { buildProviders } from './providers.js';
import { NETWORK_ID, formatNight } from './net.js';
import { chain, loadDeployment, rejects } from './chain.js';
import { buildUnfunded, sponsor } from './sponsor.js';
import { zkPath, hp } from '../src/contracts.js';
import { hex, fromHex, id32, enrollArgs, rootHex } from '../src/identity.js';
import { loadSnapshot } from '../src/snapshot-file.js';

const d = loadDeployment();
const evm = JSON.parse(readFileSync('.demo-evm.json', 'utf8')) as { key: `0x${string}`; address: string };
const { snap } = loadSnapshot(d.quests.syntheticSnapshotAddresses as string[]);
if (rootHex(snap.root) !== d.snapshotRoot) throw new Error('snapshot does not match the deployed root');
const NIGHT = unshieldedToken().raw;

// The user's secret lives only on the user's side (here a gitignored file; in the app, browser storage).
const SECRET = '.demo-user.json';
if (!existsSync(SECRET)) writeFileSync(SECRET, JSON.stringify({ userSecret: hex(randomBytes(32)) }), { mode: 0o600 });
const me = { userSecret: fromHex(JSON.parse(readFileSync(SECRET, 'utf8')).userSecret) };

const op = await connect({ zkConfigPath: zkPath('humans'), storeName: 'questlayer-operator' }); // sponsor
const { logger } = op;
const U = await startWallet('C'); // spike 14's wallet: no NIGHT, no DUST
const uState: any = await U.wallet.waitForSyncedState();
const uNight = () => Rx.firstValueFrom(U.wallet.state()).then((s: any) => (s.unshielded.balances[NIGHT] ?? 0n) as bigint);
logger.info(`user wallet ${U.address} NIGHT ${formatNight(await uNight())} DUST ${uState.dust.balance(new Date())}`);
const uProv = await buildProviders(logger, U.wallet, U.seeds, U.keystore, U.address, { zkConfigPath: zkPath('humans'), storeName: 'questlayer-user' });
const uc = chain(uProv, () => d.humans);
const oc = chain(op.providers, () => d.humans);
const payTo = { bytes: Uint8Array.from(MidnightBech32m.parse(U.address).decode(UnshieldedAddress, NETWORK_ID).data) };

const allowed = new Set([d.humans, d.appA, d.appB]);
const policy = () => { /* the sponsor service checks the target contract; here every call targets one of ours */ };
const run = async (label: string, kind: 'humans' | 'app', addr: string, circuitId: string, ps: unknown, args: unknown[]) => {
  if (!allowed.has(addr)) throw new Error('sponsor policy: unknown contract');
  const t0 = Date.now();
  const { txHex, timings } = await buildUnfunded(U, uc, kind, addr, circuitId, ps, args);
  const txId = await sponsor(op, txHex, policy);
  logger.info(`TIMING ${label}: build ${timings.buildMs}ms prove ${timings.proveMs}ms bind ${timings.bindMs}ms total-to-submit ${Date.now() - t0}ms tx ${txId}`);
  return txId;
};
const waitUntil = async (what: string, f: () => Promise<boolean>, ms = 240_000) => {
  const end = Date.now() + ms;
  while (!(await f())) { if (Date.now() > end) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 3000)); }
};

const before = await oc.humansLedger(d.humans);
const enrolledAlready = before.enrolled.findPathForLeaf(hp.commitmentOf(me.userSecret));
await step(logger, 'enroll (sponsored)', async () => {
  if (enrolledAlready) return logger.info('already enrolled, skipping');
  await run('enroll', 'humans', d.humans, 'enroll', me, await enrollArgs(evm.key, me.userSecret, d.humans, snap));
  await waitUntil('enrollment visible', async () => !!(await oc.humansLedger(d.humans)).enrolled.findPathForLeaf(hp.commitmentOf(me.userSecret)));
});
const pathNow = async () => (await oc.humansLedger(d.humans)).enrolled.findPathForLeaf(hp.commitmentOf(me.userSecret));

for (const [name, app, q] of [['A', d.appA, (d.quests as any).A], ['B', d.appB, (d.quests as any).B]] as const) {
  await step(logger, `quest in app ${name}: ${q.id} (sponsored, reward ${formatNight(BigInt(q.reward))} tNIGHT)`, async () => {
    const n0 = await uNight();
    const c0 = (await oc.appLedger(app)).completions;
    await run(`quest-${name}`, 'app', app, 'completeQuest', { ...me, path: await pathNow() }, [id32(q.id), payTo]);
    await waitUntil('completion visible', async () => (await oc.appLedger(app)).completions > c0);
    await waitUntil('reward received', async () => (await uNight()) >= n0 + BigInt(q.reward));
    logger.info(`user NIGHT ${formatNight(n0)} -> ${formatNight(await uNight())}`);
  });
}
await step(logger, 'repeat quest in app A refused', async () =>
  logger.info(`refused: ${await rejects(async () => run('repeat', 'app', d.appA, 'completeQuest', { ...me, path: await pathNow() }, [id32((d.quests as any).A.id), payTo]), /already completed/)}`));
await step(logger, 'ledger check: no Ethereum address on chain', async () => {
  const l = await oc.humansLedger(d.humans);
  const dump = JSON.stringify(l, (_k, v) => (v instanceof Uint8Array ? hex(v) : typeof v === 'bigint' ? v.toString() : v)).toLowerCase();
  logger.info(`FINAL enrollments=${l.enrollments} completions=${l.completions} questNullifiers=${l.questNullifiers.size()} addressOnChain=${dump.includes(evm.address.slice(2).toLowerCase())}`);
  if (dump.includes(evm.address.slice(2).toLowerCase())) throw new Error('address leaked');
});
await op.stop();
await U.stop();
process.exit(0);
