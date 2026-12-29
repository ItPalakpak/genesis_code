// Tiles as areas with smooth borders, for the 2D maps: who a point belongs to, between the tiles' middles too. No DOM.
// Each tile's say falls off smoothly over the tiles next to it, and at its own middle it has more than all of them
// together (3/4 each way), so the middle of a tile always belongs to that tile's owner and clicks agree with the picture.
import { W, H } from './world.js';

// The say of the tile before, at and after a point `t` (-0.5 to 0.5) from a tile's middle: a quadratic B-spline.
const says = (t) => [(0.5 - t) ** 2 / 2, 0.75 - t * t, (0.5 + t) ** 2 / 2];
const clamp = (v, high) => Math.max(0, Math.min(high, v));

// `owner`: a number from -1 up for every tile of the map. Returns at(x, y), whole numbers at the tiles' middles:
// { owner, lead }, `lead` being how far its owner is ahead of the next one there (0 on a border, up to 1).
export function softBorders(owner) {
  const sums = new Float64Array(Math.max(...owner) + 2); // [0] is nobody (-1)
  return (x, y) => {
    sums.fill(0);
    const [cx, cy] = [clamp(Math.round(x), W - 1), clamp(Math.round(y), H - 1)];
    const across = says(x - cx),
      down = says(y - cy);
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++)
        sums[owner[clamp(cy + j - 1, H - 1) * W + clamp(cx + i - 1, W - 1)] + 1] += across[i] * down[j];
    let best = 0,
      next = -1;
    for (let k = 1; k < sums.length; k++) {
      if (sums[k] > sums[best]) [best, next] = [k, best];
      else if (next < 0 || sums[k] > sums[next]) next = k;
    }
    return { owner: best - 1, lead: next < 0 ? 1 : sums[best] - sums[next] };
  };
}
