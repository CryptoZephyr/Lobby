import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'] });
const p = await b.newPage({ viewport: { width: 1280, height: 1000 } });
const errs = [];
p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0,200)); });
p.on('pageerror', e => errs.push('PAGEERROR '+e.message.slice(0,200)));
const base = 'https://lobbyhq.vercel.app/';
const routes = ['', '#stamp', '#pocket', '#how', '#room-builders', '#room-front-row'];
const log = [];
for (const r of routes) {
  await p.goto(base + r, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForTimeout(2500);
  const btns = await p.getByRole('button').allInnerTexts();
  const inputs = await p.locator('input,textarea,select').evaluateAll(es => es.map(e => e.tagName+'#'+e.id+'['+(e.getAttribute('placeholder')||'')+']'));
  const head = await p.locator('h1,h2').allInnerTexts();
  log.push({ route: r||'(lobby)', heads: head, buttons: btns, inputs });
  const name = r ? r.slice(1) : 'lobby';
  await p.screenshot({ path: `logs/screen-${name}.png`, fullPage: true });
}
console.log(JSON.stringify(log, null, 1));
console.log('ERRORS:', JSON.stringify(errs));
await b.close();
