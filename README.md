# Lobby

**Get stamped once. Every room lets you in.**

Lobby is a front desk for quests on Midnight. You prove one time that you're a real person, by showing in zero knowledge that you control a Coinbase-verified Ethereum address. After that you can do quests in any app that uses Lobby, get paid from that app's own vault, and no app, and no one watching the chain, can link your quests to each other or to your Ethereum address. Fees can be sponsored, so a new user needs no NIGHT and no DUST.

Live app: **https://lobbyhq.vercel.app** (Midnight Preview, test funds only)

Demo video: **https://youtu.be/qqp7_89KKQw**

Demo video: **https://youtu.be/qqp7_89KKQw**

## A guided tour

![How Lobby works in three steps](docs/diagrams/flow.svg)

Five minutes, no NIGHT and no DUST needed. You need the [1AM wallet](https://1am.xyz) set to Preview. If you don't have a Coinbase-verified Ethereum wallet, the app has a demo pass for testnet.

### 1. Open the app

Go to https://lobbyhq.vercel.app. The home page shows your door stamp and live counts read straight from Midnight.

![Lobby home page](docs/images/guide/01-home.png)

### 2. Connect, then pick how to get in

On **Get stamped**, connect 1AM. Then connect a Coinbase-verified Ethereum wallet, or press **Use a demo pass**.

![Get stamped page, before connecting an Ethereum wallet](docs/images/guide/02-get-stamped.png)

With a demo pass selected, all steps are ticked and **Get stamped** is ready. Press it and sign when asked. The proof takes about a minute, and the sponsor pays the fee.

![Get stamped page with a demo pass ready](docs/images/guide/03-demo-pass.png)

### 3. Pick a quest

Open quests are posted on the letterboard, with their rewards and how many claims are left.

![The letterboard of open quests](docs/images/guide/04-letterboard.png)

### 4. Do it, check it, claim it

Each room has its own page. **Builders** asks you to star this repo and enter your GitHub username. **Front Row** asks for the passphrase from the demo video. Press **Check**, then **Claim reward**. The claim proof is made inside your browser, which takes under a minute.

![The Builders room page](docs/images/guide/05-room.png)

When the claim lands, the room page shows **Done**. The panel at the bottom shows everything the room can see: counts, and "Nobody knows" for who claimed.

![A finished claim in the Front Row room](docs/images/guide/06-claimed.png)

### 5. Check your pocket

Pocket shows what you've earned and lets you choose how proofs are made.

![The Pocket page](docs/images/guide/07-pocket.png)

### 6. Read how it works

The in-app explainer covers the three steps, who sees what, and the limits.

![The How it works page](docs/images/guide/08-how-it-works.png)

Built for the Midnight Buildathon on Akindo, Wave 3.

## The problem

Quest and airdrop campaigns pay bots. Hop removed 10,253 Sybil addresses [1], LayerZero flagged about 803,000 [2] and Linea filtered over 500,000 [3]. The usual fix is an identity check that leaks: Galxe Passport, for example, collects ID documents, face images, wallet address and device data [4], and quests tie every action to a public wallet. Galxe is closing Quest, ID and Passport in December 2026, which leaves 7,700+ projects without a quest stack [5].

Midnight can check "one real person" with a proof and keep everything else private. Lobby is that check, packaged so any app can use it.

[1] [Hop Sybil results](https://hop.mirror.xyz/AI5fOUR0X_l0mktShDOx3mwr-hsB24gp8GvTWtS-MBc) · [2] [The Defiant on LayerZero](https://thedefiant.io/layerzero-labs-identifies-800-000-potential-sybil-addresses-in-public-list) · [3] [The Block on Linea](https://www.theblock.co/amp/post/335979/linea-filters-over-half-a-million-sybil-addresses-from-upcoming-token-airdrop) · [4] [Galxe Passport privacy policy](https://docs.galxe.com/about/legal/passport-privacy-policy) · [5] [crypto.news on the Galxe shutdown](https://crypto.news/galxe-shuts-down-quest-id-passport-gravity-l1/)

## What a person does

1. **Get stamped.** Connect a Midnight wallet (tested with 1AM) and a Coinbase-verified Ethereum wallet ([Coinbase Verifications](https://github.com/coinbase/verifications) on Base), sign once, and wait about a minute. The chain stores a random-looking stamp. The Ethereum address never appears.
2. **Do a quest in a room.** Each room checks a real action and hands out a one-time code:
   - **Builders:** star [CryptoZephyr/Lobby](https://github.com/CryptoZephyr/Lobby) on GitHub. The room checks GitHub's public stargazer list.
   - **Front Row:** enter the passphrase shown in Lobby's demo video.
3. **Claim.** One proof shows three things: you're stamped, your code is real and unused, and you haven't done this quest before. The room pays from its vault.

## Who sees what

![What nobody can link: the address and the stamp, and claims in different rooms](docs/diagrams/privacy.svg)

| Who | Sees | Never sees |
|---|---|---|
| Anyone on Midnight | A stamp was added. A quest was claimed in a room. | Your Ethereum address. That two claims came from the same person. |
| A room | The account it checked, such as a GitHub name, and that its code was used. | Your other rooms. Your Ethereum address. |
| Lobby | Counts of stamps and claims. | Who you are, or what you did where. |

## How it works

![What runs where: the browser, the sponsor and room service, the guest list, and the contracts on Midnight Preview](docs/diagrams/architecture.svg)

The stamp is made once and the rest follows from it. A room's contract proves the stamp and the one-time code in a single proof and calls the Humans contract to record the quest. The guest list is built outside the chain from Coinbase's attestations, and only its Merkle root is published.

- **Stamp.** The Ethereum wallet signs `H(commitment, humansContract)` with EIP-191. The Humans circuit verifies the secp256k1 signature and keccak256 in-circuit, recovers the address, and proves it's a leaf of an accepted guest-list root. On chain: `H(enroll, address)`, which stops one address enrolling twice, and the commitment `H(member, secret)` in a historic Merkle tree.
- **Room codes.** A room derives a batch of one-time codes from a secret seed and publishes only the batch's Merkle root (`createQuest`, `setCodeRoot`). After checking the action, it gives that person their code and its Merkle path. Claiming proves the code is in the batch and burns a marker of it, so each code pays once.
- **Quest.** The room's contract proves the stamp is in the Humans tree and computes `H(quest, secret, H(roomAddress, questId))`. `Humans.recordQuest` accepts it only from an allowlisted room (`kernel.caller()`), against any root the tree has had, once per person per quest.
- **Fees.** The wallet balances only shielded and unshielded parts (`balanceUnsealedTransaction(tx, { payFees: false })`). The sponsor service adds DUST and submits.
- **Proving.** Quests are proved on the person's device by default (zkir WASM in a Web Worker), so the secret never leaves the browser. The one-time stamp proof defaults to the wallet's prover for speed, and the person can switch either.

### Contracts (`contracts/`, Compact 0.36.1, language 0.28.0)

| Contract | Circuits | Role |
|---|---|---|
| `humans.compact` | `enroll`, `recordQuest`, `addRoot`, `removeRoot`, `addApp`, `removeApp` | Identity layer: rotatable guest-list roots, room allowlist, enroll and quest nullifiers |
| `questapp.compact` | `createQuest`, `setCodeRoot`, `completeQuest`, `closeQuest`, `withdraw` | One per room: funded quests with a claim cap, one-time code batches, payout |

Design choices:

- The signed message binds the commitment, so a stolen signature can't stamp someone else's secret, and it binds the contract address, so it can't be replayed on another deployment.
- Quest ids are namespaced by the room's own address (`kernel.self()`), so one room can't use up another room's quest.
- Both Merkle trees use Poseidon (`transientHash`). With SHA-256 the stamp circuit was k=19; with Poseidon it is k=17, and the stamp proof went from 127 s to 60 s. The code check keeps the quest circuit at k=14.
- `createQuest` pulls the whole budget (reward × claims) into the room's vault up front.

### App (`frontend/`)

Vite and React with its own design system (door stamp, letterboard, brass; light and dark themes, WCAG AA contrast). Screens: Lobby, Get stamped, a page per room, Pocket, How it works. It connects any DApp Connector v4 wallet and any `window.ethereum` wallet, reads both contracts from the Preview indexer, and builds and proves transactions in the browser.

## Midnight integration

| Midnight feature | Where Lobby uses it |
|---|---|
| Compact circuits with witnesses and `disclose` | `contracts/humans.compact`, `contracts/questapp.compact`; witnesses in `src/witnesses.ts` |
| `HistoricMerkleTree`, `Set`, `Map`, `Counter` ledger state | the stamp tree, used codes, quest and enroll markers, counts |
| `secp256k1EcdsaVerify`, `secp256k1EthereumAddress`, `keccak256` in-circuit | verifying the Ethereum signature without revealing the address |
| `transientHash` (Poseidon) | guest-list and code trees |
| Cross-contract calls and `kernel.caller()` / `kernel.self()` | rooms call `Humans.recordQuest`; only allowlisted rooms may |
| Unshielded tokens: `receiveUnshielded`, `sendUnshielded` | each room's tNIGHT vault and payouts |
| DApp Connector v4 (`balanceUnsealedTransaction`, `getProvingProvider`) | 1AM wallet connection, fee sponsoring, wallet proving |
| zkir WASM prover | proofs made in the browser, in a Web Worker |
| Wallet SDK and DUST | the sponsor adds DUST fees so new users need none |

## Who pays

Apps that want real users run a room: they fund its vault with the rewards and can pay the sponsor's fees, the way projects fund campaigns on quest platforms today. Lobby's own cost is the guest list and the sponsor. No app has committed yet; the 30-day test is three Midnight apps posting a room and 50 stamped people completing quests in two or more of them.

## Deployed on Midnight Preview

See `deployments/preview.json`.

| | Address |
|---|---|
| Humans | `c8c6a77982015819964b93a3c2fcadd2548191251a0babffbb49330527941058` |
| Room: Builders (star Lobby, 1 tNIGHT, 50 claims) | `f1a9417e40ec09781a6676482787e9e4e48e3c1b582d741cf0d439acf459f10e` |
| Room: Front Row (passphrase, 0.5 tNIGHT, 50 claims) | `a8a33fd7c71f37ffb6e6a91376924e97baca8b3f9be0ccd64848e7772d8ccc00` |

## Results (measured on Midnight Preview)

| Step | Result |
|---|---|
| Simulator tests (`npm test`) | 22 of 22, including forged, reused and cross-room codes |
| Stamp from a wallet with 0 NIGHT and 0 DUST, fee sponsored | pass. Proof 60 s, submitted in 80 s |
| Same person, quests in two rooms, sponsored | pass. Proofs 4.1 s and 3.5 s. Rewards received |
| Repeat quest | refused: "already completed" |
| Ethereum address anywhere in the ledger | no |
| Guest-list root rotation, new address stamped | pass |
| Stamp proved on-device (WASM, no prover sees the secret) | pass. 583.6 s single-threaded |
| Quest proved on-device in the browser | pass. 1.7 s + 44.8 s |
| Live site, quest proved in the browser, fee sponsored | pass. Completed on chain |
| Responsive check: 360 to 1440 px, light and dark, 20 combinations | pass. No overflow, all targets 44 px or more |

## Limits

- The demo guest list is 256 real Coinbase Verified Account holders pulled from EAS on Base. It also has 1,000 demo passes (`src/demo-pass.ts`): throwaway testnet keys from a public seed, so judges without a verified wallet can try the flow. Each pass stamps once. Demo passes exist only on testnet. A production list would cover all ~726,000 attestations and no demo passes, which fits the depth-20 tree.
- The guest list is published by Lobby. Anyone can rebuild it from EAS with `npm run snapshot` and compare roots, but the contract doesn't read EAS itself.
- Coinbase lets one person verify up to 3 addresses, so one person can hold up to 3 stamps.
- A room that hands out a code can recognise that code's claim. Other rooms and observers can't link it.
- Early on, few people are stamped, so timing can narrow down who did what.
- On-device proving is single-threaded today: about 10 minutes for a stamp and about 50 seconds per quest. A wallet's prover is faster but sees the secret, so the app lets the person choose.
- Reward addresses are public. Use a fresh address to keep quest income apart from your main wallet.

## Run and test it

Needs Node 22, Docker (for the proof server) and Compact 0.36.1.

```bash
npm ci
npm run compile          # contracts -> contracts/managed
npm test                 # simulator tests
npm run proof-server     # local proof server on :6300
npm run wallet:new && npm run dust   # operator wallet; fund it from the Preview faucet first
npm run deploy -- --extra 0xYourTestAddress    # deploys Humans and both rooms, funds the rooms
npm run sponsor          # fee sponsor and room checks on :8787 (needs ROOM_SEED_*, FRONT_ROW_PHRASE)
VITE_SPONSOR_URL=http://localhost:8787 npm run web:build && npx vite preview --config frontend/vite.config.ts
npm run e2e:browser      # drives the real app in Chromium with a test wallet
node scripts/responsive-check.cjs   # phone, tablet and desktop checks
```

To stamp with your own wallet on the demo, add your address with `npm run add-address -- 0xYourAddress`. It publishes a new guest-list root, and older roots stay valid.

## Progress and roadmap

- [Wave 3 progress](docs/PROGRESS.md)
- [Roadmap](ROADMAP.md)

## License

Apache-2.0.
