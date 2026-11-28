# Quest Layer (working name)

Quests that only real people can farm, on Midnight.

A user proves once that they control an Ethereum address holding a Coinbase Verified Account attestation, without revealing the address. After that they can complete quests in any app that uses the layer, get paid from that app's vault, and no app (and no observer of the chain) can link their completions across apps or back to their Ethereum address. Fees can be sponsored, so a user needs no NIGHT and no DUST.

Built for the Midnight Buildathon (Akindo), Wave 3. Everything below runs on Midnight Preview today.

## Why

Quest and airdrop campaigns pay bots. Hop flagged 10,253 Sybil addresses, LayerZero about 803k, Linea over 500k. Galxe is shutting down Quest, ID and Passport in December 2026, leaving 7,700+ projects without their quest stack. The usual fix is identity checks that leak: link a wallet to a KYC'd account and every app sees who you are and what you did.

Midnight lets us check "one real person" with zero-knowledge proofs and keep everything else private.

## Try it

- App: https://quest-layer-nine.vercel.app (Midnight Preview; connect 1AM and an Ethereum wallet)
- Fee sponsor: https://quest-layer-sponsor.onrender.com/health (free tier: it sleeps when idle; the app wakes it on load, about 15 s)

Enrolling needs an Ethereum address in the accepted snapshot. The demo snapshot holds 256 real Coinbase Verified Account holders plus a few SYNTHETIC test addresses, so ask us to add yours (`npm run add-address`) if you want to enroll live.

## How it works

```
Ethereum wallet ──signs once──┐
                              ▼
Coinbase snapshot ──► Humans.enroll  (heavy proof, once)
 (Merkle root)        on chain: enroll nullifier + member commitment only
                              │
          ┌───────────────────┴───────────────────┐
          ▼                                       ▼
 QuestApp A.completeQuest                QuestApp B.completeQuest   (light proof, every quest)
   proves membership in Humans tree        same, different app
   calls Humans.recordQuest(root, nul)     nullifier unlinkable to A's
   pays reward from its vault              pays reward from its vault
          │                                       │
          └──── fee added by the sponsor service ─┘
```

1. Enroll. The user's Ethereum wallet signs `H(commitment, humansContractAddress)` with EIP-191 `personal_sign`. The Humans circuit checks the signature (secp256k1 and keccak256 are built in-circuit), recovers the address, and proves it is a leaf of an accepted snapshot root of Coinbase Verified Account holders. On chain we store only `H(enroll, address)`, which stops one address from enrolling twice, and a member commitment `H(member, secret)` in a historic Merkle tree. The address never appears.
2. Quest. An app contract proves in its own circuit that the user's commitment is in the Humans tree, and computes a quest nullifier `H(quest, secret, H(appAddress, questId))`. It calls `Humans.recordQuest(root, nullifier)`. Humans checks the caller is an allowlisted app (`kernel.caller()`), the root is one the tree has had, and the nullifier is new. Then the app pays the reward to any address the user picks.
3. Fees. The user's wallet balances only shielded and unshielded parts (`balanceUnsealedTransaction(tx, { payFees: false })`), and the sponsor service adds the DUST fee and submits.

### Contracts (`contracts/`, Compact 0.36.1, language 0.28.0)

| Contract | Circuits | Role |
|---|---|---|
| `humans.compact` | `enroll`, `recordQuest`, `addRoot`, `removeRoot`, `addApp`, `removeApp` | Identity layer. Rotatable snapshot roots, app allowlist, enroll and quest nullifiers. |
| `questapp.compact` | `createQuest`, `completeQuest`, `closeQuest`, `withdraw` | One per app. `createQuest` pulls the full budget (reward × max claims) into the contract. `completeQuest` proves membership, calls Humans, pays. |

Design choices that matter:

- The signed message binds the commitment, so a stolen signature can't enroll someone else's secret, and it binds the Humans contract address, so it can't be replayed on another deployment.
- Quest ids are namespaced by the app's own address (`kernel.self()`), so one app can't burn another app's quest.
- The snapshot tree uses Poseidon (`transientHash`). With SHA-256 the enroll circuit was k=19. With Poseidon it's k=17, which cut the enroll proof from 127s to 60s on the proof server.
- Recorded roots are historic, so a proof built before other people enrolled still verifies.
- Per-quest caps (`remaining`) bound what a campaign can pay.

### Frontend (`frontend/`)

Vite and React. It connects any DApp Connector v4 wallet (`window.midnight`, tested with 1AM) and an Ethereum wallet (`window.ethereum`). It reads both contracts from the Preview indexer, builds transactions with Midnight.js in the browser, and proves either on the device (the zkir WASM prover, so the secret never leaves the tab) or with the wallet's prover. Fees are sponsored or paid from the user's own DUST. The member secret lives in `localStorage`.

## Deployed on Midnight Preview

