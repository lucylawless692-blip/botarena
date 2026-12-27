// BotArena bot interface.
//
// A bot is a plain object { id, name, blurb, bid(state) }.
//
// bid(state) is called once per order with ONLY the bot's own view
// (bids are hidden). It must return an integer bid, or null to pass.
// The engine judges validity: a bid counts only when
//   cost < bid <= ceiling   and   capacity >= size.
// Anything else (pass, non-integer, at-or-below cost, above ceiling,
// not enough capacity) cannot win the order.
//
// state fields:
//   seed           duel seed (same for both playings)
//   playing        1 or 2 (seats swap between playings)
//   orderIndex     0..29
//   ordersLeft     orders remaining including this one (30..1)
//   size           capacity units this order needs (1..5)
//   ceiling        highest acceptable bid, points (8..28)
//   cost           3 * size, points
//   capacity       own remaining capacity units (starts at 24)
//   score          own running score this playing
//   seat           'A' or 'B' — Seat A wins equal bids
//   startCapacity  24
//   costPerUnit    3
//
// Bots must be deterministic: same state in, same bid out. Seeded
// pseudo-randomness derived from state.seed is fine (see Zufall-fix).

/** Clamp a desired bid into the valid window, or pass if none exists. */
export function validBidOrPass(desired, state) {
  if (state.capacity < state.size) return null;
  const lowest = state.cost + 1;
  if (lowest > state.ceiling) return null;
  return Math.max(lowest, Math.min(state.ceiling, Math.round(desired)));
}
