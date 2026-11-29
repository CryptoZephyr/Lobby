// Deploys Humans and two quest apps on Preview, adds the snapshot root, allowlists both apps and funds one
// quest in each with tNIGHT. Usage: npm run deploy [-- --extra 0xAddr,0xAddr]  (extra addresses are
// appended to the snapshot, for demo wallets that are not Coinbase verified; they are marked SYNTHETIC).
import { randomBytes } from 'node:crypto';
import { unshieldedToken } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { connect, step } from './lab.js';
import { chain, saveDeployment, saveOperatorSecrets } from './chain.js';
import { CodeBatch } from '../src/codes.js';
import { zkPath } from '../src/contracts.js';
import { hex, fromHex, id32, rootHex } from '../src/identity.js';
import { loadSnapshot } from '../src/snapshot-file.js';

const extraArg = process.argv.indexOf('--extra');
const extra = extraArg > 0 ? process.argv[extraArg + 1].split(',').filter(Boolean) : [];
const { meta, snap } = loadSnapshot(extra);
const NIGHT = unshieldedToken().raw; // 64 hex chars
// Two real rooms. Builders: star the Lobby repo on GitHub. Front row: the passphrase shown in the demo.
const QUESTS = {
  A: { id: 'star-lobby', reward: 1_000_000n, max: 50n },  // 1 tNIGHT each, 50 claims
  B: { id: 'front-row', reward: 500_000n, max: 50n },     // 0.5 tNIGHT each, 50 claims
};
const ROOM_SIZE = 4096;

const lab = await connect({ zkConfigPath: zkPath('humans'), storeName: 'questlayer-operator' });
const { logger } = lab;
let humans = '';
const c = chain(lab.providers, () => humans);
const admin = { adminSecret: randomBytes(32) }, ownerA = { ownerSecret: randomBytes(32) }, ownerB = { ownerSecret: randomBytes(32) };
const seeds = { builders: hex(randomBytes(32)), frontRow: hex(randomBytes(32)) };
saveOperatorSecrets({ admin: hex(admin.adminSecret), ownerA: hex(ownerA.ownerSecret), ownerB: hex(ownerB.ownerSecret), roomSeedBuilders: seeds.builders, roomSeedFrontRow: seeds.frontRow } as any);
const rootA = new CodeBatch(seeds.builders, QUESTS.A.id, ROOM_SIZE).root, rootB = new CodeBatch(seeds.frontRow, QUESTS.B.id, ROOM_SIZE).root;
logger.info(`snapshot: ${meta.addresses.length} real Coinbase Verified Account holders + ${extra.length} SYNTHETIC, root ${rootHex(snap.root)}`);

const ok = (r: { ok: boolean }) => { if (!r.ok) { logger.error('stopping'); process.exit(1); } };
let appA = '', appB = '';
ok(await step(logger, 'deploy Humans', async () => { humans = await c.deployHumans(admin); logger.info(`humans ${humans}`); }));
ok(await step(logger, 'deploy quest app A', async () => { appA = await c.deployApp(ownerA, humans); logger.info(`appA ${appA}`); }));
ok(await step(logger, 'deploy quest app B', async () => { appB = await c.deployApp(ownerB, humans); logger.info(`appB ${appB}`); }));
const save = () => saveDeployment({ humans, appA, appB, snapshotRoot: rootHex(snap.root), rewardColor: NIGHT,
  quests: { A: { ...QUESTS.A, reward: String(QUESTS.A.reward), max: String(QUESTS.A.max) }, B: { ...QUESTS.B, reward: String(QUESTS.B.reward), max: String(QUESTS.B.max) }, syntheticSnapshotAddresses: extra } });
save();
ok(await step(logger, 'add snapshot root', () => c.humans(humans, 'addRoot', admin, [snap.root])));
ok(await step(logger, 'allowlist app A', () => c.humans(humans, 'addApp', admin, [fromHex(appA)])));
ok(await step(logger, 'allowlist app B', () => c.humans(humans, 'addApp', admin, [fromHex(appB)])));
ok(await step(logger, `app A funds quest ${QUESTS.A.id}`, () => c.app(appA, 'createQuest', ownerA, [id32(QUESTS.A.id), fromHex(NIGHT), QUESTS.A.reward, QUESTS.A.max, rootA])));
ok(await step(logger, `app B funds quest ${QUESTS.B.id}`, () => c.app(appB, 'createQuest', ownerB, [id32(QUESTS.B.id), fromHex(NIGHT), QUESTS.B.reward, QUESTS.B.max, rootB])));
save();
logger.info(`DONE humans=${humans} appA=${appA} appB=${appB}`);
await lab.stop();
process.exit(0);
