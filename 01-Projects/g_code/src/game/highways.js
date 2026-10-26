// Elevated highways over Type I and higher cities: one over every eighth north-south road (one every second street
// across) at 15 m, one over every sixth east-west road (about every second street down) at 21 m, so where they
// cross one passes over the other. Each crossing is a cloverleaf interchange, like the real ones: for each way in,
// a right turn leaves early on a long outer ramp, and a left turn goes over the crossing and round a 270° loop.
// The land round an interchange is kept free of buildings (interchangeLand, used by buildView), so the ramps
// sweep over parks and the ordinary streets below. Everything comes from planet-wide places, so the interchange
// continues into the neighbouring streets.
// Paths are polylines { x, y, h } in the street's map tiles (x east, y south) with h the deck's top above the
// street's ground. Nothing here is saved.
import {
  W,
  NAMES,
  streetFrame,
  roadLane,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  ROAD_AT,
  MAIN_WIDTH,
  roadIndexOf,
  roadStart,
  roadWidth,
} from './world.js';
import { roadKind } from './roads.js';

export const HIGHWAY_FROM = 1;
// Deck tops above the street: 19.8 m and 25.2 m, over the suspended railway's cross-heads (18.9 m, elevated.js BANDS).
export const LEVEL = { ns: 6.6, ew: 8.4 };
export const DECK = { slab: 0.2, lane: 1, parapet: 0.15, main: 2 }; // main: the main deck's width (two lanes)
const EVERY = { ns: 8, ew: 6 }; // in roads
export const LOOP_R = 2.5; // 7.5 m loops (the photo's are bigger; streets are small)
const LOOP_AT = LOOP_R + 0.5;
export const OUTER_AT = 19; // outer ramps leave this far before the crossing, so they pass well outside the loops
export const ZONE = OUTER_AT + 1; // tiles round a crossing kept clear of buildings
export const SPEED = { main: 7, ramp: 3.5 }; // tiles a second: about 75 and 40 km/h
const PYLON = 0.16;
const PYLON_EVERY = 3;
const SAMPLES = 32;

const mod = (v, n) => ((v % n) + n) % n;
const isTrail = (g) => g.some((cell) => cell.n === NAMES.road && cell.label === 'trail');
const EVERY_TILES = { ns: ROAD_EVERY_X, ew: ROAD_EVERY_Y };
const roadIndex = (axis, start) => roadIndexOf(start, EVERY_TILES[axis]);
const hasHighway = (axis, start) => mod(roadIndex(axis, start), EVERY[axis]) === 0;
const PERIOD = { ns: EVERY.ns * ROAD_EVERY_X, ew: EVERY.ew * ROAD_EVERY_Y }; // planet tiles between highways

// The four ways to drive, in map tiles (y grows south). Right-hand traffic: your right of heading d is right(d).
const DIRS = { S: [0, 1], N: [0, -1], E: [1, 0], W: [-1, 0] };
const right = ([dx, dy]) => [-dy, dx];
const axisOf = ([dx]) => (dx === 0 ? 'ns' : 'ew');
const nameOf = ([dx, dy]) => Object.keys(DIRS).find((k) => DIRS[k][0] === dx && DIRS[k][1] === dy);

// The planet-wide road start (first lane) of the highway nearest planet coordinate v on `axis`. Highways run over
// main roads (an even road index), so their roads are MAIN_WIDTH lanes wide.
const nearestHighway = (axis, v) => {
  const index = EVERY[axis] * Math.round((v - ROAD_AT) / PERIOD[axis]);
  return roadStart(index, EVERY_TILES[axis]);
};
const HALF = MAIN_WIDTH / 2; // from a highway's road start to its centre line

// The interchange centre (planet-wide, the middle of the junction) nearest planet tile (gx, gy).
const crossingNear = (gx, gy) => ({
  cx: nearestHighway('ns', gx) + HALF,
  cy: nearestHighway('ew', gy) + HALF,
});
const inZone = (gx, gy) => {
  const { cx, cy } = crossingNear(gx, gy);
  return Math.abs(gx + 0.5 - cx) <= ZONE && Math.abs(gy + 0.5 - cy) <= ZONE;
};

