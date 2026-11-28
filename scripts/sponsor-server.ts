// Fee sponsor service. Users send a finalized transaction with no DUST fee; the sponsor wallet adds the
// fee and submits. Policy: the transaction must call only our contracts (Humans or an allowlisted quest
// app), and each client IP is rate limited. Usage: npm run sponsor  (PORT, default 8787)
import express from 'express';
import { fromHex } from '@midnight-ntwrk/midnight-js-utils';
import { Transaction } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { readFileSync } from 'node:fs';
import pino from 'pino';
import { connect } from './lab.js';
import { sponsor } from './sponsor-fee.js';
import { NETWORK_ID, CONFIG } from './net.js';

const d = JSON.parse(readFileSync(new URL(`../deployments/${NETWORK_ID}.json`, import.meta.url), 'utf8'));
const allowed = new Set<string>([d.humans, d.appA, d.appB].map((a: string) => a.toLowerCase()));
const logger = pino({ level: 'info' });
const startedAt = new Date().toISOString();
// The wallet syncs in the background; the port is open at once (hosts expect a quick bind) and
// /sponsor answers 503 until the wallet is ready. No compiled contracts are needed: the sponsor never
// proves contract circuits.
process.on('unhandledRejection', (e: any) => logger.error(`unhandled: ${String(e?.message ?? e).slice(0, 300)}`));
process.on('uncaughtException', (e: any) => logger.error(`uncaught: ${String(e?.message ?? e).slice(0, 300)}`));
// Startup self-test: log whether this host can open the node and indexer WebSockets.
for (const url of [CONFIG.node, CONFIG.indexerWsUrl]) {
  const t = Date.now();
  const ws = new (globalThis as any).WebSocket(url, url.includes('graphql') ? ['graphql-transport-ws'] : undefined);
  ws.onopen = () => { logger.info(`selftest ws open ${url} in ${Date.now() - t}ms (node ${process.version})`); ws.close(); };
  ws.onerror = (e: any) => logger.error(`selftest ws error ${url}: ${e?.message ?? e?.error?.message ?? 'unknown'}`);
}
let op: Awaited<ReturnType<typeof connect>> | undefined;
let syncError = '';
connect({ zkConfigPath: process.env['ZK_CONFIG_PATH'] ?? '/tmp', storeName: 'questlayer-sponsor' })
  .then((o) => { op = o; logger.info(`wallet ready after ${((Date.now() - Date.parse(startedAt)) / 1000).toFixed(0)}s`); })
  .catch((e) => { syncError = String(e?.message ?? e); logger.error(`wallet failed: ${syncError}`); });

/** Contract addresses a transaction calls, read from its intents. Empty if the shape is unknown. */
function calledContracts(txHex: string): string[] {
  try {
    const tx: any = (Transaction as any).deserialize('signature', 'proof', 'binding', fromHex(txHex));
    const out: string[] = [];
    for (const intent of tx.intents?.values?.() ?? []) for (const a of intent.actions ?? []) if (a.address) out.push(String(a.address).toLowerCase());
    return out;
  } catch { return []; }
}

const hits = new Map<string, number[]>();
const LIMIT = Number(process.env['SPONSOR_LIMIT_PER_HOUR'] ?? 30);
let queue: Promise<unknown> = Promise.resolve(); // one sponsor wallet: balance and submit one at a time

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use((req, res, next) => {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', 'content-type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.get('/health', async (_q, r) => {
  if (!op) return r.json({ ok: false, warming: !syncError, error: syncError || undefined, startedAt });
  const st: any = await op.wallet.waitForSyncedState().catch(() => undefined);
  r.json({ ok: !!st, startedAt, contracts: [...allowed], dustAvailable: st ? String(st.dust.balance(new Date())) : null });
});
app.post('/sponsor', async (req, res) => {
  if (!op) return res.status(503).json({ error: syncError ? 'sponsor wallet failed to start' : 'sponsor is warming up, try again in a minute' });
  const wallet = op;
  const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '?').split(',')[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= LIMIT) return res.status(429).json({ error: 'rate limit' });
  const { txHex, contract } = req.body ?? {};
  if (typeof txHex !== 'string' || !/^[0-9a-f]+$/i.test(txHex)) return res.status(400).json({ error: 'bad tx' });
  const called = calledContracts(txHex);
  const targets = called.length ? called : [String(contract ?? '').toLowerCase()];
  if (!targets.every((a) => allowed.has(a))) return res.status(403).json({ error: 'tx calls a contract this sponsor does not cover' });
  recent.push(now);
  hits.set(ip, recent);
  const job = queue.then(() => sponsor(wallet, txHex));
  queue = job.catch(() => {});
  try {
    const txId = await job;
    logger.info(`sponsored ${txId} for ${ip} -> ${targets.join(',')} (checked from tx: ${called.length > 0})`);
    res.json({ txId });
  } catch (e: any) {
    logger.warn(`sponsor failed: ${e?.message}`);
    res.status(500).json({ error: String(e?.message ?? e).slice(0, 300) });
  }
});
const port = Number(process.env['PORT'] ?? 8787);
app.listen(port, () => logger.info(`sponsor listening on :${port} for ${[...allowed].join(', ')}`));
