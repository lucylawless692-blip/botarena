// BotArena duel engine: the exact, deterministic rules of the arena.
//
// A duel is 30 delivery orders generated from a seed. Each order has a size
// (1-5 capacity units) and a price ceiling (8-28 points). Each bot starts a
// playing with 24 capacity units; fulfilling an order costs 3 points per
// capacity unit. On every order both bots submit one hidden integer bid (or
// pass). A bid is valid only when it is strictly above cost, at or below the
// ceiling, and the bot still holds enough capacity. The lowest valid bid
// wins; equal bids go to Seat A (fixed seat priority). The winner spends the
// capacity and earns bid - cost points. The same 30 orders are then played
// again with the bots swapped between seats, so tie priority flips. Higher
// total score across both playings wins the duel; equal totals are a draw.
//
// Same seed + same bots = identical duel log, every time. The log carries a
// short FNV-1a hash of its canonical JSON so a replay can be verified.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const MIN_SIZE = 1;
export const MAX_SIZE = 5;
export const MIN_CEILING = 8;
export const MAX_CEILING = 28;

/** mulberry32: tiny deterministic PRNG, identical in every JS engine. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 orders of a duel, derived only from the seed. */
export function generateOrders(seed) {
  const rand = mulberry32(seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = MIN_SIZE + Math.floor(rand() * (MAX_SIZE - MIN_SIZE + 1));
    const ceiling = MIN_CEILING + Math.floor(rand() * (MAX_CEILING - MIN_CEILING + 1));
    orders.push({ index: i, size, ceiling, cost: COST_PER_UNIT * size });
  }
  return orders;
}

/**
 * Why a bid counts or not. Returns 'valid', 'pass', 'at-or-below-cost',
 * 'above-ceiling' or 'no-capacity'.
 */
export function bidVerdict(bid, order, capacity) {
  if (bid === null || bid === undefined) return 'pass';
  if (!Number.isInteger(bid)) return 'pass';
  if (capacity < order.size) return 'no-capacity';
  if (bid <= order.cost) return 'at-or-below-cost';
  if (bid > order.ceiling) return 'above-ceiling';
  return 'valid';
}

/**
 * One playing of the 30 orders: seatA and seatB are bot objects
 * { id, name, bid(state) }. Bots see only their own state (hidden bids).
 * Returns per-order records plus final capacity/score per seat.
 */
export function playPlaying(orders, seatA, seatB, seed, playing) {
  const seats = [
    { bot: seatA, capacity: START_CAPACITY, score: 0 },
    { bot: seatB, capacity: START_CAPACITY, score: 0 },
  ];
  const records = [];
  for (const order of orders) {
    const bids = seats.map((seat, seatIndex) => {
      const state = {
        seed,
        playing,
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        capacity: seat.capacity,
        score: seat.score,
        seat: seatIndex === 0 ? 'A' : 'B',
        startCapacity: START_CAPACITY,
        costPerUnit: COST_PER_UNIT,
      };
      const raw = seat.bot.bid(state);
      return Number.isInteger(raw) ? raw : null;
    });
    const verdicts = bids.map((bid, i) => bidVerdict(bid, order, seats[i].capacity));
    const valid = verdicts.map((v) => v === 'valid');
    let winner = -1;
    let reason = 'no-valid-bid';
    if (valid[0] && valid[1]) {
      if (bids[0] < bids[1]) { winner = 0; reason = 'lower-bid'; }
      else if (bids[1] < bids[0]) { winner = 1; reason = 'lower-bid'; }
      else { winner = 0; reason = 'tie-seat-a'; }
    } else if (valid[0]) { winner = 0; reason = 'only-valid-bid'; }
    else if (valid[1]) { winner = 1; reason = 'only-valid-bid'; }
    let points = 0;
    if (winner >= 0) {
      points = bids[winner] - order.cost;
      seats[winner].capacity -= order.size;
      seats[winner].score += points;
    }
    records.push({
      playing,
      orderIndex: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      bids,
      verdicts,
      winner,
      reason,
      points,
      capacityAfter: [seats[0].capacity, seats[1].capacity],
      scoreAfter: [seats[0].score, seats[1].score],
    });
  }
  return {
    records,
    capacity: [seats[0].capacity, seats[1].capacity],
    score: [seats[0].score, seats[1].score],
  };
}

/**
 * A full duel: botX vs botY over the seed's 30 orders, played twice with
 * seats swapped. Playing 1: X in Seat A, Y in Seat B. Playing 2: Y in
 * Seat A, X in Seat B (tie priority flips). Totals decide the duel.
 */
export function runDuel(seed, botX, botY) {
  const orders = generateOrders(seed);
  const first = playPlaying(orders, botX, botY, seed, 1);
  const second = playPlaying(orders, botY, botX, seed, 2);
  const totals = {
    [botX.id]: first.score[0] + second.score[1],
    [botY.id]: first.score[1] + second.score[0],
  };
  const winnerId = totals[botX.id] === totals[botY.id]
    ? null
    : (totals[botX.id] > totals[botY.id] ? botX.id : botY.id);
  const log = {
    format: 'botarena-duel-log/v1',
    seed,
    bots: [
      { id: botX.id, name: botX.name },
      { id: botY.id, name: botY.name },
    ],
    rules: {
      orders: ORDERS_PER_DUEL,
      startCapacity: START_CAPACITY,
      costPerUnit: COST_PER_UNIT,
      tiePriority: 'seat-a',
      playings: 2,
      seatsSwapped: true,
    },
    orders: orders.map((o) => ({ size: o.size, ceiling: o.ceiling, cost: o.cost })),
    playings: [
      { playing: 1, seatA: botX.id, seatB: botY.id, records: first.records, score: first.score, capacity: first.capacity },
      { playing: 2, seatA: botY.id, seatB: botX.id, records: second.records, score: second.score, capacity: second.capacity },
    ],
    totals,
    winnerId,
  };
  log.hash = hashLog(log);
  return log;
}

/** Canonical JSON: stable key order, hash field excluded. */
export function canonicalLogJson(log) {
  const { hash, ...rest } = log;
  return JSON.stringify(rest);
}

/** FNV-1a 32-bit hash of the canonical log, as 8 hex characters. */
export function hashLog(log) {
  const text = canonicalLogJson(log);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Human explanation of one order record, for Arena and Replay. */
export function explainRecord(record, seatNames) {
  const [a, b] = seatNames;
  const verdictText = (v, bid) => {
    switch (v) {
      case 'valid': return `bid ${bid} (valid)`;
      case 'pass': return 'passed';
      case 'at-or-below-cost': return `bid ${bid} — invalid, at or below cost ${record.cost}`;
      case 'above-ceiling': return `bid ${bid} — invalid, above ceiling ${record.ceiling}`;
      case 'no-capacity': return `bid ${bid} — invalid, not enough capacity for size ${record.size}`;
      default: return v;
    }
  };
  const head = `${a}: ${verdictText(record.verdicts[0], record.bids[0])}. ${b}: ${verdictText(record.verdicts[1], record.bids[1])}.`;
  if (record.winner < 0) return `${head} No valid bid — order goes to nobody.`;
  const winnerName = seatNames[record.winner];
  const why = {
    'lower-bid': 'lowest valid bid wins',
    'tie-seat-a': 'equal bids — Seat A wins ties (fixed seat priority)',
    'only-valid-bid': 'only valid bid',
  }[record.reason] || record.reason;
  return `${head} ${winnerName} wins (${why}), earns ${record.points} points, spends ${record.size} capacity.`;
}
