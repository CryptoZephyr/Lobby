// Browser end-to-end test of the real frontend in Chromium. A test wallet is injected as window.midnight
// (DApp Connector v4 shape) and forwards to a Node wallet with no NIGHT and no DUST; window.ethereum is a
// SYNTHETIC key. The sponsor server must be running (npm run sponsor) and the site built with
// VITE_SPONSOR_URL=http://localhost:8787. Usage: npm run e2e:browser -- [--prover device|wallet] [--evm .demo-evm-3.json]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { toHex, fromHex } from '@midnight-ntwrk/midnight-js-utils';
import { httpClientProvingProvider } from '@midnight-ntwrk/midnight-js-http-client-proof-provider';
import { privateKeyToAccount } from 'viem/accounts';
import { startWallet } from './wallet.js';
import { ZKConfigRegistry } from '@midnight-ntwrk/midnight-js-types';
import { NodeZkConfigProvider } from '@midnight-ntwrk/midnight-js-node-zk-config-provider';
import { zkPath } from '../src/contracts.js';
import { CONFIG, NETWORK_ID } from './net.js';

// Playwright is preinstalled globally in this environment; resolve it at runtime.
const { chromium } = createRequire(import.meta.url)(process.env['PLAYWRIGHT_PATH'] ?? 'playwright');
const arg = (n: string, dflt: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : dflt; };
const prover = arg('--prover', 'wallet');
const questProver = arg('--quest-prover', 'device');
const siteUrl = arg('--url', 'http://localhost:4173/');
const evm = JSON.parse(readFileSync(arg('--evm', '.demo-evm-3.json'), 'utf8')) as { key: `0x${string}`; address: string };
const account = privateKeyToAccount(evm.key);
const shots = arg('--shots', 'logs');
// The member secret normally lives in the page's localStorage; the harness keeps it between runs.
const secretFile = `${arg('--evm', '.demo-evm-3.json')}.secret`;
const savedSecret = process.argv.includes('--demo-pass') ? null : existsSync(secretFile) ? JSON.parse(readFileSync(secretFile, 'utf8')).s : null;

const U = await startWallet('C');
const s: any = await U.wallet.waitForSyncedState();
console.log(`wallet ${U.address}`);

const server = siteUrl.includes('localhost') ? spawn('npx', ['vite', 'preview', '--config', 'frontend/vite.config.ts', '--port', '4173', '--strictPort'], { stdio: 'pipe', detached: true }) : undefined;
await new Promise((r) => setTimeout(r, 4000));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 1300 } });
page.on('crash', () => console.log('[page CRASHED]'));
page.on('console', (m: any) => { if (m.type() === 'error') console.log(`[page error] ${m.text().slice(0, 300)}`); });
const ttl = () => new Date(Date.now() + 30 * 60_000);
// Like a real wallet prover, but key material comes from the compiled contracts on disk.
const pp = httpClientProvingProvider(CONFIG.proofServer, new ZKConfigRegistry([new NodeZkConfigProvider<string>(zkPath('humans')), new NodeZkConfigProvider<string>(zkPath('questapp'))]) as any);

await page.exposeFunction('__mn', async (method: string, payload: any) => {
  switch (method) {
    case 'shielded': {
      const st: any = await U.wallet.waitForSyncedState();
      return { coin: st.shielded.coinPublicKey.toHexString(), enc: st.shielded.encryptionPublicKey.toHexString() };
    }
    case 'unshielded': return U.address;
    case 'balance': {
      const handle = U.wallet.adoptTransaction(fromHex(payload.tx), 'Unbound');
      const kinds = payload.payFees ? ['shielded', 'unshielded', 'dust'] : ['shielded', 'unshielded'];
      const recipe = await U.wallet.balanceUnboundTransaction(handle, { ttl: ttl(), tokenKindsToBalance: kinds } as any);
      const signed = await U.wallet.signRecipe(recipe, (p: any) => U.keystore.signDataAsync(p));
      return toHex((await U.wallet.finalizeRecipe(signed)).serialize());
    }
    case 'submit': return String(await U.wallet.submitTransaction(U.wallet.adoptTransaction(fromHex(payload.tx), 'Finalized')));
    case 'check': return (await (pp as any).check(Uint8Array.from(payload.pre), payload.loc)).map((x: any) => (x === undefined ? null : String(x)));
    case 'prove': return Array.from(await (pp as any).prove(Uint8Array.from(payload.pre), payload.loc, payload.b ? BigInt(payload.b) : undefined));
    case 'evmSign': return account.signMessage({ message: { raw: fromHex(payload.msg.replace(/^0x/, '')) } });
  }
  throw new Error(`unknown ${method}`);
});
if (savedSecret) await page.addInitScript(`localStorage.setItem('lobby:userSecret', ${JSON.stringify(savedSecret)})`);
// Passed as a string: tsx would inject __name helpers into a function, which do not exist in the page.
await page.addInitScript(`(() => {
  const addr = ${JSON.stringify(evm.address)};
  const call = (m, p) => window.__mn(m, p);
  const api = {
    getConfiguration: async () => ({ indexerUri: '', networkId: 'preview' }),
    getShieldedAddresses: async () => { const k = await call('shielded'); return { shieldedAddress: '', shieldedCoinPublicKey: k.coin, shieldedEncryptionPublicKey: k.enc }; },
    getUnshieldedAddress: async () => ({ unshieldedAddress: await call('unshielded') }),
    balanceUnsealedTransaction: async (tx, o) => ({ tx: await call('balance', { tx, payFees: (o && o.payFees !== undefined) ? o.payFees : true }) }),
    submitTransaction: async (tx) => { await call('submit', { tx }); },
    getProvingProvider: async () => ({
      check: async (pre, loc) => (await call('check', { pre: Array.from(pre), loc })).map((x) => (x === null ? undefined : BigInt(x))),
      prove: async (pre, loc, b) => Uint8Array.from(await call('prove', { pre: Array.from(pre), loc, b: b === undefined ? undefined : String(b) })),
    }),
  };
  window.midnight = { 'e2e-test-wallet': { name: 'Test wallet', icon: '', apiVersion: '4.0.0', rdns: 'test', connect: async () => api } };
  window.ethereum = { request: async ({ method, params }) => {
    if (method === 'eth_requestAccounts') return [addr];
    if (method === 'personal_sign') return call('evmSign', { msg: params[0] });
    throw new Error(method);
  } };
})();`);

