// Faction territory: which faction holds each tile of a realm. Each faction has a seat (home tile) and a reach;
// a tile goes to the seat it is relatively closest to, if it is within that faction's reach. Built from the realm's
// seed, so it is the same on every visit and nothing is saved.
import { hs, rng, noise, NAMES, W, H } from './world.js';

const CANDIDATES = 40; // random tiles tried per seat; the one farthest from earlier seats wins
const MIN_REACH = 9;
const REACH_SPREAD = 6;
const BORDER_WOBBLE = 5; // tiles of noise added to distances, so borders bend instead of running straight

// Nothing lives in a sun or an erased realm, so no one can hold it.
export const claimable = (cell) => !cell.erased && cell.n !== NAMES.sun;

function placeSeats(view, r, count) {
  const seats = [];
  for (let i = 0; i < count; i++) {
    let best = null,
      bestGap = -1;
    for (let k = 0; k < CANDIDATES; k++) {
      const x = Math.floor(r() * W),
        y = Math.floor(r() * H);
      if (!claimable(view.g[y * W + x])) continue;
      const gap = Math.min(Infinity, ...seats.map((s) => Math.hypot(s.x - x, s.y - y)));
      if (gap > bestGap) {
        best = { x, y };
        bestGap = gap;
      }
    }
    seats.push(best || { x: Math.floor(r() * W), y: Math.floor(r() * H) });
  }
  return seats;
}

// owner[y * W + x] is a faction index or -1 (unclaimed); share[i] is the fraction of the map faction i holds.
export function territory(view) {
  const seed = view.seed + 'tr',
    r = rng(hs(seed)),
    seats = placeSeats(view, r, view.fac.length),
    reach = seats.map(() => MIN_REACH + r() * REACH_SPREAD),
    owner = new Int8Array(W * H).fill(-1),
    held = seats.map(() => 0);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!claimable(view.g[i])) continue;
      let best = -1,
        bestScore = 1;
      seats.forEach((s, f) => {
        const wobble = (noise(seed + f, x, y, 4) - 0.5) * BORDER_WOBBLE;
        const score = (Math.hypot(s.x - x, s.y - y) + wobble) / reach[f];
        if (score <= bestScore) {
          best = f;
          bestScore = score;
        }
      });
      owner[i] = best;
      if (best >= 0) held[best]++;
    }
  // A seat is always held by its own faction, even when a neighbour's wobble reached it first.
  seats.forEach((s, f) => {
    const i = s.y * W + s.x;
    if (!claimable(view.g[i]) || owner[i] === f) return;
    if (owner[i] >= 0) held[owner[i]]--;
    owner[i] = f;
    held[f]++;
  });
  return { owner, seats, share: held.map((n) => n / (W * H)) };
}

// Cached per map: a view's `g` is replaced when the player erases or adds a realm on it, so that is the cache key.
const cache = new WeakMap();
export function territoryOf(view) {
  let t = cache.get(view.g);
  if (!t) cache.set(view.g, (t = territory(view)));
  return t;
}

// Faction index holding tile (x, y), or -1.
export const holderAt = (view, x, y) => territoryOf(view).owner[y * W + x];
