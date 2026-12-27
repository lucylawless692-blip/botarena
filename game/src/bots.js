// Built-in BotArena bots. All deterministic; all follow bot-interface.js.
import { mulberry32 } from './duel-engine.js';
import { validBidOrPass } from './bot-interface.js';

// Sprint: bids just above cost to win volume. Thin margin, many orders,
// until capacity runs dry.
export const sprint = {
  id: 'sprint',
  name: 'Sprint',
  blurb: 'Bids just above cost to win volume. Earns a little, very often.',
  bid(state) {
    return validBidOrPass(state.cost + 1, state);
  },
};

// Marge: bids near the ceiling for margin and passes thin orders where
// the ceiling barely clears cost. Wins rarely, earns a lot when she does.
export const marge = {
  id: 'marge',
  name: 'Marge',
  blurb: 'Bids near the ceiling for margin; passes thin orders.',
  bid(state) {
    const margin = state.ceiling - state.cost;
    if (margin < 6) return null;
    return validBidOrPass(state.ceiling - 1, state);
  },
};

// Taktik (v1): adapts to capacity and orders left. When capacity is
// plentiful relative to remaining orders it shades bids down to win;
// when capacity is scarce it demands more margin per unit.
export const taktikV1 = {
  id: 'taktik-v1',
  name: 'Taktik v1',
  blurb: 'Capacity-aware: shades bids by remaining capacity per order left.',
  bid(state) {
    if (state.capacity < state.size) return null;
    const capacityPerOrder = state.capacity / state.ordersLeft;
    const margin = state.ceiling - state.cost;
    if (margin <= 0) return null;
    // scarcity 0 (plenty) .. 1 (starving)
    const scarcity = Math.max(0, Math.min(1, 1 - capacityPerOrder / 2.4));
    const share = 0.15 + 0.55 * scarcity;
    return validBidOrPass(state.cost + Math.max(1, Math.round(margin * share)), state);
  },
};

// Taktik v2: v1 plus three improvements —
//  1. value filter: passes orders whose margin per capacity unit is poor
//     while capacity is still scarce (saves units for richer orders);
//  2. endgame spend-down: with few orders left and capacity to burn,
//     bids the minimum to convert leftover capacity into points;
//  3. seat awareness: in Seat B it bids one point under its v1 price
//     on fat margins, because equal bids lose to Seat A.
export const taktikV2 = {
  id: 'taktik-v2',
  name: 'Taktik v2',
  blurb: 'Taktik v1 + value filter, endgame spend-down, Seat-B tie shading.',
  bid(state) {
    if (state.capacity < state.size) return null;
    const margin = state.ceiling - state.cost;
    if (margin <= 0) return null;
    const capacityPerOrder = state.capacity / state.ordersLeft;
    const marginPerUnit = margin / state.size;
    // Endgame: capacity will otherwise expire unused — take anything.
    if (state.ordersLeft <= 4 && state.capacity >= state.size) {
      return validBidOrPass(state.cost + 1, state);
    }
    // Value filter while capacity is scarce.
    if (capacityPerOrder < 1.2 && marginPerUnit < 1.6 && state.ordersLeft > 8) {
      return null;
    }
    const scarcity = Math.max(0, Math.min(1, 1 - capacityPerOrder / 2.4));
    const share = 0.12 + 0.5 * scarcity;
    let desired = state.cost + Math.max(1, Math.round(margin * share));
    if (state.seat === 'B' && margin >= 8) desired -= 1;
    return validBidOrPass(desired, state);
  },
};

// Zufall-fix: seeded pseudo-random valid bids. The stream derives from
// the duel seed, playing and order index, so replays are identical.
export const zufallFix = {
  id: 'zufall-fix',
  name: 'Zufall-fix',
  blurb: 'Seeded pseudo-random valid bids — same seed, same chaos.',
  bid(state) {
    if (state.capacity < state.size) return null;
    const rand = mulberry32(
      (state.seed ^ Math.imul(state.playing, 0x9e3779b9) ^ Math.imul(state.orderIndex + 1, 0x85ebca6b)) >>> 0,
    );
    const roll = rand();
    if (roll < 0.12) return null; // occasional pass
    const lowest = state.cost + 1;
    if (lowest > state.ceiling) return null;
    return lowest + Math.floor(rand() * (state.ceiling - lowest + 1));
  },
};

export const BOTS = [sprint, marge, taktikV1, taktikV2, zufallFix];

export function botById(id) {
  return BOTS.find((b) => b.id === id) || BOTS[0];
}
