import { useEffect, useMemo, useState, useCallback } from 'react';
import { listWallets, connectWallet, readLedgers, runCall, hp, ap, SPONSOR_URL, type Deployment, type MidnightWallet, type ProverMode } from './chain';
import { Snapshot, enrollMessage, sigArgs, id32, hex, fromHex, rootHex } from '../../src/identity.js';
import { Icon, Logo, StampMark } from './icons';

type Ledgers = Awaited<ReturnType<typeof readLedgers>>;
type Line = { t: string; msg: string; kind?: 'ok' | 'err' };
const SECRET_KEY = 'lobby:userSecret';
const OLD_SECRET_KEY = 'questlayer:userSecret';
const loadSecret = () => {
  try {
    const s = localStorage.getItem(SECRET_KEY) ?? localStorage.getItem(OLD_SECRET_KEY);
    return s ? fromHex(s) : undefined;
  } catch { return undefined; }
};
const saveSecret = (b: Uint8Array) => { try { localStorage.setItem(SECRET_KEY, hex(b)); } catch { /* private window */ } };
const night = (v: bigint | string | number) => (Number(BigInt(v)) / 1e6).toLocaleString(undefined, { maximumFractionDigits: 2 });
const errText = (e: any) => [e?.message, e?.cause?.message].filter(Boolean).join(': ').slice(0, 280);
const short = (s: string) => (s.length > 16 ? `${s.slice(0, 8)}…${s.slice(-6)}` : s);
type Theme = '' | 'light' | 'dark';

/** Rooms are the apps that run quests. Names and blurbs are Lobby's own copy for the two demo rooms. */
const ROOMS = {
  A: { name: 'Swapper', quest: 'Make one swap', blurb: 'A demo exchange. It confirms you made a swap, then pays you.' },
  B: { name: 'Guild Hall', quest: 'Join the guild', blurb: 'A demo community. It confirms you joined, then pays you.' },
} as const;