// A street map with every building lot round an interchange turned to park (grass in the street's park colours).
export function interchangeLand(g, seed, look) {
  const frame = streetFrame(seed);
  return g.map((cell, i) => {
    if (cell.n !== NAMES.bld) return cell;
    const x = i % W,
      y = (i - x) / W;
    if (!inZone(frame.gx0 + x, frame.gy0 + y)) return cell;
    return { n: NAMES.grass, c: look.park[i % look.park.length], label: 'interchange green' };
  });
}

// A point along a polyline path at distance s, with its heading (map angle) and slope.
export function pathPoint(path, s) {
  const { pts, cum } = path;
  const at = Math.max(0, Math.min(path.length, s));
  let i = 1;
  while (i < pts.length - 1 && cum[i] < at) i++;
  const a = pts[i - 1],
    b = pts[i];
  const seg = cum[i] - cum[i - 1] || 1;
  const k = (at - cum[i - 1]) / seg;
  const flat = Math.hypot(b.x - a.x, b.y - a.y);
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    h: a.h + (b.h - a.h) * k,
    yaw: Math.atan2(b.y - a.y, b.x - a.x),
    pitch: Math.atan2(b.h - a.h, flat),
  };
}

function makePath(id, kind, pts, extra = {}) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++)
    cum.push(
      cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].h - pts[i - 1].h),
    );
  return { id, kind, pts, cum, length: cum.at(-1), speed: SPEED[kind], diverges: [], merge: null, ...extra };
}

// Distance along a straight main lane to the point nearest map point p.
const laneS = (lane, p) =>
  lane.dir[0] === 0 ? (p.y - lane.pts[0].y) * lane.dir[1] : (p.x - lane.pts[0].x) * lane.dir[0];

// A ramp's shape in its crossing's own frame (u along the way in, w to its right), as map points.
function rampPoints(c, d, kind, h0, h1) {
  const r = right(d);
  const at = (u, w) => ({ x: c.x + u * d[0] + w * r[0], y: c.y + u * d[1] + w * r[1] });
  const pts = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const k = i / SAMPLES;
    const rise = (1 - Math.cos(Math.PI * k)) / 2; // level at both ends, steepest in the middle
    const h = h0 + (h1 - h0) * rise;
    if (kind === 'outer') {
      const R = OUTER_AT - 0.5,
        th = -Math.PI / 2 + (k * Math.PI) / 2; // a quarter turn right, round a centre out in the corner
      pts.push({ ...at(-OUTER_AT + R * Math.cos(th), OUTER_AT + R * Math.sin(th)), h });
    } else {
      const ph = -Math.PI / 2 + k * 1.5 * Math.PI; // three quarters of a turn right = one left turn
      pts.push({ ...at(LOOP_AT + LOOP_R * Math.cos(ph), LOOP_AT + LOOP_R * Math.sin(ph)), h });
    }
  }
  return pts;
}

