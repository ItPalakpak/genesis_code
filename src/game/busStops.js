// Bus stops and bus stations along the highways' roads (Rex, 2026-12-31): on every main road of real land, in towns and in the
// country, a stop on each kerb about every BUS_EVERY tiles, in the middle of a block, clear of the junctions and the ramps that come
// down near them; one in STATION_ONE_IN is a bus station, longer, with a canopy, a waiting hall and a ticket kiosk. A stop is a
// bay painted on the kerb lane, a shelter on the pavement and the lot behind it paved for those who wait; buses stand in the bay
// (traffic.js atBusStop) while people get off and on (busLife.js). Planet-wide tiles; pure, from world.js only, so every cell and
// street agrees. No DOM; nothing here is saved.
import {
  W,
  NAMES,
  MAIN_EVERY,
  SIDE_WIDTH,
  MAX_WIDTH,
  hs,
  isWindow,
  isDryLand,
  plainBase,
  roadFloor,
  roadPos,
  roadWidthAt,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
} from './world.js';

export const BUS_EVERY = 90; // tiles between a kerb's stops (270 m)
const STATION_ONE_IN = 4;
export const STOP_LENGTH = { stop: 4, station: 8 }; // tiles of bay along the kerb
export const STOP_DEEP = { stop: 1, station: 3 }; // tiles of the lot behind the pavement paved for those who wait
const CLEAR = 16; // tiles kept from a crossing road's edge: its corners, crossings and the ramps that land near it
const TRY = 4; // tiles between the places tried within a period
const mod = (v, n) => ((v % n) + n) % n;
const other = (axis) => (axis === ROAD_EVERY_X ? ROAD_EVERY_Y : ROAD_EVERY_X);
const centreOf = (index, axis) => roadPos(index, axis) + SIDE_WIDTH / 2;
export const BUS_PAVING = '#b9b4a8';

// Whether road `index` (axis) has a bay of `len` tiles from planet-wide place `from` along it: open there, and far from any road
// crossing it.
function fits(base, axis, index, from, len) {
  const o = other(axis);
  if (!roadWidthAt(index, axis, from, base) || !roadWidthAt(index, axis, from + len - 1, base)) return false;
  const across = centreOf(index, axis);
  const at = (a) => (axis === ROAD_EVERY_X ? [across, a] : [a, across]);
  if (!isDryLand(base, ...at(from)) || !isDryLand(base, ...at(from + len))) return false; // no stops on roads over the sea
  for (let c = roadFloor(from - CLEAR - MAX_WIDTH, o); roadPos(c, o) <= from + len + CLEAR + MAX_WIDTH; c++) {
    const w = roadWidthAt(c, o, across, base);
    if (!w) continue;
    const middle = centreOf(c, o);
    if (middle + w / 2 + CLEAR > from && middle - w / 2 - CLEAR < from + len) return false;
  }
  return true;
}

// The stop of road `index` (axis) on kerb `side` (0: its west or north kerb, 1: the other) in period k, or null.
const known = new Map();
function stopOf(base, axis, index, side, k) {
  const id = `${plainBase(base)}:bus:${axis}${index}:${side}:${k}`;
  const key = base + '|' + id;
  if (known.has(key)) return known.get(key);
  if (known.size > 4000) known.delete(known.keys().next().value);
  let stop = null;
  const station = hs(id + ':station') % STATION_ONE_IN === 0;
  const kind = station ? 'station' : 'stop';
  const len = STOP_LENGTH[kind];
  const start = k * BUS_EVERY + side * (BUS_EVERY / 2) + (hs(id) % TRY);
  for (let from = start; from + len <= start + BUS_EVERY / 2; from += TRY) {
    if (!fits(base, axis, index, from, len)) continue;
    const width = roadWidthAt(index, axis, from, base);
    const first = roadPos(index, axis) - (width - SIDE_WIDTH) / 2; // the road's first column (row) there
    const kerb = side ? first + width - 1 : first; // the kerb lane's
    // right-hand traffic: a north-south road's west half runs south, an east-west road's north half west
    const dir = (axis === ROAD_EVERY_X ? 1 : -1) * (side ? -1 : 1);
    stop = {
      id,
      kind,
      axis,
      index,
      side,
      from,
      to: from + len,
      kerb,
      edge: side ? first + width : first, // the road's edge: its kerb's line
      pave: side ? first + width : first - 1, // the lot tile beside it, with the pavement and the shelter
      out: side ? 1 : -1, // the way from the road to the lot, across
      dir,
      head: dir > 0 ? from + len : from, // the bay's front, where a bus's nose stops
    };
    break;
  }
  known.set(key, stop);
  return stop;
}