export default function App() {
  const [d, setD] = useState<Deployment>();
  const [snap, setSnap] = useState<Snapshot>();
  const [led, setLed] = useState<Ledgers>();
  const [wallets, setWallets] = useState(listWallets());
  const [w, setW] = useState<MidnightWallet>();
  const [evm, setEvm] = useState<string>();
  const [secret, setSecret] = useState<Uint8Array | undefined>(loadSecret());
  // Getting stamped is a big proof done once: default to the wallet's prover.
  // Quests repeat and are small: default to proving on this device so the secret never leaves it.
  const [enrollMode, setEnrollMode] = useState<ProverMode>('wallet');
  const [mode, setMode] = useState<ProverMode>('device');
  const [fee, setFee] = useState<'sponsor' | 'self'>(SPONSOR_URL ? 'sponsor' : 'self');
  const [busy, setBusy] = useState<string>();
  const [checking, setChecking] = useState(false);
  const [sponsorState, setSponsorState] = useState<'off' | 'waking' | 'ready' | 'down'>(SPONSOR_URL ? 'waking' : 'off');
  const [log, setLog] = useState<Line[]>([]);
  const [theme, setTheme] = useState<Theme>(() => { try { return (localStorage.getItem('lobby:theme') as Theme) ?? ''; } catch { return ''; } });
  const say = useCallback((msg: string, kind?: Line['kind']) => setLog((l) => [{ t: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), msg, kind }, ...l].slice(0, 40)), []);

  useEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('lobby:theme', theme); } catch { /* ignore */ }
  }, [theme]);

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

  // The fee sponsor runs on a free host that sleeps when idle: wake it on page load and poll until ready.
  useEffect(() => {
    if (!SPONSOR_URL) return;
    let stop = false;
    const poll = async (n: number) => {
      try {
        const j = await (await fetch(`${SPONSOR_URL}/health`)).json();
        if (j.ok) { if (!stop) setSponsorState('ready'); return; }
      } catch { /* host still starting */ }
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
  async function connectEvm() {
    const eth = (window as any).ethereum;
    if (!eth) return say('No Ethereum wallet in this browser. Install MetaMask or Coinbase Wallet to get stamped.', 'err');
    try { const [a] = await eth.request({ method: 'eth_requestAccounts' }); setEvm(a); }
    catch (e) { say(`Ethereum wallet didn't connect: ${errText(e)}`, 'err'); }
  }
  // Check the address once both it and the guest list have loaded (the list can arrive after the wallet).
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
      if (!secret) { saveSecret(s); setSecret(s); }
      if (!snap.has(evm)) throw new Error("This Ethereum address isn't on the guest list");
      const msg = enrollMessage(s, d.humans);
      say('Sign once in your Ethereum wallet. It never sees your Lobby stamp.');
      const sig = await (window as any).ethereum.request({ method: 'personal_sign', params: ['0x' + hex(msg).slice(2), evm] });
      const { sig: rs, pk } = await sigArgs(sig, msg);
      const p = snap.path(evm);
      setChecking(true);
      const r = await runCall({ w, d, kind: 'humans', contract: d.humans, circuitId: 'enroll', ps: { userSecret: s }, args: [rs, pk, p.siblings, p.isRight], mode: enrollMode, fee, log: say });
      say(`Stamp sent (proof took ${(r.proveMs / 1000).toFixed(0)} s). It shows up with the next block.`, 'ok');
    } catch (e) { say(errText(e), 'err'); }
    finally { setBusy(undefined); setChecking(false); }
  }

  async function doQuest(app: string, room: string, q: string) {
    if (!w || !d || !secret || !memberPath) return;
    setBusy(app);
    setChecking(true);
    try {
      const r = await runCall({ w, d, kind: 'app', contract: app, circuitId: 'completeQuest', ps: { userSecret: secret, path: memberPath }, args: [id32(q), w.payTo], mode, fee, log: say });
      say(`${room} checked your stamp (proof took ${(r.proveMs / 1000).toFixed(0)} s). Your reward lands with the next block.`, 'ok');
    } catch (e) { say(errText(e), 'err'); }
    finally { setBusy(undefined); setChecking(false); }
  }

  const rooms = d && led ? ([['A', d.appA, d.quests.A, led.appA], ['B', d.appB, d.quests.B, led.appB]] as const).map(([k, addr, q, l]) => {
    const live = l.quests.member(id32(q.id)) ? l.quests.lookup(id32(q.id)) : undefined;
    return { key: k, addr, q, live, ...ROOMS[k], done: questDone(addr, q.id) };
  }) : [];
  const earned = rooms.filter((r) => r.done).reduce((a, r) => a + Number(BigInt(r.q.reward)), 0);
  const doorState = checking ? 'checked' : stamped ? 'stamped' : 'none';

  return (
    <>
      <div className="wrap">
        <header className="top">
          <a className="lockup" href="#top" aria-label="Lobby home"><Logo />Lobby</a>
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

        <main id="top">
          <section className="hero" aria-labelledby="h-hero">
            <div className="hero-copy">
              <span className="label">Midnight Preview · test funds only</span>
              <h1 id="h-hero">Get stamped once. <em>Every room</em> lets you in.</h1>
              <p className="lead">Lobby is the front desk for quests. Prove you're a real person one time, then earn in any app that uses Lobby. Rooms never learn your name, your wallet, or where else you've been.</p>
              <dl className="stats">
                <div><dt>Stamped guests</dt><dd>{led ? String(led.humans.enrollments) : '–'}</dd></div>
                <div><dt>Quests done</dt><dd>{led ? String(led.humans.completions) : '–'}</dd></div>
                <div><dt>Rooms open</dt><dd>{led ? String(led.humans.apps.size()) : '–'}</dd></div>
              </dl>
            </div>

            <div className={`door ${checking ? 'scan' : ''}`} data-s={doorState} aria-labelledby="h-door">
              <span className="beam" aria-hidden="true" />
              <h2 id="h-door" className="label">Your door stamp</h2>
              <div className="hand"><StampMark /></div>
              <p className="door-state">
                <Icon name={doorState === 'none' ? 'unstamped' : doorState === 'checked' ? 'uv' : 'stamp'} />
                {doorState === 'none' ? 'No stamp yet' : doorState === 'checked' ? 'Being checked privately' : "You're stamped"}
              </p>
              {stamped ? (
                <p className="door-note">Rooms can check it whenever you do a quest. They learn you're a real person who hasn't done their quest. Nothing else.</p>
              ) : (
                <>
                  <ol className="steps">
                    <li className={w ? 'done' : ''}><span>Connect a Midnight wallet</span>{w ? <Icon name="check" /> : null}</li>
                    <li className={onList ? 'done' : ''}>
                      <span>Connect a Coinbase-verified Ethereum wallet</span>
                      {onList ? <Icon name="check" /> : <button className="btn btn-line sm" type="button" onClick={connectEvm}>{evm ? 'Try another' : 'Connect Ethereum wallet'}</button>}
                    </li>
                  </ol>
                  <button className="btn btn-carpet wide" type="button" disabled={!w || !onList || !!busy} onClick={getStamped}>
                    <Icon name="stamp" />{busy === 'stamp' ? 'Stamping…' : 'Get stamped'}
                  </button>
                  {secret && !busy ? <p className="door-note">Waiting for your stamp to show up on Midnight. This takes about a minute after you sign.</p> : null}
                </>
              )}
            </div>
          </section>

          <section aria-labelledby="h-board">
            <div className="sec-head">
              <h2 id="h-board">Tonight's quests</h2>
              <p className="muted">Each room pays from its own vault. Every visit uses a fresh code, so two rooms can't tell it was you both times.</p>
            </div>
            <div className="board">
              <div className="board-head" aria-hidden="true"><span>Room</span><span>Quest</span><span>Reward</span><span>Left</span><span /></div>
              {rooms.length === 0 ? <p className="board-empty">Reading the board from Midnight…</p> : rooms.map((r) => {
                const closed = !r.live || !r.live.active || r.live.remaining === 0n;
                return (
                  <div className={`qrow ${r.done ? 'done' : ''}`} key={r.key}>
                    <span className="q-room">{r.name}</span>
                    <span className="q-quest">{r.quest}</span>
                    <span className="q-reward">{night(r.q.reward)} tNIGHT</span>
                    <span className="q-left"><span className="sr">Left: </span>{r.live ? String(r.live.remaining) : '–'}</span>
                    <span className="q-act">
                      {r.done ? <span className="tag-done"><Icon name="check" />Done</span>
                        : <button className="go" type="button" disabled={!stamped || !w || !!busy || closed} onClick={() => doQuest(r.addr, r.name, r.q.id)}>
                          {busy === r.addr ? 'Checking…' : closed ? 'Closed' : stamped ? 'Do it' : 'Get stamped first'}
                        </button>}
                    </span>
                    <span className="q-blurb">{r.blurb}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="two" aria-label="Your pocket, the front desk and settings">
            <div className="panel" aria-labelledby="h-pocket">
              <h2 id="h-pocket">Your pocket</h2>
              <div className="pocket">
                <div className="chips" aria-hidden="true">
                  {rooms.filter((r) => r.done).map((r) => <span className="chip" key={r.key}>{night(r.q.reward)}<small>NIGHT</small></span>)}
                  {earned === 0 ? <span className="chip empty" /> : null}
                </div>
                <p className="total"><b>{night(earned)}</b> tNIGHT earned here</p>
              </div>
              <p className="muted small">Rewards go to your Midnight wallet. Use a fresh address if you want quest income kept apart from your main one.</p>

            </div>

            <div className="panel" aria-labelledby="h-desk">
              <h2 id="h-desk">Front desk</h2>
              <ol className="desk" aria-live="polite">
                {log.length === 0 ? <li className="empty">Your activity shows up here.</li>
                  : log.map((l, i) => <li key={i} className={l.kind ?? ''}><time>{l.t}</time><span>{l.msg}</span></li>)}
              </ol>
            </div>

            <div className="panel" aria-labelledby="h-how">
  <h2 id="h-how">How visits are checked</h2>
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
            </div>
          </section>
        </main>
      </div>

      <footer className="foot">
        <div className="wrap foot-in">
          <p className="foot-big">Real people only.<br />No names at the door.</p>
          <p>Lobby runs on Midnight. Proofs are made with zero-knowledge, and rooms only ever see a fresh code.</p>
          <p className="fine">
            Midnight Preview testnet, test funds only.{' '}
            <a href="https://github.com/CryptoZephyr/midnight-quest-layer" target="_blank" rel="noreferrer">Source code</a>
            {d ? <> · Lobby contract <span className="mono">{short(d.humans)}</span></> : null}
          </p>
        </div>
      </footer>
    </>
  );
}
