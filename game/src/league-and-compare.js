// Leaderboard (round-robin) and version comparison, both driven by the
// real duel engine. A duel already covers both seat orders (seats swap
// between playings), so each pair meets once per seed.
import { runDuel } from './duel-engine.js';

export const LEAGUE_SEEDS = [11, 42, 137, 2026, 777];

/** Round-robin over bots on the seed set. League points: win 3, draw 1. */
export function runLeague(bots, seeds = LEAGUE_SEEDS) {
  const table = new Map(bots.map((b) => [b.id, {
    id: b.id, name: b.name, played: 0, won: 0, drawn: 0, lost: 0,
    points: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        const log = runDuel(seed, bots[i], bots[j]);
        const a = table.get(bots[i].id);
        const b = table.get(bots[j].id);
        a.played++; b.played++;
        a.scoreFor += log.totals[a.id];
        a.scoreAgainst += log.totals[b.id];
        b.scoreFor += log.totals[b.id];
        b.scoreAgainst += log.totals[a.id];
        if (log.winnerId === a.id) { a.won++; b.lost++; a.points += 3; }
        else if (log.winnerId === b.id) { b.won++; a.lost++; b.points += 3; }
        else { a.drawn++; b.drawn++; a.points += 1; b.points += 1; }
      }
    }
  }
  return [...table.values()]
    .map((row) => ({ ...row, avgScore: row.played ? row.scoreFor / row.played : 0 }))
    .sort((x, y) => y.points - x.points || y.avgScore - x.avgScore);
}

export const COMPARE_SEEDS = [42, 137, 2026];

/**
 * Version X vs version Y against the same opponents on the same seeds.
 * Returns per-opponent score differences and every order whose outcome
 * (winner or points) changed between the X-duel and the Y-duel.
 */
export function compareVersions(botX, botY, opponents, seeds = COMPARE_SEEDS) {
  const perOpponent = [];
  const changedOrders = [];
  for (const opponent of opponents) {
    let xScore = 0; let yScore = 0; let oppVsX = 0; let oppVsY = 0;
    for (const seed of seeds) {
      const logX = runDuel(seed, botX, opponent);
      const logY = runDuel(seed, botY, opponent);
      xScore += logX.totals[botX.id];
      yScore += logY.totals[botY.id];
      oppVsX += logX.totals[opponent.id];
      oppVsY += logY.totals[opponent.id];
      for (let p = 0; p < 2; p++) {
        const recX = logX.playings[p].records;
        const recY = logY.playings[p].records;
        for (let k = 0; k < recX.length; k++) {
          const before = outcomeOf(recX[k], logX.playings[p]);
          const after = outcomeOf(recY[k], logY.playings[p]);
          if (before.winnerId !== after.winnerId || before.points !== after.points) {
            changedOrders.push({
              seed,
              opponent: opponent.name,
              playing: p + 1,
              orderIndex: k,
              size: recX[k].size,
              ceiling: recX[k].ceiling,
              before,
              after,
            });
          }
        }
      }
    }
    perOpponent.push({
      opponent: opponent.name,
      xScore, yScore, diff: yScore - xScore, oppVsX, oppVsY,
    });
  }
  return { perOpponent, changedOrders };
}

function outcomeOf(record, playing) {
  const winnerId = record.winner < 0
    ? null
    : (record.winner === 0 ? playing.seatA : playing.seatB);
  return { winnerId, points: record.points, bids: record.bids };
}