// Every stop on the kerbs of the main roads through rectangle (gx0, gy0, cols, rows) of a window's planet-wide tiles, and those
// whose lot reaches into it: [stop] (see stopOf). None off real land.
export function busStopsIn(base, gx0, gy0, cols, rows) {
  if (!isWindow(base)) return [];
  const out = [];
  for (const [axis, lo, hi, a0, a1] of [
    [ROAD_EVERY_X, gx0, gx0 + cols, gy0, gy0 + rows],
    [ROAD_EVERY_Y, gy0, gy0 + rows, gx0, gx0 + cols],
  ])
    for (let index = roadFloor(lo - MAX_WIDTH, axis); roadPos(index, axis) < hi + MAX_WIDTH; index++) {
      if (mod(index, MAIN_EVERY) !== 0) continue;
      for (let k = Math.floor((a0 - BUS_EVERY) / BUS_EVERY); k * BUS_EVERY < a1; k++)
        for (const side of [0, 1]) {
          const stop = stopOf(base, axis, index, side, k);
          if (!stop || stop.to <= a0 || stop.from >= a1) continue;
          const deep = STOP_DEEP[stop.kind];
          const [near, far] =
            stop.out > 0 ? [stop.pave, stop.pave + deep] : [stop.pave - deep + 1, stop.pave + 1];
          if (far <= lo - 1 || near >= hi + 1) continue;
          out.push(stop);
        }
    }
  return out;
}

// The tile (x, y) of a stop's lot, in planet-wide tiles: `along` from its bay's start, `back` tiles from the road (0: the pavement's).
export function stopTile(stop, along, back) {
  const across = stop.pave + stop.out * back;
  const a = stop.from + along;
  return stop.axis === ROAD_EVERY_X ? [across, a] : [a, across];
}
// A place by a stop, as planet-wide [gx, gy]: `along` tiles from the bay's start, `s` tiles from the road's edge into the lot
// (negative: out on the road).
export function stopPoint(stop, along, s) {
  const across = stop.edge + stop.out * s;
  const a = stop.from + along;
  return stop.axis === ROAD_EVERY_X ? [across, a] : [a, across];
}

// Whether a ground tile may be paved for a stop: a lot or plain open land.
const mayPave = (cell) =>
  (cell?.n === NAMES.bld || (cell?.n === NAMES.grass && !cell.tex && !cell.crop && !cell.park)) &&
  !cell.corner &&
  !cell.rampWay &&
  !cell.headroom;
// Paves the lots behind the stops reaching into a cell (frame: streetFrame of its seed) on its ground `g`: `busStop` = the kind.
export function addBusStops(g, frame) {
  if (!frame.wrap) return g;
  const rows = g.length / W;
  const stops = busStopsIn(frame.base, frame.gx0, frame.gy0, W, rows);
  if (!stops.length) return g;
  const out = g.slice();
  for (const stop of stops)
    for (let along = 0; along < stop.to - stop.from; along++)
      for (let back = 0; back < STOP_DEEP[stop.kind]; back++) {
        const [gx, gy] = stopTile(stop, along, back);
        const [x, y] = [gx - frame.gx0, gy - frame.gy0];
        if (x < 0 || y < 0 || x >= W || y >= rows) continue;
        const i = y * W + x;
        if (!mayPave(out[i])) continue;
        out[i] = {
          n: NAMES.grass,
          tex: 'stone',
          c: BUS_PAVING,
          busStop: stop.kind,
          label: stop.kind === 'station' ? 'bus station' : 'bus stop',
          noPlant: true,
          noTree: true,
          noFeature: true,
        };
      }
  return out;
}