See `deployments/preview.json`.

| | Address |
|---|---|
| Humans | `48eca4a1e3955035f387a4f1c6e6194d0143bff1b384955efed30a07119a98b4` |
| Quest app A ("swap-once", 1 tNIGHT, 20 claims) | `715b655117646b8d4c19594f9ffcccbe9aec567fe002ac292b2bd19eceb47526` |
| Quest app B ("join-the-guild", 0.5 tNIGHT, 20 claims) | `0ff926a978f4c26957273cd275e37eb73f4cf7276c25106a2781a8745cf98070` |

## Results (measured on Preview, 28 Nov 2026)

| Step | Result |
|---|---|
| Deploy Humans + 2 apps, add root, allowlist, fund 2 quests | 8 of 8 pass, about 20 to 24s each |
| Enroll from a wallet with 0 NIGHT and 0 DUST, fee sponsored | pass. Proof 60.1s (proof server), 80s to submit |
| Quest in app A, then app B, same member, sponsored | pass. Proof 4.1s and 3.5s, about 23s to submit. Rewards received: 0 → 1 → 1.5 tNIGHT |
| Repeat quest in app A | refused: "already completed" |
| Ethereum address anywhere in the Humans ledger | no |
| Root rotation: admin adds a new root, a new address enrolls | pass |
| Enroll proved on-device with WASM (no proof server) | pass. Proof 601s, single thread |
| Quest proved on-device with WASM | pass. Proof 46.9s |
| Browser, real frontend in Chromium: enroll via wallet prover, sponsored | pass. Proof 55 to 60s |
| Browser: quest proved inside the page (Web Worker WASM), sponsored | pass. recordQuest 2.3s + completeQuest 48.0s, completed on chain |
| Browser, fully on-device: enroll and quest both proved in the page, sponsored | pass. Enroll 583.6s, quest 1.7s + 44.8s. No prover ever saw the secret |
| Live: public site (Vercel) + hosted sponsor (Render free tier), quest proved in the browser | pass. 2.1s + 45.8s proof, sponsored and submitted 18s later, completed on chain |
| Simulator tests (`npm test`) | 18 of 18 |

## Honest limits

- Demo identities are synthetic. We don't control a Coinbase-verified address, so the deploy appends SYNTHETIC test addresses to a real snapshot of 256 Coinbase Verified Account holders, pulled from EAS on Base. `deployments/preview.json` lists which ones. The contract can't tell the difference: anyone in the real snapshot can enroll. A production snapshot would cover all of the roughly 726k attestations, which still fits in the depth-20 tree.
- The snapshot is trusted to the admin who publishes roots. Anyone can rebuild it from EAS with `npm run snapshot` and compare roots, but the contract doesn't check EAS itself.
- Enrollment is visible as an event (one more member), and early anonymity sets are small. Quests are unlinkable to each other, but with few members timing can narrow things down.
- Coinbase allows up to 3 addresses per account, so one person can enroll up to 3 times. It's a cap, not strict one-person-one-member.
- Apps are trusted to be the allowlisted contract code. The admin allowlists contract addresses.
- Proving: on-device WASM is single-threaded here, at about 10 minutes for enroll and 47 seconds per quest. A wallet or remote prover is about 10 times faster but sees the witnesses, including the secret. The app defaults to the wallet prover for the one-time enrollment and to on-device proving for quests, and lets the user change both.
- Reward recipient addresses are public. Use a fresh address to keep quest income apart from your main wallet.
- The sponsor service has a contract allowlist and a per-IP rate limit. A real deployment would also need per-member budgets.
- The hosted sponsor runs on a free 512 MB instance, too small to prove its own DUST spends, so it sends them to 1AM's hosted proof server. That server sees the sponsor wallet's DUST spend (never user secrets: quest proofs are made in the browser). The sponsor uses its own wallet, funded only for fees, and restores from a saved snapshot so a cold start takes seconds instead of a full chain sync.

## Run it

Needs Node 22, Docker (proof server), Compact 0.36.1.

```bash
npm ci
npm run compile          # contracts -> contracts/managed
npm test                 # simulator tests
npm run proof-server     # local proof server on :6300
npm run wallet:new && npm run dust   # operator wallet, fund with tNIGHT from the Preview faucet first
npm run deploy -- --extra 0xYourDemoAddress
npm run demo             # zero-DUST user journey, sponsored
npm run prove-local      # same with on-device WASM proofs
npm run sponsor          # fee sponsor on :8787
VITE_SPONSOR_URL=http://localhost:8787 npm run web:build && npx vite preview --config frontend/vite.config.ts
npm run e2e:browser      # drives the real frontend in Chromium with a test wallet
```

To enroll with your own wallet, add your address with `npm run add-address -- 0xYourAddress`. That publishes a new snapshot root, the old ones stay valid, and the site needs a rebuild.

## License

Apache-2.0.