// A street's highways: main lanes through the street (two per highway, one each way) and the ramps of every
// interchange that reaches into it, linked where the lanes run on the street. Empty below Type I.
export function streetHighways(g, seed, civ) {
  const none = { lanes: [], ramps: [], crossings: [], roads: [] };
  if (civ === null || civ === undefined || civ < HIGHWAY_FROM || isTrail(g)) return none;
  const rows = g.length / W;
  const frame = streetFrame(seed);
  const lanes = [];
  const roads = []; // { axis, road, width } of every highway on the street, for decks and pylons
  for (let c = 1 - MAIN_WIDTH; c < W; c++)
    if (roadLane(frame.gx0 + c, ROAD_EVERY_X) === 0 && hasHighway('ns', frame.gx0 + c)) {
      roads.push({ axis: 'ns', road: c, width: roadWidth(roadIndex('ns', frame.gx0 + c)) });
      for (const name of ['S', 'N']) {
        const x = c + HALF + (name === 'S' ? -0.5 : 0.5);
        const [y0, y1] = name === 'S' ? [0, rows] : [rows, 0];
        lanes.push(
          makePath(
            `ns:${c}:${name}`,
            'main',
            [
              { x, y: y0, h: LEVEL.ns },
              { x, y: y1, h: LEVEL.ns },
            ],
            { dir: DIRS[name], road: c },
          ),
        );
      }
    }
  for (let r = 1 - MAIN_WIDTH; r < rows; r++)
    if (roadLane(frame.gy0 + r, ROAD_EVERY_Y) === 0 && hasHighway('ew', frame.gy0 + r)) {
      roads.push({ axis: 'ew', road: r, width: roadWidth(roadIndex('ew', frame.gy0 + r)) });
      for (const name of ['E', 'W']) {
        const y = r + HALF + (name === 'E' ? 0.5 : -0.5);
        const [x0, x1] = name === 'E' ? [0, W] : [W, 0];
        lanes.push(
          makePath(
            `ew:${r}:${name}`,
            'main',
            [
              { x: x0, y, h: LEVEL.ew },
              { x: x1, y, h: LEVEL.ew },
            ],
            { dir: DIRS[name], road: r },
          ),
        );
      }
    }

  // Every interchange whose land reaches into the street, as local centres.
  const crossings = [];
  for (let gx = nearestHighway('ns', frame.gx0 - ZONE); gx <= frame.gx0 + W + ZONE; gx += PERIOD.ns)
    for (let gy = nearestHighway('ew', frame.gy0 - ZONE); gy <= frame.gy0 + rows + ZONE; gy += PERIOD.ew) {
      const x = gx + HALF - frame.gx0,
        y = gy + HALF - frame.gy0;
      if (x + ZONE < 0 || x - ZONE > W || y + ZONE < 0 || y - ZONE > rows) continue;
      crossings.push({ x, y, nsRoad: gx - frame.gx0, ewRoad: gy - frame.gy0 });
    }

  const laneFor = (c, d) =>
    lanes.find((l) => nameOf(l.dir) === nameOf(d) && l.road === (axisOf(d) === 'ns' ? c.nsRoad : c.ewRoad));
  const ramps = [];
  for (const c of crossings)
    for (const d of Object.values(DIRS)) {
      const r = right(d),
        l = [-r[0], -r[1]];
      for (const [kind, to] of [
        ['outer', r],
        ['loop', l],
      ]) {
        const pts = rampPoints(c, d, kind, LEVEL[axisOf(d)], LEVEL[axisOf(to)]);
        const ramp = makePath(`${c.x},${c.y}:${nameOf(d)}:${kind}`, 'ramp', pts, { dir: d, to, crossing: c });
        const from = laneFor(c, d),
          into = laneFor(c, to);
        if (from) {
          const at = laneS(from, pts[0]);
          if (at >= 0 && at <= from.length) from.diverges.push({ at, ramp });
        }
        if (into) {
          const at = laneS(into, pts.at(-1));
          if (at >= 0 && at <= into.length) ramp.merge = { lane: into, at };
        }
        ramps.push(ramp);
      }
    }
  for (const lane of lanes) lane.diverges.sort((a, b) => a.at - b.at);
  return { lanes, ramps, crossings, roads };
}

export const HIGHWAY_COLOURS = { deck: '#9d9a93', parapet: '#c9c6be', pylon: '#b3b0a8', line: '#f2f2ee' };