const COLOURS = {
  frame: '#4b5560',
  glass: '#9ccbe0',
  roof: '#2f5f8a',
  seat: '#c9c2b4',
  sign: '#1f5fa8',
  bay: '#e8b030',
  ad: '#fff2c8',
  hall: '#e6e2d8',
};
// What stands at a stop, as roads.js boxes { x, y, z, w, h, d, mat, c } in a cell's tiles (its corner at planet-wide gx0, gy0).
export function busStopBoxes(stop, gx0, gy0) {
  const out = [];
  const len = stop.to - stop.from;
  // a box from `a0` to `a1` along the bay and `s0` to `s1` from the road's edge into the lot
  const put = (a0, a1, s0, s1, y, h, mat, c) => {
    const [p, q] = [stopPoint(stop, a0, s0), stopPoint(stop, a1, s1)];
    const [x0, x1] = [Math.min(p[0], q[0]) - gx0, Math.max(p[0], q[0]) - gx0];
    const [z0, z1] = [Math.min(p[1], q[1]) - gy0, Math.max(p[1], q[1]) - gy0];
    out.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, y, h, mat, c });
  };
  // the bay on the kerb lane: a yellow outline, and BUS boxes painted at its front
  put(0, len, -0.94, -0.88, 0, 0.011, 'plain', COLOURS.bay);
  put(0, 0.08, -0.94, -0.05, 0, 0.011, 'plain', COLOURS.bay);
  put(len - 0.08, len, -0.94, -0.05, 0, 0.011, 'plain', COLOURS.bay);
  const front = stop.dir > 0 ? len - 1.2 : 0.4;
  for (let k = 0; k < 3; k++) put(front + k * 0.27, front + k * 0.27 + 0.18, -0.7, -0.3, 0, 0.011, 'plain', COLOURS.bay); // prettier-ignore
  const headAlong = stop.dir > 0 ? len - 0.3 : 0.3;
  // the sign by the kerb at the bay's front: a pole and a blue plate
  put(headAlong - 0.04, headAlong + 0.04, 0.08, 0.16, 0, 1.05, 'metal', COLOURS.frame);
  put(headAlong - 0.2, headAlong + 0.2, 0.07, 0.17, 0.75, 0.3, 'plain', COLOURS.sign);
  if (stop.kind === 'stop') {
    const [a0, a1] = [len / 2 - 1.2, len / 2 + 1.2];
    put(a0, a1, 0.1, 0.95, 0.85, 0.05, 'metal', COLOURS.roof);
    put(a0, a1, 0.88, 0.93, 0.05, 0.8, 'glass', COLOURS.glass);
    for (const a of [a0, a1 - 0.04]) put(a, a + 0.04, 0.4, 0.93, 0.05, 0.8, 'glass', COLOURS.glass);
    for (const a of [a0 + 0.05, a1 - 0.09]) put(a, a + 0.04, 0.88, 0.93, 0, 0.85, 'metal', COLOURS.frame);
    put(a0 + 0.3, a1 - 0.3, 0.62, 0.82, 0.15, 0.05, 'plaster', COLOURS.seat);
    put(a1 - 0.04, a1, 0.45, 0.9, 0.15, 0.55, 'glow', COLOURS.ad); // a lit advert on its end
    return out;
  }
  // a station: one long canopy on posts, a waiting hall with the ticket kiosk at the back, benches, and a tall sign
  const [a0, a1] = [0.3, len - 0.3];
  put(a0, a1, 0.05, 2.95, 1.1, 0.08, 'metal', COLOURS.roof);
  for (let a = a0 + 0.2; a < a1; a += 2)
    for (const s of [0.25, 2.7]) put(a, a + 0.08, s, s + 0.08, 0, 1.1, 'metal', COLOURS.frame);
  const [h0, h1] = [len / 2 - 1.8, len / 2 + 1.8];
  put(h0, h1, 2.1, 2.9, 0, 0.95, 'plaster', COLOURS.hall);
  put(h0 + 0.2, h1 - 0.2, 2.06, 2.1, 0.1, 0.7, 'glass', COLOURS.glass);
  put(h1 - 1.2, h1 - 0.2, 1.95, 2.06, 0.35, 0.3, 'glow', COLOURS.ad); // the kiosk's lit window
  for (const a of [a0 + 0.8, len / 2 - 0.6, a1 - 2])
    put(a, a + 1.2, 1.2, 1.4, 0.15, 0.05, 'plaster', COLOURS.seat);
  const pylon = stop.dir > 0 ? len - 0.6 : 0.6;
  put(pylon - 0.12, pylon + 0.12, 0.3, 0.5, 0, 2.3, 'metal', COLOURS.frame);
  put(pylon - 0.45, pylon + 0.45, 0.32, 0.48, 1.6, 0.6, 'glow', '#7fb8ff');
  return out;
}

// The boxes of the stops a cell draws: each stop by the cell its bay's middle lies beside.
export function busStopBoxesIn(g, frame) {
  if (!frame.wrap) return [];
  const rows = g.length / W;
  const out = [];
  for (const stop of busStopsIn(frame.base, frame.gx0, frame.gy0, W, rows)) {
    const [gx, gy] = stopTile(stop, Math.floor((stop.to - stop.from) / 2), 0);
    const [x, y] = [gx - frame.gx0, gy - frame.gy0];
    if (x < 0 || y < 0 || x >= W || y >= rows || !g[y * W + x].busStop) continue;
    out.push(...busStopBoxes(stop, frame.gx0, frame.gy0));
  }
  return out;
}
