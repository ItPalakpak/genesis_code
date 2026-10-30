// Test helper (no tests of its own): pick a street by the roads through it. Road blocks are 16, 32 or 64 tiles at
// random (world.js), so a 40 × 26 street often has no road at all; tests ask for "the street that road i across and
// road j down run through" instead of hard-coding street keys. Negative road numbers count back from road 0.
import { W, H, roadStart } from './world.js';

export const streetThrough = (i, j, base = 'road/planet') =>
  `${base}/${Math.floor((roadStart(i, 'x') + 1) / W)},${Math.floor((roadStart(j, 'y') + 1) / H)}`;

// The street just south of `key` (same column of streets).
export const southOf = (key) => key.replace(/,(\d+)$/, (_, y) => ',' + (Number(y) + 1));
