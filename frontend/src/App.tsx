import { useEffect, useMemo, useState, useCallback } from 'react';
import { listWallets, connectWallet, readLedgers, runCall, hp, ap, SPONSOR_URL, type Deployment, type MidnightWallet, type ProverMode } from './chain';
import { Snapshot, enrollMessage, sigArgs, id32, hex, fromHex, rootHex } from '../../src/identity.js';

type Ledgers = Awaited<ReturnType<typeof readLedgers>>;
type Line = { t: string; msg: string; kind?: 'ok' | 'err' };
const SECRET_KEY = 'questlayer:userSecret';
const loadSecret = () => { try { const s = localStorage.getItem(SECRET_KEY); return s ? fromHex(s) : undefined; } catch { return undefined; } };
const saveSecret = (b: Uint8Array) => { try { localStorage.setItem(SECRET_KEY, hex(b)); } catch { /* private window */ } };
const night = (v: bigint | string) => (Number(BigInt(v)) / 1e6).toLocaleString(undefined, { maximumFractionDigits: 2 });
const errText = (e: any) => [e?.message, e?.cause?.message].filter(Boolean).join(': ').slice(0, 280);

export default function App() {
  const [d, setD] = useState<Deployment>();
  const [snap, setSnap] = useState<Snapshot>();
  const [led, setLed] = useState<Ledgers>();
  const [wallets, setWallets] = useState(listWallets());
  const [w, setW] = useState<MidnightWallet>();
  const [evm, setEvm] = useState<string>();
  const [secret, setSecret] = useState<Uint8Array | undefined>(loadSecret());
  // Enroll is a big circuit (minutes on one CPU core), done once: default to the wallet prover.
  // Quests repeat and are small: default to proving on this device so the secret never leaves.
  const [enrollMode, setEnrollMode] = useState<ProverMode>('wallet');
  const [mode, setMode] = useState<ProverMode>('device');
  const [fee, setFee] = useState<'sponsor' | 'self'>(SPONSOR_URL ? 'sponsor' : 'self');
  const [busy, setBusy] = useState<string>();
  const [sponsorState, setSponsorState] = useState<'off' | 'waking' | 'ready' | 'down'>(SPONSOR_URL ? 'waking' : 'off');
  const [log, setLog] = useState<Line[]>([]);
  const say = useCallback((msg: string, kind?: Line['kind']) => setLog((l) => [{ t: new Date().toLocaleTimeString(), msg, kind }, ...l].slice(0, 60)), []);

  useEffect(() => {
    (async () => {
      const dep: Deployment = await (await fetch('/deployment.json')).json();
      const s = await (await fetch('/snapshot.json')).json();
      const sn = new Snapshot([...s.addresses, ...(s.extra ?? [])]);
      setD(dep); setSnap(sn);
      if (rootHex(sn.root) !== dep.snapshotRoot) say('snapshot file does not match the deployed root', 'err');
    })().catch((e) => say(`could not load deployment: ${errText(e)}`, 'err'));
    const t = setInterval(() => setWallets(listWallets()), 1000);
    setTimeout(() => clearInterval(t), 8000);
    return () => clearInterval(t);
  }, [say]);

  // The sponsor runs on a free host that sleeps when idle: wake it on page load and poll until ready.
  useEffect(() => {
    if (!SPONSOR_URL) return;
    let stop = false;
    const poll = async (n: number) => {
      try {
        const j = await (await fetch(`${SPONSOR_URL}/health`)).json();
        if (j.ok) return !stop && setSponsorState('ready');
      } catch { /* host still starting */ }
      if (stop) return;
      if (n > 60) { setSponsorState('down'); setFee('self'); return; }
      setTimeout(() => poll(n + 1), 5000);
    };
    poll(0);
    return () => { stop = true; };
  }, []);

  // The sponsor runs on a free host that sleeps when idle: wake it on page load and poll until ready.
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
  useEffect(() => { refresh().catch((e) => say(`indexer: ${errText(e)}`, 'err')); const t = setInterval(() => refresh().catch(() => {}), 10_000); return () => clearInterval(t); }, [refresh, say]);

  const commitment = useMemo(() => (secret ? hp.commitmentOf(secret) : undefined), [secret]);
  const memberPath = led && commitment ? led.humans.enrolled.findPathForLeaf(commitment) : undefined;
  const enrolled = !!memberPath;
  const questDone = (app: string, q: string) => !!(secret && led && led.humans.questNullifiers.member(ap.questNullifierOf(secret, ap.questIdOf(fromHex(app), id32(q)))));

  async function connectMidnight(i: number) {
    try { const c = await connectWallet(wallets[i], 'preview'); setW(c); say(`connected ${c.name}`, 'ok'); }
    catch (e) { say(`wallet: ${errText(e)}`, 'err'); }
  }
  async function connectEvm() {
    const eth = (window as any).ethereum;
    if (!eth) return say('no Ethereum wallet found in this browser', 'err');
    const [a] = await eth.request({ method: 'eth_requestAccounts' });
    setEvm(a);
  }
  // Check the address once both it and the snapshot are loaded (the snapshot can arrive after the wallet).
  useEffect(() => {
    if (!evm || !snap) return;
    say(snap.has(evm) ? `${short(evm)} is in the Coinbase verified snapshot` : `${short(evm)} is not in the current snapshot, so it can't enroll`, snap.has(evm) ? 'ok' : 'err');
  }, [evm, snap, say]);

  async function enroll() {
    if (!w || !d || !snap || !evm) return;
    setBusy('enroll');
    try {
      const s = secret ?? crypto.getRandomValues(new Uint8Array(32));
      if (!secret) { saveSecret(s); setSecret(s); }
      if (!snap.has(evm)) throw new Error('this Ethereum address is not in the accepted snapshot');
      const msg = enrollMessage(s, d.humans);
      say('sign the enrollment message in your Ethereum wallet (it never sees your Midnight secret)');
      const sig = await (window as any).ethereum.request({ method: 'personal_sign', params: ['0x' + hex(msg).slice(2), evm] });
      const { sig: rs, pk } = await sigArgs(sig, msg);
      const p = snap.path(evm);
      const r = await runCall({ w, d, kind: 'humans', contract: d.humans, circuitId: 'enroll', ps: { userSecret: s }, args: [rs, pk, p.siblings, p.isRight], mode: enrollMode, fee, log: say });
      say(`enrollment sent (proof ${(r.proveMs / 1000).toFixed(1)}s). Waiting for the block...`, 'ok');
    } catch (e) { say(errText(e), 'err'); }
    finally { setBusy(undefined); }
  }

  async function complete(app: string, q: string) {
    if (!w || !d || !secret || !memberPath) return;
    setBusy(app);
    try {
      const r = await runCall({ w, d, kind: 'app', contract: app, circuitId: 'completeQuest', ps: { userSecret: secret, path: memberPath }, args: [id32(q), w.payTo], mode, fee, log: say });
      say(`quest sent (proof ${(r.proveMs / 1000).toFixed(1)}s). The reward lands in your wallet with the block.`, 'ok');
    } catch (e) { say(errText(e), 'err'); }
    finally { setBusy(undefined); }
  }

  const apps = d && led ? [
    { key: 'A', name: 'Swapper', tag: 'App A', addr: d.appA, q: d.quests.A, l: led.appA, blurb: 'Make one swap on Swapper.' },
    { key: 'B', name: 'Guild Hall', tag: 'App B', addr: d.appB, q: d.quests.B, l: led.appB, blurb: 'Join the guild on Guild Hall.' },
  ] : [];

  return (
    <div className="wrap">
      <header>
        <div>
          <h1>Quest Layer</h1>
          <p className="sub">Quests that only real people can farm. Prove once that you hold a Coinbase-verified account, then earn in any app without showing your address.</p>
        </div>
        <div className="conn">
          {w ? <span className="pill ok">{w.name}: {short(w.unshielded)}</span>
            : wallets.length ? wallets.map((x, i) => <button key={x.key} onClick={() => connectMidnight(i)}>Connect {x.name}</button>)
            : <span className="pill">No Midnight wallet found. Install 1AM.</span>}
          {evm ? <span className="pill">{short(evm)}</span> : <button className="ghost" onClick={connectEvm}>Connect Ethereum wallet</button>}
        </div>
      </header>

      <section className="stats">
        <Stat label="Verified humans" value={led ? String(led.humans.enrollments) : '...'} />
        <Stat label="Quests completed" value={led ? String(led.humans.completions) : '...'} />
        <Stat label="Apps using the layer" value={led ? String(led.humans.apps.size()) : '...'} />
        <Stat label="Snapshot roots" value={led ? String(led.humans.snapshotRoots.size()) : '...'} />
      </section>

      <section className="card">
        <div className="step">1</div>
        <div className="grow">
          <h2>Prove you're human, once</h2>
          <p>Your Ethereum wallet signs one message. A zero-knowledge proof shows the address is in the Coinbase verified set without revealing it. Only a random-looking commitment goes on chain.</p>
          {enrolled ? <p className="pill ok">You're enrolled on this device.</p>
            : <button disabled={!w || !evm || !!busy} onClick={enroll}>{busy === 'enroll' ? 'Working...' : 'Enroll'}</button>}
          {!enrolled && secret && <p className="hint">Waiting for your enrollment to appear on chain, or enroll again with another address.</p>}
        </div>
      </section>

      <section className="card">
        <div className="step">2</div>
        <div className="grow">
          <h2>Quests</h2>
          <p>Each app pays from its own funded vault. Every completion uses a fresh nullifier, so app A and app B can't tell it's the same person.</p>
          <div className="quests">
            {apps.map((a) => {
              const q = a.l.quests.member(id32(a.q.id)) ? a.l.quests.lookup(id32(a.q.id)) : undefined;
              const done = questDone(a.addr, a.q.id);
              return (
                <div className="quest" key={a.key}>
                  <div className="qtag">{a.tag}: {a.name}</div>
                  <div className="qtitle">{a.blurb}</div>
                  <div className="qmeta">{night(a.q.reward)} tNIGHT reward · {q ? `${q.remaining} of ${a.q.max} left` : 'not funded'}</div>
                  {done ? <span className="pill ok">Completed</span>
                    : <button disabled={!enrolled || !w || !!busy || !q || q.remaining === 0n} onClick={() => complete(a.addr, a.q.id)}>{busy === a.addr ? 'Working...' : 'Complete quest'}</button>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="card settings">
        <label>Enrollment proof (once)
          <select value={enrollMode} onChange={(e) => setEnrollMode(e.target.value as ProverMode)}>
            <option value="wallet">Wallet prover, about 1 min (the prover sees your secret once)</option>
            <option value="device">On this device, about 10 min (secret never leaves)</option>
          </select>
        </label>
        <label>Quest proofs
          <select value={mode} onChange={(e) => setMode(e.target.value as ProverMode)}>
            <option value="device">On this device, about 50 s (secret never leaves)</option>
            <option value="wallet">Wallet prover, a few seconds (prover sees your secret)</option>
          </select>
        </label>
        <label>Fees
          <select value={fee} onChange={(e) => setFee(e.target.value as any)}>
            {SPONSOR_URL && <option value="sponsor" disabled={sponsorState === 'down'}>Sponsored (you need no NIGHT or DUST){sponsorState === 'waking' ? ', waking up...' : sponsorState === 'down' ? ', unavailable' : ''}</option>}
            <option value="self">Pay with my own DUST</option>
          </select>
        </label>
      </section>

      <section className="log">
        {log.length === 0 ? <p className="hint">Activity shows up here.</p> : log.map((l, i) => <div key={i} className={l.kind}><span>{l.t}</span> {l.msg}</div>)}
      </section>
      <footer>Midnight Preview · Humans {d ? short(d.humans) : ''} · App A {d ? short(d.appA) : ''} · App B {d ? short(d.appB) : ''}</footer>
    </div>
  );
}
const short = (s: string) => (s.length > 16 ? `${s.slice(0, 8)}...${s.slice(-6)}` : s);
const Stat = ({ label, value }: { label: string; value: string }) => <div className="stat"><div className="v">{value}</div><div className="l">{label}</div></div>;
