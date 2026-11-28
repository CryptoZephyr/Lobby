// Runs one zkir WASM proof off the main thread. The page creates a worker per proof and terminates it
// afterwards, which frees the prover's memory (gigabytes for the enroll circuit) and keeps the UI live.
import { prove } from '@midnightntwrk/zkir-v3';

async function params(k: number): Promise<Uint8Array> {
  const url = `/zk-params/bls_midnight_2p${k}`;
  const r = await fetch(url);
  if (r.ok && !(r.headers.get('content-type') ?? '').includes('text/html')) return new Uint8Array(await r.arrayBuffer());
  const { parts } = await (await fetch(`${url}.parts.json`)).json();
  const bufs = await Promise.all(Array.from({ length: parts }, (_, i) => fetch(`${url}.part${String(i).padStart(3, '0')}`).then((x) => x.arrayBuffer())));
  return new Uint8Array(await new Blob(bufs).arrayBuffer());
}

self.onmessage = async (e: MessageEvent) => {
  const { preimage, material, binding } = e.data;
  try {
    const km = { lookupKey: async () => material, getParams: params };
    const out = await prove(preimage, km as any, binding === undefined ? undefined : BigInt(binding));
    (self as any).postMessage({ ok: true, proof: out }, [out.buffer]);
  } catch (err: any) {
    (self as any).postMessage({ ok: false, error: String(err?.message ?? err) });
  }
};
// The WASM module loads with top-level await; messages sent before it finishes would be dropped,
// so the worker announces when it is ready and the page waits for that before sending the job.
(self as any).postMessage({ ready: true });
