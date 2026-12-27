# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/lucylawless692-blip/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/lucylawless692-blip/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Built for the make.fun bounty: https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b

## Open it

Serve the `game/` folder with any static server and open it in a browser
(no build step, no network requests, ES modules only):

```sh
cd game && python3 -m http.server 8080
# then open http://localhost:8080
```

Screenshot scenes render instantly via URL parameters:
`?shot=arena&seed=42`, `?shot=replay&seed=42&step=17`,
`?shot=leaderboard`, `?shot=compare`.

## Rules (exact)

- A duel is **30 delivery orders** generated deterministically from a seed
  (mulberry32 PRNG). Each order has a size (1–5 capacity units) and a price
  ceiling (8–28 points).
- Each bot starts each playing with **24 capacity units**. Fulfilling an
  order costs **3 points per capacity unit**.
- On every order both bots submit one **hidden integer bid** or pass.
- A bid is valid only if **cost < bid ≤ ceiling** and the bot's remaining
  capacity is at least the order size.
- **Lowest valid bid wins.** Equal bids: **Seat A wins ties** (fixed seat
  priority, shown in the UI). No valid bid: the order goes to nobody.
- The winner spends the capacity and earns **bid − cost** points.
- The same 30 orders are played **twice with seats swapped**, so tie
  priority flips. Higher total score wins the duel; equal totals draw.
- Same seed + same bots = identical duel log. Every log carries an
  FNV-1a hash of its canonical JSON; seed and hash are shown in large
  type on the Arena and Replay screens, and imported logs are verified
  against their hash.

## Screens

1. **Arena** — pick Bot A, Bot B and a seed; play/pause/step through both
   playings order by order with revealed bids, winner and why, capacity
   bars and running scores.
2. **Replay** — open a finished duel by seed and step through every order;
   each step explains the outcome (lower bid / tie seat priority / invalid:
   at-or-below cost, above ceiling, no capacity / both passed).
3. **Leaderboard** — round-robin league over all built-in bots on a fixed
   seed set: W/D/L, league points (3/1/0), average score.
4. **Version comparison** — run version X and Y (default Taktik v1 vs v2)
   against the same 3 opponents on the same seeds; per-opponent score
   difference plus every order whose result changed.
5. **Developer** — bot interface documentation, example bot, and JSON
   export/import of a full duel log with hash verification.

## Built-in bots

- **Sprint** — bids just above cost to win volume.
- **Marge** — bids near the ceiling for margin, passes thin orders.
- **Taktik v1** — adapts bids to remaining capacity per order left.
- **Taktik v2** — v1 + value filter, endgame spend-down, Seat-B tie shading.
- **Zufall-fix** — seeded pseudo-random valid bids (same seed, same chaos).

## Bot interface

A bot is a plain object `{ id, name, blurb, bid(state) }`. `bid` is called
once per order with only the bot's own view and returns an integer bid or
`null` to pass. State fields: `seed`, `playing` (1 or 2), `orderIndex`,
`ordersLeft`, `size`, `ceiling`, `cost`, `capacity`, `score`, `seat`
(`'A'` wins ties), `startCapacity`, `costPerUnit`. Bots must be
deterministic. See `game/src/bot-interface.js` for the full contract.

## Add your own bot

Add a bot object to `game/src/bots.js`, include it in the exported `BOTS`
list, and it appears in every picker, the league and comparisons.

## Layout

- `game/src/duel-engine.js` — exact rules, order generation, duel log, hash
- `game/src/bots.js` — the five built-in bots
- `game/src/bot-interface.js` — bot contract and validity helper
- `game/src/league-and-compare.js` — round-robin and version comparison
- `game/src/duel-log-export-import.js` — log JSON export/import + verification
- `game/src/app.js` — the five screens
- `main.ts` — entrypoint: copies `game/` + `screenshots/` to the output
  directory and writes `dossier.json` via the vendored make.fun library
