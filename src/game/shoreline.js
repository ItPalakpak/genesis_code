// The sea's edge for the 2D map, whose tiles are flat: every side of a sea tile that meets land, how much of a beach the tide has
// left bare, and where the ripples glint. No DOM. `cellAt(x, y)`: a tile, or undefined where none is made yet.
import { W, H, NAMES, hs } from './world.js';
import { isTidal } from './tide.js';
import { waterlineAt } from './streetTerrain.js';
import { openness } from './waves.js';

const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // prettier-ignore
const OUT = 2; // tiles from the shore that breakers are followed
const ONE_IN = 9; // water tiles with a glint
const FROM_OPEN = 0.4; // how open the sea must be for its waves to break (three/waves.js has the same)

const isWater = (cell) => cell?.n === NAMES.water;

// The shores of a w × h block of tiles: [{ x, y, dx, dy, isSand, out }], (dx, dy) pointing from the sea tile (x, y) to the land;
// `out`: how many tiles of open sea lie before it, OUT at most, and none in a corner between two
// shores, where breakers would cross.
export function shoresOf(cellAt, w = W, h = H) {
  const shores = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const cell = cellAt(x, y);
      if (openness(cell) < FROM_OPEN) continue;
      const landwards = SIDES.filter(([dx, dy]) => {
        const next = cellAt(x + dx, y + dy);
        return next && !isWater(next);
      });
      for (const [dx, dy] of landwards) {
        const land = cellAt(x + dx, y + dy);
        let out = landwards.length > 1 ? 0 : 1;
        while (out && out < OUT && isWater(cellAt(x - dx * out, y - dy * out))) out++;
        shores.push({ x, y, dx, dy, isSand: isBeach(land) && isTidal(cell), out });
      }
    }
  return shores;
}
const isBeach = (cell) => cell?.n === NAMES.sand && !cell.tex;

// Whether the tide has left the middle of a sea tile dry, so that someone there stands on sand.
export const isBared = (cellAt, x, y, tide) =>
  waterlineAt(tide) >= 0.5 &&
  isTidal(cellAt(x, y)) &&
  SIDES.some(([dx, dy]) => isBeach(cellAt(x + dx, y + dy)));

// The line where a value given at the corners of a w × h block of tiles is `level`, tile by tile, as [x0, y0, x1, y1] each.
export function contour(valueAt, level, w = W, h = H) {
  const lines = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const round = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]]; // prettier-ignore
      const values = round.map(([i, j]) => valueAt(i, j) - level);
      const cuts = [];
      for (let k = 0; k < 4; k++) {
        const [a, b] = [values[k], values[(k + 1) % 4]];
        if (a < 0 === b < 0) continue;
        const [[ax, ay], [bx, by]] = [round[k], round[(k + 1) % 4]];
        cuts.push([ax + ((bx - ax) * a) / (a - b), ay + ((by - ay) * a) / (a - b)]);
      }
      for (let k = 0; k + 1 < cuts.length; k += 2) lines.push([...cuts[k], ...cuts[k + 1]]);
    }
  return lines;
}

// Where ripples catch the light: [{ x, y, beat }], a spot each and when in its turn (0 to 1) it shows.
export function glintsOf(cellAt, seed, w = W, h = H) {
  const glints = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const cell = cellAt(x, y);
      if (!isWater(cell) || cell.liquid === 'ice') continue;
      const n = hs(`${seed}:glint${x},${y}`);
      if (n % ONE_IN) continue;
      glints.push({ x: x + 0.1 + ((n >>> 4) % 50) / 100, y: y + 0.1 + ((n >>> 10) % 80) / 100, beat: ((n >>> 17) % 100) / 100 }); // prettier-ignore
    }
  return glints;
}
