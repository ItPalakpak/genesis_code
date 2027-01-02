// The roads on a mountain as real roads look, for the smooth 3D view: smooth curves that rise and fall smoothly, not
// tiles in a staircase. A climb (mountainRoutes.js) is drawn along a curve through its tiles' middles, rounded at every
// bend, at the height its tiles give (so it rides the smooth ground laid under it); a town's level foot road round a
// mountain runs along the mountain's own winding foot (the middle of the foot band, mountains.js `inside`), asphalt
// painted as a country road (windingBoxes.js); on a natural planet a climb is a dirt trail, as its other trails are.
// Boxes { x, y, z, w, h, d, yaw, pitch, mat, c } in the street's tiles, y their bottom above the ground, as roads.js.
import { W, NAMES, streetFrame } from './world.js';
import { insideMountain, FOOT } from './mountains.js';
import { rangeAt } from './mountainRoutes.js';

const ASPHALT = [NAMES.road, '#4a4a52'];
const DIRT = ['plain', '#8a7350']; // as streetLook.js TRAIL
const WHITE = ['plain', '#f2f2ee'];
const RISE = 0.05; // blocks the road's top lies over the ground under it
const THICK = 0.4; // blocks: deep enough that the smooth ground never shows through on a bend
const PAINT = 0.004;
const LINE = 0.04;
const EDGE = 0.12; // tiles from the road's edge to its line
const LAP = 0.1; // tiles a strip reaches over the next
const DASH = 0.6; // tiles of dash, then of gap
const WIDTH = { asphalt: 2, climb: 0.9 }; // tiles: a foot road's two lanes; a climb, one lane on its own tiles (streetTerrain.js ROAD_STRIP)
const SMOOTHING = 2; // rounds of corner cutting
const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
const PLANET_W = W * W;
const near = (v, to) => ((((v - to) % PLANET_W) + PLANET_W * 1.5) % PLANET_W) - PLANET_W / 2 + to; // v, round the globe, near `to`

// Corner cutting (Chaikin): each round turns every bend into two gentler ones; the ends stay where they are.
export function smoothLine(points, rounds = SMOOTHING) {
  let line = points;
  for (let r = 0; r < rounds && line.length > 2; r++) {
    const next = [line[0]];
    for (let k = 0; k < line.length - 1; k++) {
      const [a, b] = [line[k], line[k + 1]];
      next.push(
        a.map((v, i) => 0.75 * v + 0.25 * b[i]),
        a.map((v, i) => 0.25 * v + 0.75 * b[i]),
      );
    }
    next.push(line.at(-1));
    line = next;
  }
  return line;
}

// The line of a climb: [gx, gy, h] from where it leaves the foot road, through its tiles' middles (h the height of its
// surface there, mountainRoutes.js), rounded.
export function climbLine(tiles) {
  const at = (t) => (t.into === t.out ? (t.from + t.to) / 2 : t.from);
  const first = tiles[0];
  const [dx, dy] = DIRS[first.into];
  const points = [[first.gx + 0.5 - dx / 2, first.gy + 0.5 - dy / 2, first.from]];
  for (const t of tiles) points.push([near(t.gx + 0.5, first.gx), t.gy + 0.5, at(t)]);
  return smoothLine(points);
}

// The climbs whose tiles come into the street or next to it.
function climbsNear(frame, rows) {
  const { base, gx0, gy0 } = frame;
  const ranges = new Set();
  for (const y of [-1, 0, rows - 1, rows])
    for (const x of [-1, 0, W - 1, W]) {
      const range = rangeAt(base, gx0 + x, gy0 + y);
      if (range) ranges.add(range);
    }
  const isNear = (t) => {
    const x = near(t.gx, gx0 + W / 2) - gx0;
    return x >= -2 && x < W + 2 && t.gy - gy0 >= -2 && t.gy - gy0 < rows + 2;
  };
  return [...ranges].flatMap((r) => r.laid().climbs).filter((c) => c.tiles.some(isNear));
}

