// Admin: append SYNTHETIC demo Ethereum addresses to the snapshot and publish the new root (root rotation).
// Old roots stay valid until removed. Usage: npm run add-address -- 0xAddr[,0xAddr]
import { connect, step } from './lab.js';
import { chain, loadDeployment, operatorSecrets, saveDeployment } from './chain.js';
import { zkPath } from '../src/contracts.js';
import { fromHex, rootHex } from '../src/identity.js';
import { loadSnapshot } from '../src/snapshot-file.js';

const add = (process.argv[2] ?? '').split(',').map((a) => a.trim()).filter((a) => /^0x[0-9a-fA-F]{40}$/.test(a));
if (!add.length) { console.error('usage: add-demo-address 0xAddr[,0xAddr]'); process.exit(1); }
const d = loadDeployment();
const prev = (d.quests.syntheticSnapshotAddresses as string[]) ?? [];
const extra = [...prev, ...add.filter((a) => !prev.map((p) => p.toLowerCase()).includes(a.toLowerCase()))];
const { snap } = loadSnapshot(extra);

const op = await connect({ zkConfigPath: zkPath('humans'), storeName: 'questlayer-operator' });
const c = chain(op.providers, () => d.humans);
const admin = { adminSecret: fromHex(operatorSecrets().admin) };
const r = await step(op.logger, `add root ${rootHex(snap.root)} with ${extra.length} synthetic addresses`, async () => {
  if (!(await c.humansLedger(d.humans)).snapshotRoots.member(snap.root)) await c.humans(d.humans, 'addRoot', admin, [snap.root]);
});
if (r.ok) {
  const { network: _n, at: _a, ...rest } = d;
  saveDeployment({ ...rest, snapshotRoot: rootHex(snap.root), quests: { ...d.quests, syntheticSnapshotAddresses: extra } });
}
await op.stop();
process.exit(r.ok ? 0 : 1);