// Sandbox only: this container's egress proxy sometimes drops CORS preflights to the indexer (the real
// indexer answers access-control-allow-origin: *), so indexer HTTP calls go through Node here.
await page.route('https://indexer.preview.midnight.network/**', async (route: any) => {
  const req = route.request();
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, GET, OPTIONS' } });
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(req.url(), { method: req.method(), headers: { 'content-type': 'application/json' }, body: req.postData() ?? undefined });
      return await route.fulfill({ status: r.status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: Buffer.from(await r.arrayBuffer()) });
    } catch { await new Promise((res) => setTimeout(res, 1500 * (i + 1))); }
  }
  return route.abort().catch(() => {});
});
const t0 = Date.now();
const logText = () => page.locator('.desk').innerText();
const waitLog = async (re: RegExp, ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const t = await logText(); if (re.test(t)) return t;
    const errs = await page.locator('.desk .err').allInnerTexts();
    if (errs.length) throw new Error(`page reported: ${errs[0]}`);
    await page.waitForTimeout(2000);
  }
  throw new Error(`timed out waiting for ${re}; log:\n${await logText()}`);
};
let ok = true;
try {
  await page.goto(siteUrl);
  await page.getByText('Stamped guests').waitFor();
  await page.getByRole('button', { name: /Connect Test wallet/ }).first().click();
  await page.goto(siteUrl.replace(/#.*$/, '') + '#stamp');
  await page.waitForTimeout(1500);
  const already = await page.getByRole('heading', { name: "You're stamped" }).isVisible();
  if (!already) {
    if (process.argv.includes('--demo-pass')) await page.getByRole('button', { name: /Use a demo pass/ }).click();
    else await page.getByRole('button', { name: /Connect Ethereum wallet/ }).click();
    await page.locator('#enroll-mode').selectOption(prover).catch(() => {});
    await page.getByRole('button', { name: 'Get stamped' }).click();
    await waitLog(/Stamp sent/i, 40 * 60_000);
  }
  await page.getByRole('heading', { name: "You're stamped" }).waitFor({ timeout: 300_000 });
  writeFileSync(secretFile, JSON.stringify({ s: await page.evaluate(() => localStorage.getItem('lobby:userSecret')) }), { mode: 0o600 });
  await page.screenshot({ path: `${shots}/e2e-2-stamped.png`, fullPage: true });
  console.log(`stamped after ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  await page.goto(siteUrl.replace(/#.*$/, '') + '#pocket');
  await page.locator('#quest-mode').selectOption(questProver);
  await page.goto(siteUrl.replace(/#.*$/, '') + '#room-front-row');
  await page.locator('#in-front-row').fill(arg('--phrase', 'doors open at midnight'));
  await page.getByRole('button', { name: 'Check' }).click();
  await waitLog(/confirmed it/i, 120_000);
  await page.getByRole('button', { name: /Claim reward/ }).click();
  await waitLog(/checked your stamp/i, 20 * 60_000);
  await page.getByRole('heading', { name: 'Done' }).waitFor({ timeout: 300_000 });
  await page.screenshot({ path: `${shots}/e2e-3-quest.png`, fullPage: true });
  console.log(`quest done after ${((Date.now() - t0) / 1000).toFixed(0)}s`);
} catch (e: any) {
  ok = false;
  console.log(`FAILED: ${e.message}`);
  await page.screenshot({ path: `${shots}/e2e-fail.png`, fullPage: true });
}
console.log(`PAGE LOG:\n${await logText()}`);
console.log(ok ? 'BROWSER E2E PASS' : 'BROWSER E2E FAIL');
await browser.close();
if (server) { try { process.kill(-server.pid!); } catch { server.kill(); } }
await U.stop();
process.exit(ok ? 0 : 1);
