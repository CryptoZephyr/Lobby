# Browser test evidence (Wave 3, 29 Nov 2026)

Attempted a full browser end-to-end run of the Lobby frontend against the live Preview
deployment at https://lobbyhq.vercel.app, using the repo's `scripts/browser-e2e.ts` with a
demo guest pass. This records what was verified and what blocked the final on-chain proof.

## What passed

- All six screens rendered with no console errors: Lobby, Get stamped, Pocket, How it works,
  Builders, Front Row. Screenshots are in `docs/screen-*.png`.
- Connect Test wallet succeeded through the DApp Connector v4 injection.
- The demo guest path succeeded: the page reported "on the guest list", "Demo pass ready",
  and "Test wallet connected". A fresh pass was used each run.
- The unshielded wallet `mn_addr_preview1zrmawjz8x8rywn40lp6cmwntfndgx5u4qzw296w9c2lw77d60c5s7w5wez`
  was confirmed funded at 5000.000000 tNIGHT by syncing from the indexer.
- `scripts/ui-walk.mjs` reproduces the screen walk: it visits every route, records headings,
  buttons and inputs, and fails on any page error.

## What blocked a full on-chain pass

The stamp transaction requires a Zero-Knowledge proof. Two proving paths exist, and neither
could finish on the test host:

1. Wallet prover. The harness (`scripts/browser-e2e.ts`) sends `/check` and `/prove` to a proof
   server on `127.0.0.1:6300`. That server normally runs in Docker via `scripts/proof-server.sh`.
   Docker has no running daemon in this environment, so the endpoint was unavailable and the
   harness reported `ProofServerError`.
2. Device prover. Running the zkir WASM prover inside the page requires loading the
   `enroll.prover` key (about 285 MB) plus public parameters. The host has 3.9 GB RAM with about
   1.8 GB free, and Chromium's renderer crashed with an out-of-memory failure before proving
   completed. The same crash occurred at reduced viewport and with a larger JS heap.

3. Node-only in-process proof. `scripts/node-e2e.ts` builds, checks and proves a real enroll
   transaction entirely in Node, with no browser. The unproven transaction builds, the demo pass
   signs, and `pp.check` succeeds with key material resolved from the mirrored artifacts. The
   kernel then OOM-kills the process at `pp.prove` (exit 137, ~1.4 GB RSS) with only ~1.9 GB free.
   The host's own runtime and language servers reserve roughly half of the 3.9 GB RAM.

4. Hosted prover at 1AM ProofStation (`https://api-preview.1am.xyz`). Its `/check` and `/prove`
   endpoints answer without an API key on Preview. Its OpenAPI spec confirms there is no
   server-side-key mode: every proof request must carry the prover key in the binary payload.
   `scripts/ps-realkey.ts` builds a real enroll preimage and sends it with the small key mapped to
   a bare circuit id; `check` is accepted, but building the 285 MB prover-key payload in the client
   OOM-kills the process (exit 137). The earlier "v7 key format" error was from a deliberately
   emptied key, not a format mismatch. The browser also crashes if its own `keyMaterial` is left
   unstubbed, so that run used a local build with the key lookup stubbed.

All paths fail at the same place: a valid proof needs more memory than this host can give, and
there is no hosted prover that holds keys server-side. This is a hardware limit, not a defect in the
Lobby circuits or frontend. The circuits pass 22 of 22 simulator tests, and an earlier live Preview
run recorded a 124 s stamp and a 234 s sponsored quest in `docs/PROGRESS.md`.

## Reproduce on a host with Docker

Run the project's own proof server, then the browser e2e:

```bash
bash scripts/proof-server.sh          # needs a Docker daemon and the SRS params
npm run web:build                      # build the site with matching ZK artifacts
npm run e2e:browser -- --prover device --quest-prover device --demo-pass
```

`scripts/fetch-zk.py` mirrors the live deployment's ZK artifacts into `contracts/managed/*` for
the case where the checked-in compiled output is stale relative to the deployed verifier key.
`scripts/local-pp.ts` is an in-process zkir prover that can replace the HTTP proof server in a
host without Docker; it is included as a starting point but was not used for a passing run here.
