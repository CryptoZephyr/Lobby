# Roadmap

Lobby lets a person prove once that they're real, then earn rewards across apps that can't link them. This is what comes after the Wave 3 build. For what's done already, see [docs/PROGRESS.md](docs/PROGRESS.md).

## Next: December 2026

- **Faster proofs on the device.** Run the in-browser prover across several threads. Today a stamp proved on the device takes about 10 minutes on one thread.
- **The full guest list.** Grow it from 256 addresses to all ~726,000 Coinbase Verified Account attestations. The current tree already fits that many, so the contracts don't change.
- **A room kit.** Any Midnight app should be able to open a room with one config file and a small service that checks its action.
- **Sponsor budgets per person.** Cap how much the fee sponsor spends on each stamped person, on top of the limits it has today.

## Then: Q1 2027

- **First partner rooms.** Talk to the Midnight apps listed in the 1AM wallet's app registry (DEXes, games, prediction markets) about quests that check real use, like a first trade or a first game.
- **More ways to get stamped.** Accept other verifiable "real person" signals next to Coinbase, so people without a Coinbase account can join.
- **Shielded rewards.** Pay rewards to shielded addresses, so payouts can't be linked either.
- **Room dashboard.** Each app sees how many real people it reached and what it paid out. It never sees who.

## Toward mainnet

- **Independent review.** Have someone outside the team review the circuits and contracts before any real funds go in.
- **Mainnet launch.** Deploy, and turn demo passes off for good.
- **Proving that apps will pay.** The 30-day test: three Midnight apps post rooms, 100 verified people get stamped, and at least 50 complete quests in two or more rooms. Apps fund their own reward vaults and can cover fees, the way projects fund campaigns on quest platforms today.
