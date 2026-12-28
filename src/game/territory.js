// Faction territory: which faction holds each tile of a realm. Each faction has a seat (home tile) and a reach;
// a tile goes to the seat it is relatively closest to, if it is within that faction's reach. Built from the realm's
// seed, so it is the same on every visit and nothing is saved.
import { hs, rng, noise, NAMES, W, H, SPAN } from './world.js';

const CANDIDATES = 40; // random tiles tried per seat; the one farthest from earlier seats wins
const MIN_REACH = 9;
const REACH_SPREAD = 6;
const BORDER_WOBBLE = 5; // tiles of noise added to distances, so borders bend instead of running straight

// Nothing lives in a sun or an erased realm, so no one can hold it.
export const claimable = (cell) => !cell.erased && cell.n !== NAMES.sun;

function placeSeats(view, r, count, w = W, h = H) {
  const seats = [];
  for (let i = 0; i < count; i++) {
    let best = null,
      bestGap = -1;
    for (let k = 0; k < CANDIDATES; k++) {
      const x = Math.floor(r() * w),
        y = Math.floor(r() * h);
      if (view && !claimable(view.g[y * W + x])) continue;
      const gap = Math.min(Infinity, ...seats.map((s) => Math.hypot(s.x - x, s.y - y)));
      if (gap > bestGap) {
        best = { x, y };
        bestGap = gap;
      }
    }
    seats.push(best || { x: Math.floor(r() * w), y: Math.floor(r() * h) });
  }
  return seats;
}

// Each faction's seat and reach (in tiles) on a map, and scoreAt(f, x, y): how far a point is from its seat, 1 being the
// end of its reach. The lowest score of 1 or less holds the point. Also between the tiles' middles, for smooth borders.
export const claims = (view) => claimsOver(view.seed, view.fac.length, view, W, H, 1);
// …on a map of w × h tiles, or on a street, where everything is `span` times as wide. `view`: whose tiles a seat must fit.
function claimsOver(name, count, view, w, h, span) {
  const seed = name + 'tr';
  const r = rng(hs(seed));
  const seats = placeSeats(view, r, count, w, h);
  const reach = seats.map(() => (MIN_REACH + r() * REACH_SPREAD) * span);
  const scoreAt = (f, x, y) => {
    const wobble = (noise(seed + f, x, y, 4 * span) - 0.5) * BORDER_WOBBLE * span;
    return (Math.hypot(seats[f].x - x, seats[f].y - y) + wobble) / reach[f];
  };
  return { seats, reach, scoreAt };
}

// owner[y * W + x] is a faction index or -1 (unclaimed); share[i] is the fraction of the map faction i holds.
export function territory(view) {
  const { seats, scoreAt } = claims(view),
    owner = new Int8Array(W * H).fill(-1),
    held = seats.map(() => 0);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!claimable(view.g[i])) continue;
      let best = -1,
        bestScore = 1;
      seats.forEach((_, f) => {
        const score = scoreAt(f, x, y);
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

// A street's territory runs over all its cells (street.js): the same rules, SPAN times as wide, worked out tile by tile
// when asked, as nobody looks at all 126,000 at once.
const streets = new WeakMap();
function streetTerritory(street) {
  if (streets.has(street)) return streets.get(street);
  const { w, h, fac } = street;
  const claimed = claimsOver(street.seed, fac.length, null, w, h, SPAN);
  const { seats, scoreAt } = claimed;
  const holder = (x, y) => {
    let best = -1,
      bestScore = 1;
    seats.forEach((s, f) => {
      if (s.x === x && s.y === y) [best, bestScore] = [f, -Infinity]; // a seat is always its own faction's
      const score = scoreAt(f, x, y);
      if (score <= bestScore) [best, bestScore] = [f, score];
    });
    return best;
  };
  const held = seats.map(() => 0);
  let asked = 0;
  for (let y = 0; y < h; y += SAMPLE)
    for (let x = 0; x < w; x += SAMPLE) {
      asked++;
      const f = holder(x, y);
      if (f >= 0) held[f]++;
    }
  const made = { claimed, seats, holder, share: held.map((n) => n / asked) };
  streets.set(street, made);
  return made;
}
const SAMPLE = 6; // tiles between the places looked at for a faction's share of a street

// Cached per map: a view's `g` is replaced when the player erases or adds a realm on it, so that is the cache key.
// On a street: of the cell in `view`, its seats in the cell's own tiles (most lie past its edges).
const cache = new WeakMap();
export function territoryOf(view) {
  let t = cache.get(view.g);
  if (!t) cache.set(view.g, (t = view.street ? cellTerritory(view) : territory(view)));
  return t;
}
function cellTerritory({ street, origin: [ox, oy] }) {
  const { seats, holder, share } = streetTerritory(street);
  const owner = Int8Array.from({ length: W * H }, (_, i) => holder(ox + (i % W), oy + Math.floor(i / W)));
  return { owner, share, seats: seats.map((s) => ({ x: s.x - ox, y: s.y - oy })) };
}
// The claims on a whole street, in street tiles (as `claims`).
export const streetClaims = (street) => streetTerritory(street).claimed;
export const streetTerritoryAt = (street, x, y) => streetTerritory(street).holder(x, y);
// Where on a street each of its factions has its seat, in street tiles.
export const seatsOf = (street) => streetTerritory(street).seats;

// Faction index holding tile (x, y) of a view, or -1; on a street the tiles run on past the cell's edges.
export function holderAt(view, x, y) {
  if (view.street && (x < 0 || y < 0 || x >= W || y >= H))
    return streetTerritory(view.street).holder(x + view.origin[0], y + view.origin[1]);
  return territoryOf(view).owner[y * W + x];
}
