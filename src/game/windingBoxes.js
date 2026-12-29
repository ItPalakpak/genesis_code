// What a winding road (countryRoads.js) looks like: short strips of asphalt turned along the curve, a white line along either edge, a dashed line
// between lanes and a double yellow one down the middle of four. Boxes like those of roads.js, for the 3D views and the 2D maps alike.
import { H, NAMES, W, streetFrame, windingRoads } from './world.js';

const ASPHALT = [NAMES.road, '#4a4a52'];
const WHITE = ['plain', '#f2f2ee'];
const YELLOW = ['plain', '#e8b030'];
const TOP = 0.02; // the asphalt over the lawn, 6 cm
const PAINT = 0.004;
const LINE = 0.04;
const EDGE = 0.12; // tiles from the road's edge to its line
const LAP = 0.14; // tiles a strip reaches over the next, or the bend's outer side would gape
const DASHES = [-0.25, 0.25]; // two to a tile, as on straight roads
const DASH = 0.3;

// The boxes of the winding roads on a cell; `isPainted` false: the asphalt alone, `rise` blocks high (from afar less would flicker);
// `past`: tiles past the cell's edges from where they are listed too, for a picture that ends there.
export function windingBoxes(g, seed, { isPainted = true, rise = TOP, past = 0 } = {}) {
  if (!g.some((cell) => cell.winding)) return [];
  const { base, gx0, gy0 } = streetFrame(seed);
  const out = [];
  const clamp = (v, size) => Math.min(size - 1, Math.max(0, Math.floor(v)));
  for (const { points, width } of windingRoads(base, gx0 - past, gy0 - past, W + 2 * past, H + 2 * past)) {
    const isBy = ([x, y]) => x > gx0 - 2 && y > gy0 - 2 && x < gx0 + W + 2 && y < gy0 + H + 2;
    const isThere = points.some((p) => isBy(p) && g[clamp(p[1] - gy0, H) * W + clamp(p[0] - gx0, W)].winding);
    if (!isThere) continue; // it is cut (countryLand.js), or passes by
    for (let k = 1; k < points.length; k++) {
      const [a, b] = [points[k - 1], points[k]];
      const [x, z] = [(a[0] + b[0]) / 2 - gx0, (a[1] + b[1]) / 2 - gy0];
      if (x < -past || z < -past || x >= W + past || z >= H + past) continue;
      const [long, yaw] = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.atan2(b[1] - a[1], b[0] - a[0])];
      const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
      const put = ([mat, c], along, off, w, d, y, h) =>
        out.push({ x: x + cos * along - sin * off, z: z + sin * along + cos * off, y, w, h, d, yaw, mat, c });
      put(ASPHALT, 0, 0, long + LAP, width, 0, rise);
      if (!isPainted) continue;
      const line = (paint, off) => put(paint, 0, off, long + LAP / 2, LINE, rise, PAINT);
      const dashes = (off) => DASHES.forEach((at) => put(WHITE, at * long, off, DASH, LINE, rise, PAINT));
      for (const side of [-1, 1]) line(WHITE, side * (width / 2 - EDGE));
      if (width === 2) dashes(0);
      else {
        for (const side of [-1, 1]) line(YELLOW, side * LINE);
        for (const side of [-1, 1]) dashes(side);
      }
    }
  }
  return out;
}