// Decks, parapets and pylons as boxes { x, y, z, w, h, d, kind, c, yaw?, pitch? } (as subway.js; a box with a yaw
// is turned to that map heading, `w` running along it). Main decks run on past the street's edges over its
// neighbours, so a highway doesn't stop dead at the edge of the map.
export function highwayBoxes(hw, g, seed, ground) {
  const rows = g.length / W;
  const frame = streetFrame(seed);
  const boxes = [];
  const push = (b) => boxes.push({ c: HIGHWAY_COLOURS[b.kind], ...b });
  const reach = 20; // tiles past each edge
  for (const { axis, road, width } of hw.roads) {
    const ns = axis === 'ns';
    const top = ground + LEVEL[axis];
    const length = (ns ? rows : W) + 2 * reach;
    const mid = (ns ? rows : W) / 2;
    const centre = road + width / 2;
    const along = (a, across, y, len, h, wide, kind) =>
      push(
        ns
          ? { x: across, z: a, y, w: wide, h, d: len, kind }
          : { x: a, z: across, y, w: len, h, d: wide, kind },
      );
    along(mid, centre, top - DECK.slab, length, DECK.slab, DECK.main + 0.1, 'deck');
    for (const side of [-1, 1])
      along(mid, centre + side * (DECK.main / 2 + 0.02), top, length, DECK.parapet, 0.06, 'parapet');
    along(mid, centre, top, length, 0.01, 0.05, 'line');
    for (let k = -reach; k < length - reach; k++) {
      const gAlong = (ns ? frame.gy0 : frame.gx0) + k;
      if (mod(gAlong, PYLON_EVERY) !== 1) continue;
      const kindAt = (j) =>
        ns ? roadKind(frame.gx0 + road, frame.gy0 + j)?.dir : roadKind(frame.gx0 + j, frame.gy0 + road)?.dir;
      if ([k - 1, k, k + 1].some((j) => kindAt(j) === 'junction')) continue;
      along(k + 0.5, centre, 0, PYLON, top - DECK.slab, PYLON, 'pylon');
      along(k + 0.5, centre, top - DECK.slab - 0.2, 0.3, 0.2, DECK.main, 'pylon');
    }
  }
  const cellAt = (x, y) =>
    x < 0 || y < 0 || x >= W || y >= rows ? null : g[Math.floor(y) * W + Math.floor(x)];
  for (const ramp of hw.ramps) {
    const { pts } = ramp;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const yaw = Math.atan2(b.y - a.y, b.x - a.x);
      const pitch = Math.atan2(b.h - a.h, len);
      const mx = (a.x + b.x) / 2,
        my = (a.y + b.y) / 2,
        mh = ground + (a.h + b.h) / 2;
      push({
        x: mx,
        z: my,
        y: mh - DECK.slab,
        w: len + 0.06,
        h: DECK.slab,
        d: DECK.lane,
        kind: 'deck',
        yaw,
        pitch,
      });
      const [nx, ny] = [-Math.sin(yaw), Math.cos(yaw)]; // across the ramp
      for (const side of [-1, 1])
        push({
          x: mx + nx * side * 0.5,
          z: my + ny * side * 0.5,
          y: mh,
          w: len + 0.06,
          h: DECK.parapet,
          d: 0.06,
          kind: 'parapet',
          yaw,
          pitch,
        });
    }
    // pylons every few tiles, clear of the main decks and of the roads and water below
    const c = ramp.crossing;
    for (let s = PYLON_EVERY; s < ramp.length - 1; s += PYLON_EVERY) {
      const p = pathPoint(ramp, s);
      if (Math.abs(p.x - c.x) < 1.4 || Math.abs(p.y - c.y) < 1.4) continue;
      const cell = cellAt(p.x, p.y);
      if (cell && (cell.n === NAMES.road || cell.n === NAMES.water)) continue;
      if (!cell && inZone(frame.gx0 + Math.floor(p.x), frame.gy0 + Math.floor(p.y)) === false) continue;
      push({
        x: p.x,
        z: p.y,
        y: 0,
        w: PYLON * 1.5,
        h: ground + p.h - DECK.slab,
        d: PYLON * 1.5,
        kind: 'pylon',
      });
    }
  }
  return boxes;
}