// Boxes along `line` ([gx, gy, h]) for the pieces whose middle lies in the street: the road (`[mat, c]`, `width` tiles
// wide) and, `painted`, a white line along either edge and a dashed one down the middle.
function along(line, frame, rows, [mat, c], width, painted, out) {
  const { gx0, gy0 } = frame;
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1], line[k]];
    const [mx, mz] = [near((a[0] + b[0]) / 2, gx0 + W / 2) - gx0, (a[1] + b[1]) / 2 - gy0];
    if (mx < 0 || mz < 0 || mx >= W || mz >= rows) continue;
    const [long, rise] = [Math.hypot(b[0] - a[0], b[1] - a[1]), b[2] - a[2]];
    if (long < 1e-6) continue;
    const yaw = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const pitch = Math.atan2(rise, long);
    const top = (a[2] + b[2]) / 2 + RISE;
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    const w = Math.hypot(long, rise);
    const put = ([m, colour], at, off, length, d, y, h) =>
      out.push({
        x: mx + cos * at - sin * off,
        z: mz + sin * at + cos * off,
        y,
        w: length,
        h,
        d,
        yaw,
        pitch,
        mat: m,
        c: colour,
      });
    put([mat, c], 0, 0, w + LAP, width, top - THICK, THICK);
    if (!painted) continue;
    for (const side of [-1, 1]) put(WHITE, 0, side * (width / 2 - EDGE), w + LAP / 2, LINE, top, PAINT);
    // dashed, by where on the planet the piece lies, so the dashes go on the same from every street
    if (Math.floor((a[0] + b[0] + a[1] + b[1]) / 2 / DASH) % 2 === 0) put(WHITE, 0, 0, w, LINE, top, PAINT);
  }
}

// A climb goes nowhere past its top (Rex, 2027-01-02: no road just ends): there it ends in a turning loop, a round of road to turn
// on, level at the height of the climb's last piece. `[gx, gy, h]`: its end.
const LOOP = { r: 1.2, strips: 8, deep: 0.8 }; // tiles across, pieces, blocks below its top
export function turningLoop([gx, gy, h], frame, rows, [mat, c], out) {
  const [x, z] = [near(gx, frame.gx0 + W / 2) - frame.gx0, gy - frame.gy0];
  if (x < 0 || z < 0 || x >= W || z >= rows) return;
  const top = h + RISE;
  for (let k = 0; k < LOOP.strips; k++) {
    const across = LOOP.r * (((k + 0.5) * 2) / LOOP.strips - 1);
    const half = Math.sqrt(LOOP.r ** 2 - across ** 2);
    out.push({ x, z: z + across, y: top - LOOP.deep, w: 2 * half, h: LOOP.deep, d: (2 * LOOP.r) / LOOP.strips + 0.01, yaw: 0, pitch: 0, mat, c }); // prettier-ignore
  }
}

// Where the middle of a town's foot road runs in the street: the line where the foot band's middle lies
// (insideMountain = FOOT / 2), traced over the tiles' corners (marching squares), as pieces [[gx, gy, 0], [gx, gy, 0]].
export function footLines(frame, rows) {
  const { base, gx0, gy0 } = frame;
  const level = FOOT / 2;
  const [cols, lines] = [W + 4, rows + 4]; // corners from 2 tiles before the street to 2 after
  const v = new Float32Array(cols * lines);
  let any = false;
  for (let j = 0; j < lines; j++)
    for (let i = 0; i < cols; i++) {
      const d = insideMountain(base, gx0 + i - 2.5, gy0 + j - 2.5); // at the corner (i - 2, j - 2) of the street
      v[j * cols + i] = d === Infinity ? 1e4 : d;
      if (d >= 0) any = true;
    }
  if (!any) return [];
  const out = [];
  const cross = (i0, j0, i1, j1) => {
    const [a, b] = [v[j0 * cols + i0], v[j1 * cols + i1]];
    if (a < level === b < level) return null;
    const t = (level - a) / (b - a);
    return [gx0 - 2 + i0 + (i1 - i0) * t, gy0 - 2 + j0 + (j1 - j0) * t, 0];
  };
  for (let j = 0; j < lines - 1; j++)
    for (let i = 0; i < cols - 1; i++) {
      const found = [
        cross(i, j, i + 1, j),
        cross(i + 1, j, i + 1, j + 1),
        cross(i + 1, j + 1, i, j + 1),
        cross(i, j + 1, i, j),
      ];
      const at = found.filter(Boolean);
      if (at.length >= 2) out.push([at[0], at[1]]);
      if (at.length === 4) out.push([at[2], at[3]]);
    }
  return out;
}

// The boxes of the street's mountain roads, for the smooth view; none off the mountains. `natural`: a natural planet.
export function mountainRoadBoxes(seed, rows, natural) {
  const frame = streetFrame(seed);
  if (!frame.wrap) return [];
  const out = [];
  const [look, painted] = natural ? [DIRT, false] : [ASPHALT, true];
  for (const { tiles } of climbsNear(frame, rows)) {
    const line = climbLine(tiles);
    along(line, frame, rows, look, WIDTH.climb, painted, out);
    turningLoop(line.at(-1), frame, rows, look, out);
  }
  if (!natural)
    for (const piece of footLines(frame, rows)) along(piece, frame, rows, ASPHALT, WIDTH.asphalt, true, out);
  return out;
}
