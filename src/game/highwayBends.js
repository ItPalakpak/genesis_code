// Long bends of a highway in open country (highways.js): now and then it leaves its line in a wide curve, runs on beside it for a
// while and comes back in another. Every highway is cut into slots, the same from every street of the planet, with at most
// one bend in each, so streets agree on them. Planet-wide tiles; gx may run on past the planet's width. No Three.js, tested.
import { rng, hs } from './world.js';

// Per way a highway runs: `slot`, how long one is (a divisor of the planet's width for 'ew'), and how long a bend's two curves and the straight
// between them are, and how far aside it goes. A curve must be shorter than the land round the player on which traffic
// runs (5 × 5 cells), or its cars would have nowhere to come from.
export const BENDS = {
  ns: { slot: 300, curve: [64, 88], straight: [45, 80], aside: [18, 28] },
  ew: { slot: 320, curve: [78, 104], straight: [45, 80], aside: [24, 38] },
};
const SHARE = 0.75; // of the slots, where there is room
const TRIES = 24; // places in a slot looked at
const EDGE = 35; // tiles between a bend and the end of its slot, so two bends never crowd each other
const STEP = 0.5; // tiles between a curve's points

// A curve from one line over to another, `from` and `to` across at `start` and `end` along: level at both ends.
function curve(ns, start, end, from, to, h) {
  const long = end - start;
  const n = Math.ceil(long / STEP);
  return Array.from({ length: n + 1 }, (_, i) => {
    const k = i / n;
    const across = from + ((to - from) * (1 - Math.cos(Math.PI * k))) / 2;
    const slope = ((to - from) * Math.PI * Math.sin(Math.PI * k)) / (2 * long);
    const along = start + long * k;
    const [tx, ty] = ns ? [slope, 1] : [1, slope];
    const size = Math.hypot(tx, ty);
    return { gx: ns ? across : along, gy: ns ? along : across, h, rx: -ty / size, ry: tx / size };
  });
}
function straight(ns, start, end, across, h) {
  const n = Math.ceil(end - start);
  const [rx, ry] = ns ? [-1, 0] : [0, 1]; // the driver's right, driving south or east
  return Array.from({ length: n + 1 }, (_, i) => {
    const along = start + ((end - start) * i) / n;
    return { gx: ns ? across : along, gy: ns ? along : across, h, rx, ry };
  });
}

// The bend in the slot that begins at `at` along the highway on `axis` at `centre`, or null: { start, end, pieces } as wayRound
// (highwayDetours.js) gives them. `seed`: the slot's own. `isOpen(point, straightOn)`: whether the land is open country there: it picks the
// place, so it must say the same from every street. `isFree(point, straightOn)`: whether anything built is in the way, which
// streets may see differently: then there is no bend, rather than one somewhere else.
export function bendIn({ axis, centre, at, level, seed, isOpen, isFree }) {
  const r = rng(hs(seed));
  if (r() >= SHARE) return null;
  const ns = axis === 'ns';
  const size = BENDS[axis];
  const pick = ([least, most]) => Math.round(least + r() * (most - least));
  const forward = ns ? [0, 1] : [1, 0];
  for (let n = 0; n < TRIES; n++) {
    const [out, back, along] = [pick(size.curve), pick(size.curve), pick(size.straight)];
    const aside = centre + pick(size.aside) * (r() < 0.5 ? 1 : -1);
    const room = size.slot - 2 * EDGE - out - back - along;
    const roll = r();
    if (room < 0) continue;
    const start = at + EDGE + Math.round(room * roll);
    const [a, b, end] = [start + out, start + out + along, start + out + along + back];
    const piece = (kind, samples) => ({ kind, u: forward, v: forward, samples });
    const pieces = [
      piece('curve', curve(ns, start, a, centre, aside, level)),
      piece('straight', straight(ns, a, b, aside, level)),
      piece('curve', curve(ns, b, end, aside, centre, level)),
    ];
    const all = (check) =>
      pieces.every(({ kind, samples }) => samples.every((p, i) => i % 2 || check(p, kind === 'straight')));
    if (all(isOpen)) return all(isFree) ? { start, end, pieces } : null;
  }
  return null;
}
