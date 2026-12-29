// Which of a planet's water is the sea and which only a lake: the planet's map shows both as ocean tiles. The sea is the widest
// body of water that hangs together round the globe, and any other at least SEA_SHARE as wide; the rest are lakes with land all
// round. Goes by the planet's own map, so every street says the same. No DOM; nothing here is saved.
import { W, H, NAMES, planetMap, sourceTile } from './world.js';
import { planetTypeOfSeed, floodedKind } from './planetKinds.js';

const SEA_SHARE = 0.5;

// The bodies of water of a map (W × H tiles, wrapping east-west): lists of tile numbers, joined side by side.
export function watersOf(isWater) {
  const seen = new Set();
  const bodies = [];
  for (let first = 0; first < W * H; first++) {
    if (!isWater(first) || seen.has(first)) continue;
    seen.add(first);
    const body = [first];
    for (const tile of body) {
      const [x, y] = [tile % W, Math.floor(tile / W)];
      const beside = [y * W + ((x + 1) % W), y * W + ((x + W - 1) % W)];
      if (y > 0) beside.push(tile - W);
      if (y < H - 1) beside.push(tile + W);
      for (const next of beside)
        if (isWater(next) && !seen.has(next)) {
          seen.add(next);
          body.push(next);
        }
    }
    bodies.push(body);
  }
  return bodies;
}

const seas = new Map(); // a window's base → the map tiles that are sea
function seaTiles(base) {
  if (!seas.has(base)) {
    const type = planetTypeOfSeed(base);
    const map = planetMap(base);
    const bodies = watersOf((i) => (map[i].made ? map[i].n : floodedKind(type, map[i].n)) === NAMES.ocean);
    const widest = Math.max(0, ...bodies.map((b) => b.length));
    seas.set(base, new Set(bodies.filter((b) => b.length >= widest * SEA_SHARE).flat()));
  }
  return seas.get(base);
}

// Whether the water of cell i of a window's land map belongs to the sea (not to a lake).
export const isOpenSea = (base, i) => seaTiles(base).has(sourceTile(base, i));
