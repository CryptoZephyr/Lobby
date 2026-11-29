import type React from 'react';
import { useEffect, useMemo, useState, useCallback } from 'react';
import { listWallets, connectWallet, readLedgers, runCall, hp, ap, SPONSOR_URL, type Deployment, type MidnightWallet, type ProverMode } from './chain';
import { Snapshot, enrollMessage, sigArgs, id32, hex, fromHex, rootHex } from '../../src/identity.js';
import { Icon, Logo, StampMark } from './icons';
import { privateKeyToAccount } from 'viem/accounts';
import { DEMO_PASSES, demoKey, demoAddress } from '../../src/demo-pass.js';
import { addrBytes } from '../../src/identity.js';

type Ledgers = Awaited<ReturnType<typeof readLedgers>>;
type Line = { t: string; msg: string; kind?: 'ok' | 'err' };
type Voucher = { code: bigint; siblings: bigint[]; isRight: boolean[] };
type Theme = '' | 'light' | 'dark';
type View = 'home' | 'stamp' | 'room-builders' | 'room-front-row' | 'pocket' | 'how';

const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } },
};
const loadSecret = () => { const s = store.get('lobby:userSecret') ?? store.get('questlayer:userSecret'); return s ? fromHex(s) : undefined; };
const night = (v: bigint | string | number) => (Number(BigInt(v)) / 1e6).toLocaleString(undefined, { maximumFractionDigits: 2 });
const errText = (e: any) => [e?.message, e?.cause?.message].filter(Boolean).join(': ').slice(0, 280);
const short = (s: string) => (s.length > 16 ? `${s.slice(0, 8)}…${s.slice(-6)}` : s);
const VIEWS: View[] = ['home', 'stamp', 'room-builders', 'room-front-row', 'pocket', 'how'];
const viewFromHash = (): View => { const h = location.hash.slice(1) as View; return VIEWS.includes(h) ? h : 'home'; };

/** The rooms. A and B are the two quest apps on chain. */
const ROOMS = {
  A: { slug: 'builders' as const, name: 'Builders', quest: 'Star Lobby on GitHub', field: 'Your GitHub username', placeholder: 'octocat',
    how: ['Open github.com/CryptoZephyr/lobby and press Star.', 'Enter your GitHub username below and press Check.', 'Claim. Your proof shows you are stamped and hold this room’s code. Nothing else.'],
    link: 'https://github.com/CryptoZephyr/lobby' },
  B: { slug: 'front-row' as const, name: 'Front Row', quest: 'Catch the passphrase', field: 'Tonight’s passphrase', placeholder: 'the words from the demo',
    how: ['Watch Lobby’s demo video or catch a live demo. The passphrase is shown on screen.', 'Enter it below and press Check.', 'Claim. One reward per real person, however many times the phrase is shared.'],
    link: '' },
};

