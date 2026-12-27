// What a street's buildings stand on, under the ground: strips for low ones, a raft for middling ones, and piles under
// a thick cap for tall ones, whose weight and wind load the ground near the surface can't take. How deep each goes is
// this game's own choice: in real life the soil decides. Seen in the underground view.
import { W } from './world.js';

const CONCRETE = '#b3aea4';
const LOW = 3, // blocks: up to this tall, strips do
  TALL = 8; // ...and over this, piles
const DEPTH = { strip: 0.3, raft: 0.6, cap: 0.6 };
const SHALLOW = 0.4; // the deepest anything goes over a station, whose ticket halls reach up to 0.5 under the street
const WALL = 0.5; // a strip's width
const PILE = { width: 0.25, every: 1, share: 0.5, most: 7 }; // `share`: how deep, against the building's height

// The outside of a structure's foot and its height: { x0, x1, z0, z1, top }.
function footOf(cubes) {
  const foot = cubes.filter((c) => c.y < 0.01);
  const edge = (k, sign) => sign * Math.max(...foot.map((c) => sign * c[k] + c.s / 2));
  return {
    x0: edge('x', -1),
    x1: edge('x', 1),
    z0: edge('z', -1),
    z1: edge('z', 1),
    top: Math.max(...cubes.map((c) => c.y + c.s)),
  };
}

// Boxes { x, y, z, w, h, d, kind, c } like the subway's (y = bottom, from the bottom of the ground). `ground` is the
// street's level, `lift` how far each tile rises over it (or null), `dug` the tiles with a station under them
// (subway.js dugTiles): foundations stay shallow over it, and leave its stairs open.
export function foundationBoxes(structures, { ground, lift = null, dug = new Map() }) {
  const boxes = [];
  for (const { rect, cubes } of structures) {
    const { x0, x1, z0, z1, top } = footOf(cubes);
    const level = ground + (lift?.[rect.y * W + rect.x] ?? 0);
    const put = (a0, a1, b0, b1, from, to) =>
      boxes.push({
        x: (a0 + a1) / 2,
        z: (b0 + b1) / 2,
        y: level - to,
        w: a1 - a0,
        d: b1 - b0,
        h: to - from,
        kind: 'concrete',
        c: CONCRETE,
      });
    const isDug = (a0, a1, b0, b1, toStreet = false) => {
      for (let z = Math.floor(b0); z < b1; z++)
        for (let x = Math.floor(a0); x < a1; x++) {
          const i = z * W + x;
          if (toStreet ? dug.get(i) : dug.has(i)) return true;
        }
      return false;
    };
    // a slab `depth` deep, in pieces round any stairs that come up through it
    const lay = (a0, a1, b0, b1, depth) => {
      const isWhole = !isDug(a0, a1, b0, b1, true);
      if (isWhole) return put(a0, a1, b0, b1, 0, depth);
      for (let z = Math.floor(b0); z < b1; z++)
        for (let x = Math.floor(a0); x < a1; x++)
          if (!dug.get(z * W + x))
            put(Math.max(a0, x), Math.min(a1, x + 1), Math.max(b0, z), Math.min(b1, z + 1), 0, depth);
    };
    if (top <= LOW && Math.min(x1 - x0, z1 - z0) > 2 * WALL) {
      lay(x0, x1, z0, z0 + WALL, DEPTH.strip);
      lay(x0, x1, z1 - WALL, z1, DEPTH.strip);
      lay(x0, x0 + WALL, z0 + WALL, z1 - WALL, DEPTH.strip);
      lay(x1 - WALL, x1, z0 + WALL, z1 - WALL, DEPTH.strip);
      continue;
    }
    const raft = top <= LOW ? DEPTH.strip : top <= TALL ? DEPTH.raft : DEPTH.cap;
    const depth = isDug(x0, x1, z0, z1) ? Math.min(raft, SHALLOW) : raft;
    lay(x0, x1, z0, z1, depth); // over a station it bridges from side to side
    if (top <= TALL) continue;
    const end = depth + Math.min(PILE.most, top * PILE.share);
    const rowsOf = (from, to) => {
      const count = Math.max(2, Math.round((to - from) / PILE.every) + 1);
      const gap = (to - from - PILE.width) / (count - 1);
      return Array.from({ length: count }, (_, i) => from + i * gap);
    };
    for (const x of rowsOf(x0, x1))
      for (const z of rowsOf(z0, z1))
        if (!isDug(x, x + PILE.width, z, z + PILE.width))
          put(x, x + PILE.width, z, z + PILE.width, depth, end);
  }
  return boxes;
}
