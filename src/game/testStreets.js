// Test helper (no tests of its own): pick a street by the roads through it. Road blocks are 16, 32 or 64 tiles at
// random (world.js), so a 40 × 26 street often has no road at all; tests ask for "the street that road i across and
// road j down run through" instead of hard-coding street keys. Negative road numbers count back from road 0.
import { W, H, NAMES, cityStreetAt, gen, roadStart, streetFrame } from './world.js';

export const streetThrough = (i, j, base = 'road/planet') =>
  `${base}/${Math.floor((roadStart(i, 'x') + 1) / W)},${Math.floor((roadStart(j, 'y') + 1) / H)}`;

// The street just south of `key` (same column of streets).
export const southOf = (key) => key.replace(/,(\d+)$/, (_, y) => ',' + (Number(y) + 1));

// How many of the 5 × 5 streets round street (x, y) of planet `base` are in a city of a Type III civilization.
export const townsRound = (base, x, y, civ = 3) =>
  [-2, -1, 0, 1, 2].flatMap((j) => [-2, -1, 0, 1, 2].map((i) => cityStreetAt(base, (x + i) * W, (y + j) * H, civ)))
    .filter(Boolean).length; // prettier-ignore

// The traffic area of a street (traffic.js regionOf), of plain generated ground, or of open ground where `isBare`.
export function areaRound(base, x, y, isBare = false) {
  const cols = 5 * W;
  const g = new Array(cols * 5 * H).fill({ n: NAMES.grass });
  if (!isBare)
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 5; i++)
        gen(0, `${base}/${(x + i - 2 + W) % W},${y + j - 2}`).forEach((cell, k) => {
          g[(j * H + Math.floor(k / W)) * cols + i * W + (k % W)] = cell;
        });
  const f = streetFrame(`${base}/${x},${y}`);
  return { cols, g, frame: { ...f, gx0: f.gx0 - 2 * W, gy0: f.gy0 - 2 * H }, origin: [2 * W, 2 * H] };
}