export default function App() {
  const [view, setView] = useState<View>(viewFromHash());
  const [d, setD] = useState<Deployment>();
  const [snap, setSnap] = useState<Snapshot>();
  const [led, setLed] = useState<Ledgers>();
  const [wallets, setWallets] = useState(listWallets());
  const [w, setW] = useState<MidnightWallet>();
  const [evm, setEvm] = useState<string>();
  const [demoIdx, setDemoIdx] = useState<number>();
  const [secret, setSecret] = useState<Uint8Array | undefined>(loadSecret());
  const [enrollMode, setEnrollMode] = useState<ProverMode>('wallet');
  const [mode, setMode] = useState<ProverMode>('device');
  const [fee, setFee] = useState<'sponsor' | 'self'>(SPONSOR_URL ? 'sponsor' : 'self');
  const [busy, setBusy] = useState<string>();
  const [checking, setChecking] = useState(false);
  const [sponsorState, setSponsorState] = useState<'off' | 'waking' | 'ready' | 'down'>(SPONSOR_URL ? 'waking' : 'off');
  const [log, setLog] = useState<Line[]>([]);
  const [theme, setTheme] = useState<Theme>(() => (store.get('lobby:theme') as Theme) ?? '');
  const [vouchers, setVouchers] = useState<Record<string, Voucher>>({});
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const say = useCallback((msg: string, kind?: Line['kind']) => setLog((l) => [{ t: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), msg, kind }, ...l].slice(0, 40)), []);
  const go = (v: View) => { location.hash = v === 'home' ? '' : v; setView(v); window.scrollTo({ top: 0 }); };

  useEffect(() => { const on = () => setView(viewFromHash()); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  useEffect(() => { if (theme) document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme; store.set('lobby:theme', theme); }, [theme]);

  useEffect(() => {
    (async () => {
      const dep: Deployment = await (await fetch('/deployment.json')).json();
      const s = await (await fetch('/snapshot.json')).json();
      const sn = new Snapshot([...s.addresses, ...(s.extra ?? [])]);
      setD(dep); setSnap(sn);
      if (rootHex(sn.root) !== dep.snapshotRoot) say('The guest list on this page is out of date. Refresh to get the latest.', 'err');
    })().catch((e) => say(`Couldn't load Lobby: ${errText(e)}`, 'err'));
    const t = setInterval(() => setWallets(listWallets()), 1000);
    setTimeout(() => clearInterval(t), 8000);
    return () => clearInterval(t);
  }, [say]);

  // The fee sponsor sleeps when idle: wake it on page load and poll until ready.
  useEffect(() => {
    if (!SPONSOR_URL) return;
    let stop = false;
    const poll = async (n: number) => {
      try { const j = await (await fetch(`${SPONSOR_URL}/health`)).json(); if (j.ok) { if (!stop) setSponsorState('ready'); return; } } catch { /* starting */ }
      if (stop) return;
      if (n > 60) { setSponsorState('down'); setFee('self'); return; }
      setTimeout(() => poll(n + 1), 5000);
    };
    poll(0);
    return () => { stop = true; };
  }, []);

  const refresh = useCallback(async () => { if (d) setLed(await readLedgers(d)); }, [d]);
  useEffect(() => {
    refresh().catch((e) => say(`Couldn't reach Midnight: ${errText(e)}`, 'err'));
    const t = setInterval(() => refresh().catch(() => {}), 10_000);
    return () => clearInterval(t);
  }, [refresh, say]);

  const commitment = useMemo(() => (secret ? hp.commitmentOf(secret) : undefined), [secret]);
  const memberPath = led && commitment ? led.humans.enrolled.findPathForLeaf(commitment) : undefined;
  const stamped = !!memberPath;
  const questDone = (app: string, q: string) => !!(secret && led && led.humans.questNullifiers.member(ap.questNullifierOf(secret, ap.questIdOf(fromHex(app), id32(q)))));

  async function connectMidnight(i: number) {
    try { const c = await connectWallet(wallets[i], 'preview'); setW(c); say(`${c.name} connected.`, 'ok'); }
    catch (e) { say(`${wallets[i]?.name ?? 'Wallet'} didn't connect: ${errText(e)}`, 'err'); }
  }
  // Demo guest pass: a throwaway testnet key that hasn't been stamped yet, signed with right here in the page.
  function useDemoPass() {
    if (!led) return say('Still reading Midnight. Try again in a moment.', 'err');
    for (let tries = 0; tries < 60; tries++) {
      const i = Math.floor(Math.random() * DEMO_PASSES);
      const a = demoAddress(i);
      if (!led.humans.enrollNullifiers.member(hp.enrollNullifierOf(addrBytes(a)))) { setDemoIdx(i); setEvm(a); say(`Demo pass #${i + 1} ready. It's a testnet stand-in for a Coinbase-verified wallet.`, 'ok'); return; }
    }
    say('All demo passes are taken. Use a Coinbase-verified wallet instead.', 'err');
  }
  async function connectEvm() {
    setDemoIdx(undefined);
    const eth = (window as any).ethereum;
    if (!eth) return say('No Ethereum wallet in this browser. Install MetaMask or Coinbase Wallet to get stamped.', 'err');
    try { const [a] = await eth.request({ method: 'eth_requestAccounts' }); setEvm(a); }
    catch (e) { say(`Ethereum wallet didn't connect: ${errText(e)}`, 'err'); }
  }
  useEffect(() => {
    if (!evm || !snap) return;
    if (snap.has(evm)) say(`${short(evm)} is on the guest list.`, 'ok');
    else say(`${short(evm)} isn't on the guest list. Lobby lets in Coinbase-verified accounts.`, 'err');
  }, [evm, snap, say]);
  const onList = !!(evm && snap?.has(evm));

  async function getStamped() {
    if (!w || !d || !snap || !evm) return;
    setBusy('stamp');
    try {
      const s = secret ?? crypto.getRandomValues(new Uint8Array(32));
      if (!secret) { store.set('lobby:userSecret', hex(s)); setSecret(s); }
      if (!snap.has(evm)) throw new Error("This Ethereum address isn't on the guest list");
      const msg = enrollMessage(s, d.humans);
      say(demoIdx !== undefined ? 'Signing with your demo pass.' : 'Sign once in your Ethereum wallet. It never sees your Lobby stamp.');
      const sig = demoIdx !== undefined
        ? await privateKeyToAccount(demoKey(demoIdx)).signMessage({ message: { raw: msg } })
        : await (window as any).ethereum.request({ method: 'personal_sign', params: ['0x' + hex(msg).slice(2), evm] });
      const { sig: rs, pk } = await sigArgs(sig, msg);
      const p = snap.path(evm);
      setChecking(true);
      const r = await runCall({ w, d, kind: 'humans', contract: d.humans, circuitId: 'enroll', ps: { userSecret: s }, args: [rs, pk, p.siblings, p.isRight], mode: enrollMode, fee, log: say });
      say(`Stamp sent (proof took ${(r.proveMs / 1000).toFixed(0)} s). It shows up with the next block.`, 'ok');
    } catch (e) { say(errText(e), 'err'); }
    finally { setBusy(undefined); setChecking(false); }
  }

  async function checkRoom(slug: 'builders' | 'front-row') {
    if (!SPONSOR_URL) return say('This site has no room server configured.', 'err');
    setBusy(`check-${slug}`);
    try {
      let nonce = store.get('lobby:visitor');
      if (!nonce) { nonce = hex(crypto.getRandomValues(new Uint8Array(16))).slice(2); store.set('lobby:visitor', nonce); }
      const body = slug === 'builders' ? { github: inputs[slug] ?? '' } : { phrase: inputs[slug] ?? '', nonce };
      const r = await fetch(`${SPONSOR_URL}/rooms/${slug}/check`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? `The room answered ${r.status}`);
      const v = j.voucher;
      setVouchers((x) => ({ ...x, [slug]: { code: BigInt(v.code), siblings: v.siblings.map((s: string) => BigInt(s)), isRight: v.isRight } }));
      say(`${slug === 'builders' ? 'Builders' : 'Front Row'} confirmed it. You can claim your reward now.`, 'ok');
    } catch (e) { say(errText(e), 'err'); }
    finally { setBusy(undefined); }
  }

  async function claim(app: string, room: string, q: string, slug: string) {
    const voucher = vouchers[slug];
    if (!w || !d || !secret || !memberPath || !voucher) return;
    setBusy(app); setChecking(true);
    try {
      const r = await runCall({ w, d, kind: 'app', contract: app, circuitId: 'completeQuest', ps: { userSecret: secret, path: memberPath, voucher }, args: [id32(q), w.payTo], mode, fee, log: say });
      say(`${room} checked your stamp (proof took ${(r.proveMs / 1000).toFixed(0)} s). Your reward lands with the next block.`, 'ok');
    } catch (e) { say(errText(e), 'err'); }
    finally { setBusy(undefined); setChecking(false); }
  }

  const rooms = d && led ? ([['A', d.appA, d.quests.A, led.appA], ['B', d.appB, d.quests.B, led.appB]] as const).map(([k, addr, q, l]) => {
    const live = l.quests.member(id32(q.id)) ? l.quests.lookup(id32(q.id)) : undefined;
    return { key: k, addr, q, live, ...ROOMS[k], done: questDone(addr, q.id), closed: !live || !live.active || live.remaining === 0n };
  }) : [];
  const earned = rooms.filter((r) => r.done).reduce((a, r) => a + Number(BigInt(r.q.reward)), 0);
  const doorState = checking ? 'checked' : stamped ? 'stamped' : 'none';
  const roomOf = (slug: string) => rooms.find((r) => r.slug === slug);

  /* ---------- pieces ---------- */
  const Door = (
    <div className={`door ${checking ? 'scan' : ''}`} data-s={doorState}>
      <span className="beam" aria-hidden="true" />
      <span className="label door-label">Your door stamp</span>
      <div className="hand"><StampMark /></div>
      <p className="door-state">
        <Icon name={doorState === 'none' ? 'unstamped' : doorState === 'checked' ? 'uv' : 'stamp'} />
        {doorState === 'none' ? 'No stamp yet' : doorState === 'checked' ? 'Being checked privately' : "You're stamped"}
      </p>
    </div>
  );

  const Board = (
    <div className="board">
      <div className="board-head" aria-hidden="true"><span>Room</span><span>Quest</span><span>Reward</span><span>Left</span><span /></div>
      {rooms.length === 0 ? <p className="board-empty">Reading the board from Midnight…</p> : rooms.map((r) => (
        <div className={`qrow ${r.done ? 'done' : ''}`} key={r.key}>
          <span className="q-room">{r.name}</span>
          <span className="q-quest">{r.quest}</span>
          <span className="q-reward">{night(r.q.reward)} tNIGHT</span>
          <span className="q-left"><span className="sr">Left: </span>{r.live ? String(r.live.remaining) : '–'}</span>
          <span className="q-act">
            {r.done ? <span className="tag-done"><Icon name="check" />Done</span>
              : <a className="go" href={`#room-${r.slug}`} onClick={(e) => { e.preventDefault(); go(`room-${r.slug}` as View); }} aria-disabled={r.closed}>{r.closed ? 'Closed' : 'Open'}</a>}
          </span>
        </div>
      ))}
    </div>
  );

  const Settings = (
    <div className="settings">
      <label htmlFor="enroll-mode">Getting stamped (once)
        <select id="enroll-mode" value={enrollMode} onChange={(e) => setEnrollMode(e.target.value as ProverMode)}>
          <option value="wallet">Wallet's prover · about 1 min</option>
          <option value="device">This device · about 10 min</option>
        </select>
        <span className="help">{enrollMode === 'wallet' ? 'Fast. The prover sees your secret this one time.' : 'Slow, but your secret never leaves this device.'}</span>
      </label>
      <label htmlFor="quest-mode">Quests
        <select id="quest-mode" value={mode} onChange={(e) => setMode(e.target.value as ProverMode)}>
          <option value="device">This device · about 50 s</option>
          <option value="wallet">Wallet's prover · a few seconds</option>
        </select>
        <span className="help">{mode === 'device' ? 'Your secret never leaves this device.' : 'Faster, but the prover sees your secret.'}</span>
      </label>
      <label htmlFor="fee-mode">Fees
        <select id="fee-mode" value={fee} onChange={(e) => setFee(e.target.value as any)}>
          {SPONSOR_URL && <option value="sponsor" disabled={sponsorState === 'down'}>On the house{sponsorState === 'waking' ? ' (opening up…)' : sponsorState === 'down' ? ' (unavailable)' : ''}</option>}
          <option value="self">I'll pay with my own DUST</option>
        </select>
      </label>
    </div>
  );

  const Desk = (
    <ol className="desk" aria-live="polite">
      {log.length === 0 ? <li className="empty">Your activity shows up here.</li>
        : log.map((l, i) => <li key={i} className={l.kind ?? ''}><time>{l.t}</time><span>{l.msg}</span></li>)}
    </ol>
  );

  /* ---------- views ---------- */
  let body: React.ReactElement;
  if (view === 'stamp') {
    body = (
      <section className="page" aria-labelledby="h-stamp">
        <a className="back" href="#" onClick={(e) => { e.preventDefault(); go('home'); }}>← Lobby</a>
        <h1 id="h-stamp" className="page-h">Get stamped</h1>
        <p className="lead">One signature from a Coinbase-verified Ethereum wallet. Lobby turns it into a stamp that proves you're a real person, and your Ethereum address never goes on chain.</p>
        <div className="split">
          {Door}
          <div className="panel">
            {stamped ? <><h2>You're stamped</h2><p className="muted">Every room can now check you privately. Pick a quest.</p>
              <button className="btn btn-carpet wide" type="button" onClick={() => go('home')}>See tonight's quests</button></> : <>
              <ol className="steps">
                <li className={w ? 'done' : ''}><span>Connect a Midnight wallet</span>
                  {w ? <Icon name="check" /> : wallets.length ? <button className="btn btn-line sm" type="button" onClick={() => connectMidnight(0)}>Connect {wallets[0].name}</button>
                    : <a className="btn btn-line sm" href="https://1am.xyz" target="_blank" rel="noreferrer">Get 1AM</a>}</li>
                <li className={onList ? 'done' : ''}><span>{demoIdx !== undefined ? `Demo guest pass #${demoIdx + 1} (testnet)` : 'Connect a Coinbase-verified Ethereum wallet'}</span>
                  {onList ? <Icon name="check" /> : <span className="row">
                    <button className="btn btn-line sm" type="button" onClick={connectEvm}>{evm ? 'Try another' : 'Connect Ethereum wallet'}</button>
                    <button className="btn btn-line sm" type="button" onClick={useDemoPass} disabled={!led}>{led ? 'No verified wallet? Use a demo pass' : 'Loading demo passes…'}</button>
                  </span>}</li>
                <li className={stamped ? 'done' : ''}><span>Sign once, then wait about a minute</span></li>
              </ol>
              <button className="btn btn-carpet wide" type="button" disabled={!w || !onList || !!busy} onClick={getStamped}>
                <Icon name="stamp" />{busy === 'stamp' ? 'Stamping…' : 'Get stamped'}
              </button>
              {secret && !busy ? <p className="help">Waiting for your stamp to show up on Midnight.</p> : null}
            </>}
          </div>
        </div>
        <div className="panel"><h2>Front desk</h2>{Desk}</div>
      </section>
    );
  } else if (view === 'room-builders' || view === 'room-front-row') {
    const slug = view === 'room-builders' ? 'builders' : 'front-row';
    const r = roomOf(slug); const meta = r ?? (slug === 'builders' ? ROOMS.A : ROOMS.B);
    const v = vouchers[slug];
    body = (
      <section className="page" aria-labelledby="h-room">
        <a className="back" href="#" onClick={(e) => { e.preventDefault(); go('home'); }}>← Lobby</a>
        <span className="label">Room</span>
        <h1 id="h-room" className="page-h">{meta.name}</h1>
        <div className="split">
          <div className="panel">
            <h2>{meta.quest}</h2>
            {r ? <p className="reward"><b>{night(r.q.reward)}</b> tNIGHT · {r.live ? `${r.live.remaining} left` : ''}</p> : null}
            <ol className="howto">{meta.how.map((h, i) => <li key={i}>{h}</li>)}</ol>
            {meta.link ? <a className="btn btn-line" href={meta.link} target="_blank" rel="noreferrer">Open the Lobby repo</a> : null}
          </div>
          <div className="panel">
            {r?.done ? <><h2>Done</h2><p className="muted">{meta.name} paid you {night(r.q.reward)} tNIGHT. It never saw your name.</p></>
              : !stamped ? <><h2>Get stamped first</h2><p className="muted">Rooms only let in stamped guests.</p><button className="btn btn-carpet wide" type="button" onClick={() => go('stamp')}>Get stamped</button></>
              : <>
                <label className="field" htmlFor={`in-${slug}`}>{meta.field}
                  <input id={`in-${slug}`} value={inputs[slug] ?? ''} placeholder={meta.placeholder} autoComplete="off" spellCheck={false}
                    onChange={(e) => setInputs((x) => ({ ...x, [slug]: e.target.value }))} />
                </label>
                <button className="btn btn-line wide" type="button" disabled={!!busy || !(inputs[slug] ?? '').trim() || r?.closed} onClick={() => checkRoom(slug)}>
                  {busy === `check-${slug}` ? 'Checking…' : v ? 'Checked' : 'Check'}
                </button>
                <button className="btn btn-carpet wide" type="button" disabled={!v || !w || !!busy || r?.closed} onClick={() => r && claim(r.addr, r.name, r.q.id, slug)}>
                  <Icon name="uv" />{busy === r?.addr ? 'Checking your stamp…' : 'Claim reward'}
                </button>
                {!w ? <p className="help">Connect a Midnight wallet to claim.</p> : null}
              </>}
            {Door}
          </div>
        </div>
        <div className="panel">
          <h2>What {meta.name} can see</h2>
          <p className="muted">Everything below is public on Midnight. The room sees counts, never people.</p>
          <dl className="roomstats">
            <div><dt>Claimed</dt><dd>{r?.live ? String(BigInt(r.q.max) - r.live.remaining) : '–'}</dd></div>
            <div><dt>Left</dt><dd>{r?.live ? String(r.live.remaining) : '–'}</dd></div>
            <div><dt>Paid out</dt><dd>{r?.live ? `${night((BigInt(r.q.max) - r.live.remaining) * BigInt(r.q.reward))}` : '–'}<small> tNIGHT</small></dd></div>
            <div><dt>Who claimed</dt><dd className="nobody">Nobody knows</dd></div>
          </dl>
        </div>
        <div className="panel"><h2>Front desk</h2>{Desk}</div>
      </section>
    );
  } else if (view === 'pocket') {
    body = (
      <section className="page" aria-labelledby="h-pocket">
        <a className="back" href="#" onClick={(e) => { e.preventDefault(); go('home'); }}>← Lobby</a>
        <h1 id="h-pocket" className="page-h">Your pocket</h1>
        <div className="split">
          <div className="panel">
            <div className="pocket">
              <div className="chips" aria-hidden="true">
                {rooms.filter((r) => r.done).map((r) => <span className="chip" key={r.key}>{night(r.q.reward)}<small>NIGHT</small></span>)}
                {earned === 0 ? <span className="chip empty" /> : null}
              </div>
              <p className="total"><b>{night(earned)}</b> tNIGHT earned with Lobby</p>
            </div>
            <ul className="paid">{rooms.map((r) => <li key={r.key}><span>{r.name}</span><span>{r.done ? `${night(r.q.reward)} tNIGHT` : 'Not yet'}</span></li>)}</ul>
            <p className="help">Rewards go to your Midnight wallet{w ? ` (${short(w.unshielded)})` : ''}. Use a fresh address if you want quest income kept apart from your main one.</p>
          </div>
          <div className="panel"><h2>How visits are checked</h2>{Settings}</div>
        </div>
        <div className="panel"><h2>Front desk</h2>{Desk}</div>
      </section>
    );
  } else if (view === 'how') {
    body = (
      <section className="page" aria-labelledby="h-how">
        <a className="back" href="#" onClick={(e) => { e.preventDefault(); go('home'); }}>← Lobby</a>
        <h1 id="h-how" className="page-h">How Lobby works</h1>
        <ol className="explain">
          <li><h2>Get stamped once</h2><p>Your Ethereum wallet signs one message. A zero-knowledge proof shows the address holds a Coinbase verification, without saying which address. Midnight stores a random-looking stamp, and one marker that stops the same address getting stamped twice.</p></li>
          <li><h2>Do the thing in a room</h2><p>Each room checks its own action (a GitHub star, a passphrase) and gives you a one-time code. On chain, the room published only a fingerprint of its codes.</p></li>
          <li><h2>Claim privately</h2><p>Your proof shows three things at once: you're stamped, your code is real and unused, and you haven't done this quest. The room pays from its own vault, and a sponsor can pay the fee.</p></li>
        </ol>
        <div className="panel">
          <h2>Who sees what</h2>
          <div className="scroll"><table className="t">
            <thead><tr><th>Who</th><th>Sees</th><th>Never sees</th></tr></thead>
            <tbody>
              <tr><td>Anyone on Midnight</td><td>A stamp was added. A quest was claimed in a room.</td><td>Your Ethereum address. That two claims were the same person.</td></tr>
              <tr><td>A room</td><td>The account it checked (your GitHub name). That its code was used.</td><td>Your other rooms. Your Ethereum address.</td></tr>
              <tr><td>Lobby</td><td>How many stamps and claims there are.</td><td>Who you are, or what you did where.</td></tr>
            </tbody>
          </table></div>
        </div>
        <div className="panel">
          <h2>Limits, plainly</h2>
          <ul className="plain">
            <li>Coinbase lets one person verify up to 3 addresses, so one person can hold up to 3 stamps.</li>
            <li>The guest list is a snapshot of Coinbase verifications that Lobby publishes and anyone can rebuild.</li>
            <li>A room that hands out a code can recognise when that code is claimed. Other rooms can't.</li>
            <li>Early on, few people are stamped, so timing can narrow down who did what.</li>
          </ul>
        </div>
      </section>
    );
  } else {
    body = (
      <>
        <section className="hero" aria-labelledby="h-hero">
          <div className="hero-copy">
            <span className="label">Midnight Preview · test funds only</span>
            <h1 id="h-hero">Get stamped once. <em>Every room</em> lets you in.</h1>
            <p className="lead">Lobby is the front desk for quests. Prove you're a real person one time, then earn in any app that uses Lobby. Rooms never learn your name, your wallet, or where else you've been.</p>
            <div className="row">
              {stamped ? <a className="btn btn-carpet" href="#room-builders" onClick={(e) => { e.preventDefault(); go('room-builders'); }}>Find a quest</a>
                : <a className="btn btn-carpet" href="#stamp" onClick={(e) => { e.preventDefault(); go('stamp'); }}><Icon name="stamp" />Get stamped</a>}
              <a className="btn btn-line" href="#how" onClick={(e) => { e.preventDefault(); go('how'); }}>How it works</a>
            </div>
            <dl className="stats">
              <div><dt>Stamped guests</dt><dd>{led ? String(led.humans.enrollments) : '–'}</dd></div>
              <div><dt>Quests done</dt><dd>{led ? String(led.humans.completions) : '–'}</dd></div>
              <div><dt>Rooms open</dt><dd>{led ? String(led.humans.apps.size()) : '–'}</dd></div>
            </dl>
          </div>
          {Door}
        </section>
        <section aria-labelledby="h-board">
          <div className="sec-head">
            <h2 id="h-board">Tonight's quests</h2>
            <p className="muted">Each room checks a real action, then pays from its own vault. Every visit uses a fresh code, so two rooms can't tell it was you both times.</p>
          </div>
          {Board}
        </section>
      </>
    );
  }

  const tabs: [View, string][] = [['home', 'Lobby'], ['pocket', 'Pocket'], ['how', 'How it works']];
  return (
    <>
      <div className="wrap">
        <header className="top">
          <a className="lockup" href="#" onClick={(e) => { e.preventDefault(); go('home'); }} aria-label="Lobby home"><Logo />Lobby</a>
          <nav className="nav" aria-label="Main">
            {tabs.map(([v, label]) => <a key={v} href={v === 'home' ? '#' : `#${v}`} aria-current={view === v ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(v); }}>{label}</a>)}
          </nav>
          <div className="top-right">
            {w ? <span className="pill on"><span className="dot" aria-hidden="true" />{w.name} · {short(w.unshielded)}</span>
              : wallets.length ? wallets.map((x, i) => <button key={x.key} className="btn btn-line sm" type="button" onClick={() => connectMidnight(i)}>Connect {x.name}</button>)
              : <a className="pill" href="https://1am.xyz" target="_blank" rel="noreferrer">Get a Midnight wallet</a>}
            <div className="seg" role="group" aria-label="Theme">
              {([['', 'Auto'], ['light', 'House lights'], ['dark', 'After hours']] as const).map(([t, label]) => (
                <button key={t || 'auto'} type="button" aria-pressed={theme === t} onClick={() => setTheme(t)}>{label}</button>
              ))}
            </div>
          </div>
        </header>
        <main id="top">{body}</main>
      </div>
      <nav className="tabbar" aria-label="Main">
        {tabs.map(([v, label]) => <a key={v} href={v === 'home' ? '#' : `#${v}`} aria-current={view === v ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(v); }}>{label}</a>)}
      </nav>
      <footer className="foot">
        <div className="wrap foot-in">
          <p className="foot-big">Real people only.<br />No names at the door.</p>
          <p>Lobby runs on Midnight. Proofs are made with zero-knowledge, and rooms only ever see a fresh code.</p>
          <p className="fine">Midnight Preview testnet, test funds only. <a href="https://github.com/CryptoZephyr/lobby" target="_blank" rel="noreferrer">Source code</a>{d ? <> · Lobby contract <span className="mono">{short(d.humans)}</span></> : null}</p>
        </div>
      </footer>
    </>
  );
}
