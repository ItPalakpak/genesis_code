// Elevated highways over Type I and higher cities: one over every eighth north-south road (one every second street
// across) and one over every sixth east-west road (about every second street down), each over a four-lane main
// road with two lanes each way. The north-south ones run lower (level 1), the east-west ones higher (level 2), so
// where they cross one passes over the other; there a stack interchange (game/interchange.js) links them: merging
// lanes widen the highway to six lanes, ramps leave and join tangentially, left turns fly over the middle, and
// helix ramps spiral down to the ground roads. The land round an interchange is kept free of buildings, and of every
// street but the two main roads under the highways (interchangeLand, used by buildView), so ramps sweep over park.
// Everything comes from planet-wide places, so an interchange continues into the neighbouring streets.
// Paths are polylines { x, y, h } in the street's map tiles (x east, y south), h the deck's top above the street's
// ground. Nothing here is saved.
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
} from './world.js';
import { roadKind } from './roads.js';
import { stackRamps, FLYOVER, LANE, MAIN_HALF, RAMP_W, REACH } from './interchange.js';

export { FLYOVER, REACH };
export const HIGHWAY_FROM = 1;
// Deck tops above the street: 19.8 m and 25.2 m, over the suspended railway's cross-heads (18.9 m, elevated.js BANDS).
export const LEVEL = { ns: 6.6, ew: 8.4 };
export const DECK = { slab: 0.2, asphalt: 0.04, parapet: 0.15, barrier: 0.25, lane: RAMP_W };
export const ROAD_CLEAR = 23; // streets other than the two main roads are taken out this close to a crossing
export const SPEED = { main: 7, ramp: 3.5 }; // tiles a second: about 75 and 40 km/h
const EVERY = { ns: 8, ew: 6 }; // in roads
const TAPER = 3; // tiles over which the deck widens from four lanes to six
const PYLON = 0.16;
const PYLON_EVERY = 3;
const DRAWN_PAST = 20; // main decks are drawn this far past the street's edges, over its neighbours
const NOISE = { from: REACH + 2, to: REACH + 18, h: 0.6 }; // noise barriers along the approaches
const GANTRY_AT = REACH + 4; // the exit's sign gantry stands this far before the crossing

const mod = (v, n) => ((v % n) + n) % n;
const isTrail = (g) => g.some((cell) => cell.n === NAMES.road && cell.label === 'trail');
const EVERY_TILES = { ns: ROAD_EVERY_X, ew: ROAD_EVERY_Y };
const roadIndex = (axis, start) => roadIndexOf(start, EVERY_TILES[axis]);
const hasHighway = (axis, start) => mod(roadIndex(axis, start), EVERY[axis]) === 0;
const PERIOD = { ns: EVERY.ns * ROAD_EVERY_X, ew: EVERY.ew * ROAD_EVERY_Y }; // planet tiles between highways

// The four ways to drive, in map tiles (y grows south). Right-hand traffic: your right of heading d is right(d).
export const DIRS = { S: [0, 1], N: [0, -1], E: [1, 0], W: [-1, 0] };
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

// The interchange centre (planet-wide, the middle of the junction) nearest planet tile (gx, gy), and how far the
// tile's centre is from it on each axis.
function crossingNear(gx, gy) {
  const cx = nearestHighway('ns', gx) + HALF,
    cy = nearestHighway('ew', gy) + HALF;
  return { cx, cy, dx: Math.abs(gx + 0.5 - cx), dy: Math.abs(gy + 0.5 - cy) };
}

