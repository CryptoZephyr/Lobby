# Wave 3 progress

Lobby started in Wave 3. Everything below was built and tested on Midnight Preview during this wave.

## 1. We tested the hard parts before building

Before writing the product, we ran 16 spike tests on Preview to learn what Midnight can actually do. They covered:

- cross-contract calls where one contract checks which app is calling it
- Ethereum signature checks and Coinbase snapshot proofs inside a circuit
- fees paid by a sponsor for a wallet holding zero DUST
- a two-step design: get stamped once, then complete quests

Every spike has a written result in the [spike lab repo](https://github.com/CryptoZephyr/midnight-spike).

## 2. The protocol: two Compact contracts

**Humans.** A person proves once that they control a Coinbase-verified Ethereum address. The circuit checks the Ethereum signature itself, and the address never reaches the chain. The admin can rotate guest-list roots and choose which rooms may record quests. Per-quest nullifiers stop anyone claiming the same quest twice.

**QuestApp, one per room.** Each room holds a funded reward vault with a claim cap, plus a batch of one-time codes for each quest. One proof covers the whole claim: the person is stamped, their code is real and unused, and they haven't done this quest before.

**Smaller proofs.** We moved both Merkle trees from SHA-256 to Poseidon. The stamp circuit dropped from k=19 to k=17, and the stamp proof went from 127 s to 60 s. Quest proofs stay at k=14.

## 3. Quests that check something real

Two rooms are live, and each checks an actual action before it pays:

- **Builders:** star the Lobby repo on GitHub. The room checks GitHub's stargazer list.
- **Front Row:** enter the passphrase shown in the demo video.

## 4. Anyone can use it

- **Fees on the house.** A new user needs no NIGHT and no DUST. A sponsor service adds the fee.
- **Private proving.** Quest proofs run inside the browser in a Web Worker, so the user's secret never leaves their device.
- **Demo guest passes.** Judges without a Coinbase-verified wallet can still run the whole flow on testnet. There are 1,000 passes, and each stamps once.
- **A consumer app** at [lobbyhq.vercel.app](https://lobbyhq.vercel.app):
  - five screens: Lobby, Get stamped, a page per room, Pocket, How it works
  - its own design system, with light and dark themes that meet WCAG AA contrast
  - works with the 1AM wallet over DApp Connector v4

## 5. Tested end to end

| Test | Result |
|---|---|
| Simulator tests | 22 of 22 pass: forged codes, reused codes, codes from another room, stolen signatures, replay on another deployment, the room allowlist |
| Live run on the public site with a demo pass | stamped at 124 s, sponsored quest completed at 234 s |
| Fully on-device run | stamp and quest both proved in the browser. No prover saw the secret |
| Responsive check | 20 combinations of screen size and theme, all pass |

## What's next

See the [roadmap](../ROADMAP.md).
