// User-side proving on Preview: a second member enrolls and completes a quest with every proof made
// in-process by the WASM prover (no proof server sees the secret). Also exercises live root rotation:
// the admin adds a new snapshot root that includes a second SYNTHETIC address.
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { MidnightBech32m, UnshieldedAddress } from '@midnightntwrk/wallet-sdk';
import { connect, step } from './lab.js';
import { startWallet } from './wallet.js';
import { buildProviders } from './providers.js';
import { NETWORK_ID } from './net.js';
import { chain, loadDeployment, operatorSecrets, proveLog } from './chain.js';
import { buildUnfunded, sponsor } from './sponsor.js';
import { zkPath, hp } from '../src/contracts.js';
import { hex, fromHex, id32, enrollArgs } from '../src/identity.js';
import { loadSnapshot } from '../src/snapshot-file.js';

const d = loadDeployment();
const demo = JSON.parse(readFileSync('.demo-evm.json', 'utf8'));
const F = '.demo-evm-2.json';
if (!existsSync(F)) { const k = generatePrivateKey(); writeFileSync(F, JSON.stringify({ key: k, address: privateKeyToAccount(k).address }), { mode: 0o600 }); }
const evm2 = JSON.parse(readFileSync(F, 'utf8')) as { key: `0x${string}`; address: string };
const { snap } = loadSnapshot([demo.address, evm2.address]);
const admin = { adminSecret: fromHex(operatorSecrets().admin) };
const member = { userSecret: randomBytes(32) };

const op = await connect({ zkConfigPath: zkPath('humans'), storeName: 'questlayer-operator' });
const { logger } = op;
const oc = chain(op.providers, () => d.humans);
const U = await startWallet('C');
const uProv = await buildProviders(logger, U.wallet, U.seeds, U.keystore, U.address, { zkConfigPath: zkPath('humans'), storeName: 'questlayer-user2' });
const local = chain(uProv, () => d.humans, 'local');
const payTo = { bytes: Uint8Array.from(MidnightBech32m.parse(U.address).decode(UnshieldedAddress, NETWORK_ID).data) };
const waitUntil = async (what: string, f: () => Promise<boolean>, ms = 240_000) => {
  const end = Date.now() + ms;
  while (!(await f())) { if (Date.now() > end) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 3000)); }
};
const run = async (label: string, kind: 'humans' | 'app', addr: string, circuitId: string, ps: unknown, args: unknown[]) => {
  proveLog.length = 0;
  const { txHex, timings } = await buildUnfunded(U, local, kind, addr, circuitId, ps, args);
  logger.info(`LOCAL PROOF ${label}: build ${timings.buildMs}ms prove ${timings.proveMs}ms (${JSON.stringify(proveLog)}) bind ${timings.bindMs}ms`);
  return sponsor(op, txHex);
};

await step(logger, 'rotation: admin adds a new snapshot root', async () => {
  if ((await oc.humansLedger(d.humans)).snapshotRoots.member(snap.root)) return;
  await oc.humans(d.humans, 'addRoot', admin, [snap.root]);
});
await step(logger, 'enroll with a local WASM proof (sponsored)', async () => {
  await run('enroll', 'humans', d.humans, 'enroll', member, await enrollArgs(evm2.key, member.userSecret, d.humans, snap));
  await waitUntil('enrolled', async () => !!(await oc.humansLedger(d.humans)).enrolled.findPathForLeaf(hp.commitmentOf(member.userSecret)));
});
await step(logger, 'quest in app A with a local WASM proof (sponsored)', async () => {
  const c0 = (await oc.appLedger(d.appA)).completions;
  const path = (await oc.humansLedger(d.humans)).enrolled.findPathForLeaf(hp.commitmentOf(member.userSecret));
  await run('quest', 'app', d.appA, 'completeQuest', { ...member, path }, [id32((d.quests as any).A.id), payTo]);
  await waitUntil('completion', async () => (await oc.appLedger(d.appA)).completions > c0);
  const l = await oc.humansLedger(d.humans);
  logger.info(`FINAL roots=${l.snapshotRoots.size()} enrollments=${l.enrollments} completions=${l.completions}`);
});
await op.stop();
await U.stop();
process.exit(0);