// A street map with the land round an interchange cleared: building lots become park, and so does every road but
// the two main roads under the highways, close to the crossing (so the helix ramps come down onto open ground).
export function interchangeLand(g, seed, look) {
  const frame = streetFrame(seed);
  return g.map((cell, i) => {
    const x = i % W,
      y = (i - x) / W;
    const { dx, dy } = crossingNear(frame.gx0 + x, frame.gy0 + y);
    const park = { n: NAMES.grass, c: look.park[i % look.park.length], label: 'interchange green' };
    if (cell.n === NAMES.bld && dx <= REACH && dy <= REACH) return park;
    if (cell.n !== NAMES.road || dx > ROAD_CLEAR || dy > ROAD_CLEAR) return cell;
    return dx < HALF || dy < HALF ? cell : park; // the highways' own main roads stay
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
  return {
    id,
    kind,
    pts,
    cum,
    length: cum.at(-1),
    speed: SPEED[kind],
    diverges: [], // main lanes: [{ at, ramp }]
    next: [], // ramps that split: the branches a driver picks from at the end
    merge: null, // ramps that join a lane: { lane, at }
    ground: null, // ramps down to the ground: { axis, dir, across, along } of the ground lane they join
    ...extra,
  };
}

// Distance along a straight main lane to the point nearest map point p.
const laneS = (lane, p) =>
  lane.dir[0] === 0 ? (p.y - lane.pts[0].y) * lane.dir[1] : (p.x - lane.pts[0].x) * lane.dir[0];

// A street's highways: main lanes through the street (two each way per highway) and the ramps of every interchange
// that reaches into it, linked where they meet lanes on the street. Empty below Type I.
export function streetHighways(g, seed, civ) {
  const none = { lanes: [], ramps: [], crossings: [], roads: [] };
  if (civ === null || civ === undefined || civ < HIGHWAY_FROM || isTrail(g)) return none;
  const rows = g.length / W;
  const frame = streetFrame(seed);
  const lanes = [];
  const roads = []; // { axis, road, centre } of every highway on the street, for decks and pylons
  const addLanes = (axis, road) => {
    const centre = road + HALF;
    roads.push({ axis, road, centre });
    const names = axis === 'ns' ? ['S', 'N'] : ['E', 'W'];
    for (const name of names) {
      const d = DIRS[name];
      const r = right(d);
      for (const which of ['inner', 'outer']) {
        const off = LANE[which];
        // a lane's line: the centre line, moved to the right of its heading
        const across = centre + off * (axis === 'ns' ? r[0] : r[1]);
        const len = axis === 'ns' ? rows : W;
        const from = d[0] + d[1] > 0 ? 0 : len;
        const a = axis === 'ns' ? { x: across, y: from } : { x: from, y: across };
        const b = axis === 'ns' ? { x: across, y: len - from } : { x: len - from, y: across };
        lanes.push(
          makePath(
            `${axis}:${road}:${name}:${which}`,
            'main',
            [
              { ...a, h: LEVEL[axis] },
              { ...b, h: LEVEL[axis] },
            ],
            { dir: d, road, which },
          ),
        );
      }
    }
  };
  for (let c = 1 - MAIN_WIDTH; c < W; c++)
    if (roadLane(frame.gx0 + c, ROAD_EVERY_X) === 0 && hasHighway('ns', frame.gx0 + c)) addLanes('ns', c);
  for (let r = 1 - MAIN_WIDTH; r < rows; r++)
    if (roadLane(frame.gy0 + r, ROAD_EVERY_Y) === 0 && hasHighway('ew', frame.gy0 + r)) addLanes('ew', r);

  // Every interchange that reaches into the street, as local centres.
  const crossings = [];
  for (let gx = nearestHighway('ns', frame.gx0 - REACH); gx <= frame.gx0 + W + REACH; gx += PERIOD.ns)
    for (let gy = nearestHighway('ew', frame.gy0 - REACH); gy <= frame.gy0 + rows + REACH; gy += PERIOD.ew) {
      const x = gx + HALF - frame.gx0,
        y = gy + HALF - frame.gy0;
      if (x + REACH < 0 || x - REACH > W || y + REACH < 0 || y - REACH > rows) continue;
      crossings.push({ x, y, nsRoad: gx - frame.gx0, ewRoad: gy - frame.gy0 });
    }

  const outerLane = (c, d) =>
    lanes.find(
      (l) =>
        l.which === 'outer' &&
        nameOf(l.dir) === nameOf(d) &&
        l.road === (axisOf(d) === 'ns' ? c.nsRoad : c.ewRoad),
    );
  const ramps = [];
  for (const c of crossings)
    for (const d of Object.values(DIRS)) {
      const r = right(d),
        l = [-r[0], -r[1]];
      const set = stackRamps({
        from: LEVEL[axisOf(d)],
        right: LEVEL[axisOf(r)],
        left: LEVEL[axisOf(l)],
        flyover: FLYOVER[axisOf(d)],
      });
      const toMap = (pts) =>
        pts.map((p) => ({ x: c.x + p.u * d[0] + p.w * r[0], y: c.y + p.u * d[1] + p.w * r[1], h: p.h }));
      const id = `${c.x},${c.y}:${nameOf(d)}`;
      const path = (kind, extra) =>
        makePath(`${id}:${kind}`, 'ramp', toMap(set[kind]), { dir: d, crossing: c, part: kind, ...extra });
      const trunk = path('trunk');
      const branch = path('branch');
      const rightTurn = path('right', { to: r });
      const down = path('down');
      const leftTurn = path('left', { to: l });
      trunk.next = [branch, leftTurn];
      branch.next = [rightTurn, down];
      const end = down.pts.at(-1);
      down.ground = {
        axis: axisOf(d),
        dir: d[0] + d[1],
        across: axisOf(d) === 'ns' ? end.x : end.y,
        along: axisOf(d) === 'ns' ? end.y : end.x,
      };
      const from = outerLane(c, d);
      if (from) {
        const at = laneS(from, trunk.pts[0]);
        if (at >= 0 && at <= from.length) from.diverges.push({ at, ramp: trunk });
      }
      for (const [ramp, to] of [
        [rightTurn, r],
        [leftTurn, l],
      ]) {
        const into = outerLane(c, to);
        if (!into) continue;
        const at = laneS(into, ramp.pts.at(-1));
        if (at >= 0 && at <= into.length) ramp.merge = { lane: into, at };
      }
      ramps.push(trunk, branch, rightTurn, down, leftTurn);
    }
  for (const lane of lanes) lane.diverges.sort((a, b) => a.at - b.at);
  return { lanes, ramps, crossings, roads };
}

export const HIGHWAY_COLOURS = {
  deck: '#a7a49c', // concrete
  asphalt: '#45474c',
  parapet: '#c9c6be',
  barrier: '#d2cfc6', // the median's concrete barrier
  pylon: '#b3b0a8',
  line: '#f2f2ee',
  edge: '#e8b030', // the yellow edge line by the median
  noise: '#7fb08a', // noise barrier panels
  gantry: '#5d6670',
  wall: '#8d8b86', // retaining walls
};

// How wide the main deck is at a distance `along` from a crossing (planet-wide places don't matter here): six lanes
// inside the interchange, widening over TAPER tiles from four outside it.
const halfAt = (dist) => {
  if (dist <= REACH) return MAIN_HALF.zone;
  if (dist >= REACH + TAPER) return MAIN_HALF.plain;
  return MAIN_HALF.zone + ((MAIN_HALF.plain - MAIN_HALF.zone) * (dist - REACH)) / TAPER;
};

// A crossing's planet-wide name, so a view drawing several streets draws each interchange once.
export const crossingKey = (seed, c) => {
  const frame = streetFrame(seed);
  return `${frame.gx0 + c.x},${frame.gy0 + c.y}`;
};

// Decks, barriers, markings, pylons, noise barriers, gantries and retaining walls as boxes
// { x, y, z, w, h, d, kind, c, yaw?, pitch? } (as subway.js; a box with a yaw is turned to that map heading, `w`
// running along it), plus the gantries' signs: { boxes, signs }.
// Options: `past` = how far main decks run on past the street's edges (0 when the neighbours draw their own),
// `detail` = markings, noise barriers and gantries (off for far streets), `skip` = crossing keys already drawn.
export function highwayBoxes(
  hw,
  g,
  seed,
  ground,
  { past = DRAWN_PAST, detail = true, skip = new Set() } = {},
) {
  const rows = g.length / W;
  const frame = streetFrame(seed);
  const boxes = [];
  const signs = [];
  const push = (b) => boxes.push({ c: HIGHWAY_COLOURS[b.kind], ...b });
  for (const { axis, road, centre } of hw.roads) {
    const ns = axis === 'ns';
    const top = ground + LEVEL[axis];
    const len = ns ? rows : W;
    const along = (a, across, y, l, h, wide, kind) =>
      push(
        ns ? { x: across, z: a, y, w: wide, h, d: l, kind } : { x: a, z: across, y, w: l, h, d: wide, kind },
      );
    // the nearest crossing on this highway, for the deck's width and the gaps the ramps leave
    const crossAt = hw.crossings
      .map((c) => (ns ? c.y : c.x))
      .filter((v, i) => (ns ? hw.crossings[i].nsRoad : hw.crossings[i].ewRoad) === road);
    const distTo = (a) => Math.min(Infinity, ...crossAt.map((c) => Math.abs(a - c)));
    for (let k = -past; k < len + past; k++) {
      const mid = k + 0.5;
      const half = halfAt(distTo(mid));
      along(mid, centre, top - DECK.slab, 1, DECK.slab - DECK.asphalt, 2 * half + 0.1, 'deck');
      along(mid, centre, top - DECK.asphalt, 1, DECK.asphalt, 2 * half - 0.1, 'asphalt');
      along(mid, centre, top, 1, DECK.barrier, 0.12, 'barrier'); // median barrier
      for (const side of detail ? [-1, 1] : []) {
        along(mid, centre + side * 0.1, top, 1, 0.005, 0.03, 'edge');
        along(mid, centre + side * (half - 0.12), top, 1, 0.005, 0.04, 'line'); // edge line
        // dashed lines between the lanes: two dashes a tile
        for (const off of half > MAIN_HALF.plain + 0.05 ? [1, 2] : [1])
          along(k + (mod(k, 2) ? 0.25 : 0.75), centre + side * off, top, 0.4, 0.005, 0.04, 'line');
        // parapets, with a gap where a ramp leaves or joins this side
        const outer = centre + side * (half + 0.03);
        const gap = hw.ramps.some((ramp) =>
          ramp.pts.some(
            (p) =>
              Math.abs((ns ? p.y : p.x) - mid) < 0.75 &&
              Math.abs((ns ? p.x : p.y) - outer) < RAMP_W &&
              Math.abs(p.h - LEVEL[axis]) < 0.3,
          ),
        );
        if (!gap) along(mid, outer, top, 1, DECK.parapet, 0.06, 'parapet');
        const dist = distTo(mid);
        if (!gap && dist >= NOISE.from && dist <= NOISE.to)
          along(mid, outer, top + DECK.parapet, 1, NOISE.h, 0.04, 'noise');
      }
      // hammerhead piers on the centre line, never in a junction or on a crossing below
      const gAlong = (ns ? frame.gy0 : frame.gx0) + k;
      if (mod(gAlong, PYLON_EVERY) !== 1) continue;
      const kindAt = (j) =>
        ns ? roadKind(frame.gx0 + road, frame.gy0 + j)?.dir : roadKind(frame.gx0 + j, frame.gy0 + road)?.dir;
      if ([k - 1, k, k + 1].some((j) => kindAt(j) === 'junction')) continue;
      along(mid, centre, 0, PYLON, top - DECK.slab, PYLON, 'pylon');
      along(mid, centre, top - DECK.slab - 0.25, 0.35, 0.25, 2 * half, 'pylon');
    }
    // a sign gantry before each exit: posts at the median and the outer edge, a beam, and the signs
    for (const c of detail ? hw.crossings : []) {
      if ((ns ? c.nsRoad : c.ewRoad) !== road || skip.has(crossingKey(seed, c))) continue;
      for (const name of ns ? ['S', 'N'] : ['E', 'W']) {
        const d = DIRS[name];
        const sign = ns ? d[1] : d[0];
        const a = (ns ? c.y : c.x) - sign * GANTRY_AT;
        const side = ns ? right(d)[0] : right(d)[1];
        const half = halfAt(GANTRY_AT);
        for (const off of [0.25, half - 0.1]) along(a, centre + side * off, top, 0.08, 1.7, 0.08, 'gantry');
        along(a, centre + side * (half / 2 + 0.07), top + 1.6, 0.1, 0.12, half - 0.1, 'gantry');
        const facing = Math.atan2(-d[1], -d[0]); // signs face the traffic coming towards them
        const at = (off) =>
          ns
            ? { x: centre + side * off, z: a + sign * -0.06 }
            : { x: a + sign * -0.06, z: centre + side * off };
        signs.push({
          ...at(LANE.inner),
          y: top + 1.15,
          w: 0.9,
          h: 0.45,
          yaw: facing,
          text: ['CITY', '↑'],
          bg: '#1f6b3a',
        });
        signs.push({
          ...at(LANE.outer),
          y: top + 1.15,
          w: 0.9,
          h: 0.45,
          yaw: facing,
          text: ['EXIT', '↗ RAMPS'],
          bg: '#1f6b3a',
        });
        // a variable message sign on the next gantry span, nearer the crossing
        const vms = (ns ? c.y : c.x) - sign * (GANTRY_AT - 6);
        for (const off of [0.25, half - 0.1]) along(vms, centre + side * off, top, 0.08, 1.7, 0.08, 'gantry');
        along(vms, centre + side * (half / 2 + 0.07), top + 1.6, 0.1, 0.12, half - 0.1, 'gantry');
        const vAt = ns
          ? { x: centre + side * (half / 2), z: vms - sign * 0.06 }
          : { x: vms - sign * 0.06, z: centre + side * (half / 2) };
        signs.push({
          ...vAt,
          y: top + 1.15,
          w: 1.6,
          h: 0.4,
          yaw: facing,
          text: ['DRIVE', 'SAFELY'],
          bg: '#111214',
          fg: '#ffb020',
        });
      }
    }
  }

  const cellAt = (x, y) =>
    x < 0 || y < 0 || x >= W || y >= rows ? null : g[Math.floor(y) * W + Math.floor(x)];
  const onMainDeck = (p) =>
    hw.roads.some(
      (r) =>
        Math.abs((r.axis === 'ns' ? p.x : p.y) - r.centre) < MAIN_HALF.zone + 0.1 &&
        Math.abs(p.h - LEVEL[r.axis]) < 0.05,
    );
  const ramps = hw.ramps.filter((ramp) => !skip.has(crossingKey(seed, ramp.crossing)));
  for (const ramp of ramps) {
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
      const attached = onMainDeck({ x: mx, y: my, h: (a.h + b.h) / 2 }); // still part of the main deck
      const atGround = (a.h + b.h) / 2 < 0.02;
      if (atGround) {
        // the slip road at ground level: asphalt on the park, with retaining walls along both sides
        push({ x: mx, z: my, y: ground, w: len + 0.06, h: 0.03, d: RAMP_W, kind: 'asphalt', yaw, pitch: 0 });
      } else {
        push({
          x: mx,
          z: my,
          y: mh - DECK.slab,
          w: len + 0.06,
          h: DECK.slab - DECK.asphalt,
          d: RAMP_W + 0.1,
          kind: 'deck',
          yaw,
          pitch,
        });
        push({
          x: mx,
          z: my,
          y: mh - DECK.asphalt,
          w: len + 0.06,
          h: DECK.asphalt,
          d: RAMP_W - 0.1,
          kind: 'asphalt',
          yaw,
          pitch,
        });
      }
      const [nx, ny] = [-Math.sin(yaw), Math.cos(yaw)]; // across the ramp
      if (attached) continue; // over the main deck: no parapets in the way of the lanes
      for (const s of [-1, 1])
        push({
          x: mx + nx * s * (RAMP_W / 2),
          z: my + ny * s * (RAMP_W / 2),
          y: atGround ? ground : mh,
          w: len + 0.06,
          h: atGround ? 0.2 : DECK.parapet,
          d: 0.06,
          kind: atGround ? 'wall' : 'parapet',
          yaw,
          pitch,
        });
    }
    // piers every few tiles: clear of the main decks, of the roads and water below, and of any lower deck
    for (let s = PYLON_EVERY; s < ramp.length - 1; s += PYLON_EVERY) {
      const p = pathPoint(ramp, s);
      if (p.h < 0.5) continue;
      if (hw.roads.some((r) => Math.abs((r.axis === 'ns' ? p.x : p.y) - r.centre) < MAIN_HALF.zone + 0.7))
        continue;
      const cell = cellAt(p.x, p.y);
      if (cell && (cell.n === NAMES.road || cell.n === NAMES.water)) continue;
      const below = hw.ramps.some(
        (o) => o !== ramp && o.pts.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.9 && q.h < p.h - 0.3),
      );
      if (below) continue;
      push({
        x: p.x,
        z: p.y,
        y: 0,
        w: PYLON * 1.6,
        h: ground + p.h - DECK.slab,
        d: PYLON * 1.6,
        kind: 'pylon',
      });
      push({
        x: p.x,
        z: p.y,
        y: ground + p.h - DECK.slab - 0.15,
        w: 0.3,
        h: 0.15,
        d: RAMP_W,
        kind: 'pylon',
        yaw: p.yaw,
        pitch: 0,
      });
    }
  }
  // retaining wall round the foot of each helix
  for (const ramp of ramps) {
    if (ramp.part !== 'down') continue;
    const low = ramp.pts.filter((p) => p.h < 0.6);
    for (let i = 0; i < low.length; i += 4)
      push({ x: low[i].x, z: low[i].y, y: ground, w: 0.4, h: 0.15, d: 0.4, kind: 'wall' });
  }
  return { boxes, signs };
}
