// Responsive check of the built site: phone, tablet and desktop widths, light and dark, a fresh visitor
// and a visitor with a wallet connected. Fails on page-level horizontal scroll, elements past the
// viewport edge, or tap targets under 44 px. Usage: node scripts/responsive-check.cjs [url] [outdir]
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const url = process.argv[2] || 'http://localhost:4173/';
const out = process.argv[3] || 'logs/responsive';
require('fs').mkdirSync(out, { recursive: true });
const sizes = [['phone-se', 360, 740], ['phone', 390, 844], ['tablet', 768, 1024], ['laptop', 1280, 800], ['desktop', 1440, 900]];
const wallet = `window.midnight={'t':{name:'1AM',icon:'',apiVersion:'4.0.0',connect:async()=>({getConfiguration:async()=>({}),
  getShieldedAddresses:async()=>({shieldedCoinPublicKey:'00'.repeat(32),shieldedEncryptionPublicKey:'00'.repeat(32)}),
  getUnshieldedAddress:async()=>({unshieldedAddress:'mn_addr_preview1fdt42zqglcxmt63t5de3jtv04944e8ex537utst5e3mfwqzynsnsurl09m'})})}};`;
(async () => {
  const b = await chromium.launch();
  const fails = [];
  for (const theme of ['light', 'dark']) for (const [name, w, h] of sizes) for (const state of ['fresh', 'wallet']) {
    const p = await b.newPage({ viewport: { width: w, height: h }, colorScheme: theme });
    if (state === 'wallet') await p.addInitScript(wallet);
    const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
    await p.goto(url, { waitUntil: 'networkidle' }).catch(() => {});
    await p.waitForTimeout(2500);
    if (state === 'wallet') { const c = p.getByRole('button', { name: /Connect 1AM/ }); if (await c.count()) { await c.first().click().catch(() => {}); await p.waitForTimeout(800); } }
    const r = await p.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const pageScroll = document.documentElement.scrollWidth > vw + 1;
      const past = [];
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('.sr') || el.closest('[aria-hidden="true"]')) continue;
        const rc = el.getBoundingClientRect(); if (!rc.width) continue;
        if (rc.right > vw + 1 || rc.left < -1) past.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} ${Math.round(rc.left)}..${Math.round(rc.right)}`);
      }
      const small = [...document.querySelectorAll('button, a, select')].filter((el) => { const rc = el.getBoundingClientRect(); return rc.width && (rc.height < 44 && !el.closest('.seg')) || (el.closest('.seg') && rc.height < 36); })
        .map((el) => `${el.tagName.toLowerCase()} "${(el.textContent || '').trim().slice(0, 24)}" ${Math.round(el.getBoundingClientRect().height)}px`);
      const clipped = [...document.querySelectorAll('h1,h2,p,span,dd,button')].filter((el) => !el.classList.contains('sr') && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow === 'hidden').map((el) => el.tagName);
      return { pageScroll, past: past.slice(0, 5), small: small.slice(0, 5), clipped };
    });
    const tag = `${theme}/${name}-${w}/${state}`;
    const bad = r.pageScroll || r.past.length || r.small.length || r.clipped.length || errs.length;
    console.log(`${bad ? 'FAIL' : 'ok  '} ${tag}${r.pageScroll ? ' PAGE-SCROLL' : ''}${r.past.length ? ' past-edge:' + r.past.join(' | ') : ''}${r.small.length ? ' small-targets:' + r.small.join(' | ') : ''}${r.clipped.length ? ' clipped:' + r.clipped : ''}${errs.length ? ' errors:' + errs.join(' | ') : ''}`);
    if (bad) fails.push(tag);
    if (state === 'wallet' || name === 'phone') await p.screenshot({ path: `${out}/${theme}-${name}-${state}.png`, fullPage: true });
    await p.close();
  }
  await b.close();
  console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASS');
  process.exit(fails.length ? 1 : 0);
})();
