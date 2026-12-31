// Sky lifts: an aerial tramway from every sky island of a civilized world down to the ground. The top station stands
// on the island's rim at the end of a short paved way from its nearest road; the bottom station on open, level, dry
// ground beside one of the planet's roads, with a short road to it, out in the far land when there is room and in the
// drawn streets only on open ground. Two big cabins shuttle up and down on their own rope each, passing half-way, on
// the street's live clock. Everything is in the street's 3D coordinates: x east and z south in blocks from the middle
// of the street's middle cell, y up (as skyIslands.js places the islands). No DOM; nothing here is saved.
import { W, H, NAMES, streetFrame, streetLayout, cellRow, rowCount, groundTop, groundEnd } from './world.js';
import { venueRects } from './venues.js';
const VENUE_REACH = 130; // tiles round a street that its lifts' bottom stations may stand in
import { GROUND } from './space.js';
import { CELL, DIRS, isUrban } from './islandLand.js';
import { SIDEWALK_W } from './structures.js';
import { OUTER_HALF } from './viewRange.js';
import { getPlanetSea } from './coastalLine.js';
import { FAR_STREETS } from './farLand.js';
import { airportColourAt, hasAirports } from './airports.js';
import { portColourAt, hasPorts } from './ports.js';

export const LIFT_CABIN = { len: 2.6, width: 1.9, height: 1.7, hang: 2.6 }; // tiles and blocks; `hang` = rope to its floor
const LIFT_STATION_HALF = 3.5;
export const LIFT_STATION = { half: LIFT_STATION_HALF, wide: 2.8, roof: 3.4 }; // tiles along and across from its middle; floor to roof
export const LIFT_ROPE = 1.3; // tiles from the line's middle to each cabin's rope
const UP = 0.35; // a station's floor over its ground
const OVERHANG = 0.8; // tiles the top station reaches out past the island's edge
const CHAIN = 48; // cells at most from the road to the rim
export const WAY = 3.4; // the way's width on the island: a lane of road with a kerb each side
const SQUARE_REACH = 2 * LIFT_STATION_HALF + 9; // blocks in from the rim's face that the square and the station take
// rope slopes (blocks up a tile along): as steep as a real aerial tramway's if there is room, steeper only when nothing
// else fits; the bottom station is tried at every tile out from the island, the nearest to that slope first
const SLOPE = { best: 1.2, least: 0.2, most: 2.6 };
const SAG = { share: 0.025, most: 3 }; // how far the ropes hang down in the middle: a share of the span, at most `most` blocks
const CLEAR = 1; // blocks between a cabin's floor and the ground, the island or a building's roof below it
const TOWN_TOP = 70; // blocks: over drawn streets the rope must be this high wherever a building could stand
const ROAD_REACH = 16; // tiles from the bottom station to the road it is reached from
const MARGIN = 1.5; // tiles kept from the edge of the drawn streets, and round a station's footprint
const SPEED = 3.4; // tiles a second along the rope: 37 km/h
const ACCEL = 0.5;
const DWELL = 12; // seconds at each end
export const LIFT_COLOURS = ['#8e44ad', '#d35400', '#16a085', '#c0392b', '#2c7fb8'];
const mod = (v, n) => ((v % n) + n) % n;

// The places along a line, `s` tiles from the bottom station's middle toward the top station, `across` to the right.
export const liftPoint = (lift, s, across = 0) => [
  lift.from[0] + lift.dir[0] * s - lift.dir[1] * across,
  lift.from[1] + lift.dir[1] * s + lift.dir[0] * across,
];

// How high the ropes hang `s` tiles along the line.
export function liftRopeAt({ length, low, high }, s) {
  const { half } = LIFT_STATION;
  if (s <= half) return low;
  if (s >= length - half) return high;
  const u = (s - half) / (length - 2 * half);
  return low + (high - low) * u - 4 * Math.min(SAG.share * (length - 2 * half), SAG.most) * u * (1 - u);
}

// The island's ways down: straight out from the side of a road, over level open land (no town, pond or hill and no other
// road on the way), to a rim cell with the island's edge beyond it. [{ road, out (DIRS index), cells (road side first,
// rim last), start [x, z] where the way leaves the road, edge (the rim's outer face, along the way's axis) }] in the
// island's blocks.
export function waysOut(land) {
  const out = [];
  for (const road of land.roads) {
    if (road.wind) continue; // a winding road has left the grid's line
    road.cells.forEach((first, side) => {
      const dir = road.dir === 1 ? (side ? 2 : 0) : side ? 1 : 3;
      const [di, dj] = DIRS[dir];
      const cells = [first];
      for (let c = land.cellAt(first.i + di, first.j + dj); c; c = land.cellAt(c.i + di, c.j + dj)) {
        cells.push(c);
        if (cells.length > CHAIN) return;
      }
      const isFree = (c, n) =>
        c.top === 0 &&
        c.use !== 'pond' &&
        !isUrban(c) &&
        (n === cells.length - 1 || !c.sides[dir]) &&
        !c.bent[dir];
      if (!cells.every(isFree)) return;
      const [a, b] = road.cells;
      const mid = [((a.i + b.i) / 2) * CELL, ((a.j + b.j) / 2) * CELL];
      const kerb = road.width / 2 + SIDEWALK_W;
      const start = [mid[0] + di * kerb, mid[1] + dj * kerb];
      const rim = cells.at(-1);
      const edge = (di ? rim.i : rim.j) * CELL + (di || dj) * (CELL / 2);
      const path = { x: (start[0] + (di ? edge : start[0])) / 2, z: (start[1] + (dj ? edge : start[1])) / 2 };
      const [hx, hz] = [
        di ? Math.abs(edge - start[0]) / 2 : WAY / 2,
        dj ? Math.abs(edge - start[1]) / 2 : WAY / 2,
      ];
      if (land.isOnWinding?.(path.x, path.z, hx, hz)) return;
      out.push({ road, out: dir, cells, start, edge });
    });
  }
  return out;
}

// Whether a rectangle (middle, half sizes) of the island reaches onto the way up to its sky lift, or the square and the
// station at its end: nothing grows or stands there (skyIslands.js keeps trees, woods and crops off).
export function isOnLiftWay({ way }, x, z, hx = 0, hz = 0) {
  const [di] = DIRS[way.out];
  const [u0, u1] = [di ? way.start[0] : way.start[1], way.edge].sort((a, b) => a - b);
  const [u, v, hu, hv] = di ? [x, z, hx, hz] : [z, x, hz, hx];
  const line = di ? way.start[1] : way.start[0];
  const wide = Math.abs(u - way.edge) < SQUARE_REACH ? LIFT_STATION.wide + 4 : WAY / 2 + 0.6;
  return u + hu > u0 && u - hu < u1 && Math.abs(v - line) < hv + wide;
}

// What the ground has at a spot of the street (x, z from the middle of its middle cell): { ok, road, building, top }.
const readers = new Map(); // the last few streets' readers: every island of a street asks the same ground
export function groundReader(seed, civ, groundAt) {
  const id = seed + '|' + civ + '|' + Boolean(groundAt);
  if (!readers.has(id)) {
    if (readers.size >= 4) readers.delete(readers.keys().next().value);
    readers.set(id, newReader(seed, civ, groundAt));
  }
  return readers.get(id);
}
function newReader(seed, civ, groundAt) {
  const frame = streetFrame(seed);
  const sea = frame.wrap ? getPlanetSea(frame.base, frame.wrap) : null;
  const [ox, oz] = [frame.gx0 + W / 2, frame.gy0 + H / 2];
  const top = (x, z) => Math.max(GROUND, groundAt?.(x, z) ?? GROUND);
  const seen = new Map();
  const taken = frame.wrap ? venueRects(seed, VENUE_REACH) : [];
  const isOnVenue = (gx, gy) =>
    taken.some((r) => gx >= r.gx && gx < r.gx + r.w && gy >= r.gy && gy < r.gy + r.h);
  return (x, z) => {
    const [gx, gy] = [Math.floor(ox + x), Math.floor(oz + z)];
    const id = gy * 4194304 + gx; // planet-wide tiles: gx < 2^22
    let tile = seen.get(id);
    if (!tile) seen.set(id, (tile = readTile(gx, gy, x, z)));
    return tile;
  };
  function readTile(gx, gy, x, z) {
    const here = { ok: false, road: false, building: false, top: top(x, z) };
    if (!frame.wrap) return { ...here, ok: true };
    if (gy < groundTop(frame.base) || gy >= groundEnd(frame.base)) return here;
    const py = cellRow(frame.base, gy);
    const tile =
      py >= 0 && py < rowCount(frame.base) ? sea.planetG[py * W + mod(Math.floor(gx / W), W)] : null;
    if (!tile || UNFIT.has(tile.n))
      return { ...here, wet: tile?.n === NAMES.ocean || tile?.n === NAMES.water };
    if (hasAirports(civ) && airportColourAt(frame.base, gx, gy)) return here;
    if (hasPorts(civ) && portColourAt(frame.base, gx, gy)) return here;
    if (isOnVenue(gx, gy)) return here; // a stadium, arena or race track (venues.js), or a roadside stop (roadside.js)
    const kind = streetLayout(frame, gx, gy);
    if (kind === 'water' || kind === 'winding') return { ...here, wet: kind === 'water' };
    return { ...here, ok: kind !== 'road', road: kind === 'road', building: kind === 'bld' };
  }
}

const UNFIT = new Set([NAMES.ocean, NAMES.water, NAMES.mtn]); // planet tiles no station stands on
const isDrawn = (x, z, margin = MARGIN) =>
  Math.abs(x) < OUTER_HALF.x + margin && Math.abs(z) < OUTER_HALF.z + margin;

// The sky lift of one island: { name, colour, from [x, z] (the bottom station's middle), dir [dx, dz] (one of the four
// ways, up the line), length (tiles from station to station), low and high (the ropes' height over each station),
// floors { low, high }, ground (the bottom station's ground), road { from, to } (the short road to it, or null), way
// (the island's own part: out, cells, start, edge, in its blocks), cabins }, or null where none fits. `isles`: every
// island in the street's sky (this one too), which no rope may pass through. `index` picks its colour.
export function planSkyLift(isle, land, civ, { seed, groundAt = null, isles = [isle], index = 0 } = {}) {
  if (civ === null || civ === undefined || !seed || !land.roads.length) return null;
  const read = groundReader(seed, civ, groundAt);
  // every way off the island, each turned by each angle
  const tries = waysOut(land)
    .flatMap((way) =>
      TURNS.map((turn) => {
        const [di, dj] = DIRS[way.out];
        const out = [di * Math.cos(turn) - dj * Math.sin(turn), dj * Math.cos(turn) + di * Math.sin(turn)];
        const rim = di
          ? [isle.x + way.edge, isle.z + way.start[1]]
          : [isle.x + way.start[0], isle.z + way.edge];
        const facing = -(out[0] * rim[0] + out[1] * rim[1]) / Math.hypot(...rim);
        return { way, turn, out, rank: Math.hypot(...rim) - FACING * facing + Math.abs(turn) };
      }),
    )
    .sort((a, b) => a.rank - b.rank)
    .slice(0, TRIES);
  const rise = isle.y + 0.5 - GROUND;
  const spans = [];
  for (let span = Math.ceil(rise / SLOPE.most); span <= rise / SLOPE.least; span += Math.max(2, Math.round(span / 40))) spans.push(span); // prettier-ignore
  const off = (span) => Math.abs(Math.log(rise / span / SLOPE.best));
  spans.sort((a, b) => off(a) - off(b));
  for (const inTown of [false, true])
    for (const t of tries)
      for (const span of spans) {
        const lift = tryLift(isle, t, span, inTown, read, isles);
        if (lift) return { ...lift, name: 'Sky lift', colour: LIFT_COLOURS[index % LIFT_COLOURS.length] };
      }
  return null;
}

const TURNS = [0, 1, -1, 2, -2, 3, -3].map((k) => (k * Math.PI) / 12); // radians off straight out: up to 45°
const TRIES = 36; // ways and turns tried: those nearest the city, and heading toward it, first
const FACING = 80; // blocks nearer a way may be worth for heading straight at the city instead of away
// the far land (farLand.js): a bottom station stands within it, where the planet's roads are drawn
const FAR = { x: (FAR_STREETS.x + 0.5) * W - 4, z: (FAR_STREETS.y + 0.5) * H - 4 };

// `out`: the way the rope leaves the island, [dx, dz]; `turn`: how far that is off the way's own (radians).
function tryLift(isle, { way, turn, out }, span, inTown, read, isles) {
  const { half, wide } = LIFT_STATION;
  const [di, dj] = DIRS[way.out];
  const sign = di || dj;
  const [sin, cos] = [Math.abs(Math.sin(turn)), Math.cos(turn)];
  const overhang = OVERHANG + (LIFT_ROPE + 1) * sin; // both ropes leave the station past the rim
  const deep = 2 * half * cos + wide * sin - overhang; // how far into the island the station reaches
  const kerb = di ? way.start[0] : way.start[1];
  if (Math.abs(way.edge - kerb) < deep + 4) return null; // a square and a path before it, at least
  // the top station: the middle of its outer end `overhang` past the rim's face, on the line of the way
  const face = way.edge + sign * overhang;
  const front = di ? [isle.x + face, isle.z + way.start[1]] : [isle.x + way.start[0], isle.z + face];
  const top = [front[0] - out[0] * half, front[1] - out[1] * half];
  const high = isle.y + 0.5 + UP + LIFT_CABIN.hang;
  if (span < 12) return null;
  const length = span + 2 * half;
  const from = [top[0] + out[0] * length, top[1] + out[1] * length];
  if (Math.abs(from[0]) > FAR.x || Math.abs(from[1]) > FAR.z) return null;
  const back = sign * (deep + overhang); // the station's back, along the way's axis from the rim's face
  const lift = { from, dir: [-out[0], -out[1]], length, overhang, way: { ...way, back: way.edge - back } };
  // the bottom station's footprint: open, dry and level, and away from the drawn streets unless `inTown`; its middle
  // and corners first, which rule out most places at once
  const corners = [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]].map(([s, a]) => liftPoint(lift, s * (half + MARGIN), a * (wide + MARGIN))); // prettier-ignore
  if (corners.some(([x, z]) => !read(x, z).ok || (isDrawn(x, z) && !inTown))) return null;
  let lowest = Infinity,
    highest = -Infinity;
  for (let s = -half - MARGIN; s <= half + MARGIN; s += 1)
    for (let a = -wide - MARGIN; a <= wide + MARGIN; a += 1) {
      const [x, z] = liftPoint(lift, s, a);
      const g = read(x, z);
      if (!g.ok) return null;
      if (isDrawn(x, z) && (!inTown || g.building)) return null;
      [lowest, highest] = [Math.min(lowest, g.top), Math.max(highest, g.top)];
    }
  if (highest - lowest > 0.6) return null;
  const low = highest + UP + LIFT_CABIN.hang;
  Object.assign(lift, {
    low,
    high,
    ground: highest,
    floors: { low: highest + UP, high: high - LIFT_CABIN.hang },
  });
  // the ropes keep clear of the ground, of buildings in the drawn streets, and of every island
  for (let s = half + 2; s < length - half; s += 1) {
    const floor = liftRopeAt(lift, s) - LIFT_CABIN.hang;
    for (const a of [-LIFT_ROPE - 1, 0, LIFT_ROPE + 1]) {
      const [x, z] = liftPoint(lift, s, a);
      if (isDrawn(x, z, 0) && (!inTown || (floor < TOWN_TOP && read(x, z).building))) return null;
      if (floor < read(x, z).top + CLEAR) return null;
      if (isles.some((o) => isInIsland(o, x, z, floor, floor + LIFT_CABIN.hang + 0.5))) return null;
    }
  }
  const road = roadTo(lift, read);
  if (!road) return null;
  return { ...lift, road, cabins: shuttle(lift) };
}

// Whether a cabin between heights y0 and y1 over (x, z) would be inside island `o`.
export function isInIsland(o, x, z, y0, y1) {
  const [i, j] = [Math.round((x - o.x) / CELL), Math.round((z - o.z) / CELL)];
  o.cellsAt ??= new Map(o.shape.cells.map((c) => [c.i + ',' + c.j, c]));
  const c = o.cellsAt.get(i + ',' + j);
  return Boolean(c) && y0 < o.y + c.top + 1 + CLEAR && y1 > o.y + c.bottom - CLEAR;
}

// The short road to the bottom station: straight out of its side or its far end to the nearest of the planet's roads.
function roadTo(lift, read) {
  const { half, wide } = LIFT_STATION;
  const tries = [
    [1, 0, wide], // to the right
    [-1, 0, wide], // to the left
    [0, -1, half], // out of its far end
  ];
  let best = null;
  for (const [side, back, start] of tries)
    for (let k = start + 1; k <= start + ROAD_REACH; k++) {
      const [s, a] = back ? [-k, 0] : [0, side * k];
      const [x, z] = liftPoint(lift, s, a);
      const g = read(x, z);
      if (g.road) {
        if (!best || k - start < best.long) best = { side, back, from: start, to: k, long: k - start };
        break;
      }
      if (!g.ok) break;
    }
  if (!best) return null;
  const { side, back, from, to } = best;
  const at = (k) => liftPoint(lift, back ? -k : 0, back ? 0 : side * k);
  return { from: at(from), to: at(to + 0.5), width: 2 };
}

// The two cabins' round: up and down at once, dwelling at both ends. Rope length and time of one ride.
function shuttle({ length, low, high }) {
  const rope = Math.hypot(length, high - low);
  const ride = driveTime(rope);
  return { rope, ride, period: 2 * (DWELL + ride) };
}
function driveTime(length) {
  const ramp = (SPEED * SPEED) / ACCEL;
  return length < ramp ? 2 * Math.sqrt(length / ACCEL) : length / SPEED + SPEED / ACCEL;
}
function driven(length, t) {
  const time = driveTime(length);
  const up = Math.min(time / 2, SPEED / ACCEL);
  if (t <= up) return (ACCEL * t * t) / 2;
  if (t >= time - up) return length - (ACCEL * (time - t) ** 2) / 2;
  return (ACCEL * up * up) / 2 + ACCEL * up * (t - up);
}

// Where the two cabins are at street time t: [{ s, across, x, z, y (its floor), stopped, going ('up' or 'down') }].
// The first starts at the bottom, the second at the top; each keeps to its own rope.
export function liftCabinsAt(lift, t) {
  const { rope, ride, period } = lift.cabins;
  const now = mod(t, period);
  let share, going; // how far up the first cabin is, 0 to 1
  if (now < DWELL) [share, going] = [0, null];
  else if (now < DWELL + ride) [share, going] = [driven(rope, now - DWELL) / rope, 'up'];
  else if (now < 2 * DWELL + ride) [share, going] = [1, null];
  else [share, going] = [1 - driven(rope, now - 2 * DWELL - ride) / rope, 'down'];
  return [
    [share, LIFT_ROPE, going],
    [1 - share, -LIFT_ROPE, going && (going === 'up' ? 'down' : 'up')],
  ].map(([u, across, way]) => {
    const s = u * lift.length;
    const [x, z] = liftPoint(lift, s, across);
    return { s, across, x, z, y: liftRopeAt(lift, s) - LIFT_CABIN.hang, stopped: !way, going: way };
  });
}

const LOOK = {
  concrete: '#b3b0a8',
  steel: '#6b7480',
  dark: '#3a3f48',
  roof: '#4a5560',
  glass: '#9fc4d8',
  step: '#9a968c',
  road: '#45474c',
  paving: '#a9a59b',
};
const ROPE_THICK = 0.07;

// What stands still: both stations, their ropes, the bottom station's road and forecourt, and a strut under the top
// station where it reaches past the rim. Boxes { x, y, z, w, h, d, kind, c, yaw, pitch? } in the street's 3D
// coordinates (as `from`; y = bottom), `w` along the line (`yaw` its heading on the map).
export function skyLiftBoxes(lift) {
  const out = [];
  const yaw = Math.atan2(lift.dir[1], lift.dir[0]);
  const add = (s, across, y, long, h, wide, kind, c, pitch) => {
    const [x, z] = liftPoint(lift, s, across);
    out.push({ x, y, z, w: long, h, d: wide, kind, c, yaw, ...(pitch !== undefined && { pitch }) });
  };
  const { half, wide } = LIFT_STATION;
  station(add, lift, 0, lift.floors.low, lift.ground, false);
  station(add, lift, lift.length, lift.floors.high, lift.floors.high - UP, true);
  // under the top station's overhang, a strut back to the cliff
  add(lift.length - half + lift.overhang / 2, 0, lift.floors.high - UP - 3, lift.overhang + 0.4, 3, 2 * wide - 0.6, 'station', LOOK.concrete); // prettier-ignore
  // the forecourt by the bottom station and the road to it
  add(0, 0, lift.ground, 2 * half + 2, 0.06, 2 * wide + 2, 'station', LOOK.paving);
  if (lift.road) {
    const [[x0, z0], [x1, z1]] = [lift.road.from, lift.road.to];
    out.push({
      x: (x0 + x1) / 2,
      z: (z0 + z1) / 2,
      y: lift.ground,
      w: Math.hypot(x1 - x0, z1 - z0) + 0.4,
      h: 0.07,
      d: lift.road.width,
      kind: 'station',
      c: LOOK.road,
      yaw: Math.atan2(z1 - z0, x1 - x0),
    });
  }
  // the ropes, from station to station in short straight pieces so they hang in a curve
  const [a, b] = [half, lift.length - half];
  const pieces = Math.ceil((b - a) / 3);
  for (let n = 0; n < pieces; n++) {
    const [u, v] = [a + ((b - a) * n) / pieces, a + ((b - a) * (n + 1)) / pieces];
    const [hu, hv] = [liftRopeAt(lift, u), liftRopeAt(lift, v)];
    const long = Math.hypot(v - u, hv - hu) + 0.03;
    const pitch = Math.atan2(hv - hu, v - u);
    for (const side of [-1, 1])
      add((u + v) / 2, side * LIFT_ROPE, (hu + hv) / 2 - ROPE_THICK / 2, long, ROPE_THICK, ROPE_THICK, 'rope', LOOK.dark, pitch); // prettier-ignore
  }
  return out;
}

// A station's hall: a floor on a plinth, glass along both sides, corner posts, a roof with a stripe in the lift's
// colour, the ropes held level through it and turned round a wheel at its back.
function station(add, lift, at, floor, base, isTop) {
  const { half, wide, roof } = LIFT_STATION;
  const back = isTop ? 1 : -1; // the end away from the other station
  add(at, 0, base - (isTop ? 0 : 0.6), 2 * half, floor - base + (isTop ? 0 : 0.6), 2 * wide, 'station', LOOK.concrete); // prettier-ignore
  for (const across of [-1, 1]) {
    add(at + back * 0.6, across * (wide - 0.05), floor, 2 * half - 1.5, 0.6, 0.06, 'glass', LOOK.glass);
    for (const along of [-1, 1])
      add(at + along * (half - 0.12), across * (wide - 0.12), floor, 0.18, roof, 0.18, 'station', LOOK.steel);
    add(at, across * wide, floor + roof, 2 * half + 0.2, 0.22, 0.12, 'station', lift.colour);
  }
  add(at, 0, floor + roof, 2 * half + 0.3, 0.2, 2 * wide + 0.1, 'station', LOOK.roof);
  add(at + back * (half - 0.5), 0, floor, 0.9, roof, 2 * wide - 0.3, 'station', LOOK.concrete); // the back wall
  add(at, 0, floor, 2 * half - 1.6, 0.12, 0.8, 'station', LOOK.step); // the platform between the cabins
  const rope = floor + LIFT_CABIN.hang;
  for (const side of [-1, 1]) add(at, side * LIFT_ROPE, rope - ROPE_THICK / 2, 2 * half, ROPE_THICK, ROPE_THICK, 'rope', LOOK.dark); // prettier-ignore
  add(at + back * (half - 1.2), 0, rope - 0.05, 1.2, 0.1, 2 * LIFT_ROPE + 0.4, 'station', LOOK.dark); // the wheel
}

// What a sky lift takes of the land at both ends, as turned rectangles { x, z (middle), dir [dx, dz] (its long way), half
// (along), wide (across) } in the street's 3D coordinates: on the ground the bottom station with its forecourt and the road to
// it; on the island the top station. Nothing may grow or stand there (`isUnderFootprint`).
export function liftFootprints(lift) {
  const { half, wide } = LIFT_STATION;
  const [bx, bz] = liftPoint(lift, 0);
  const ground = [{ x: bx, z: bz, dir: lift.dir, half: half + 1, wide: wide + 1 }];
  if (lift.road) ground.push(roadFootprint(lift.road));
  const [tx, tz] = liftPoint(lift, lift.length);
  return { ground, top: [{ x: tx, z: tz, dir: lift.dir, half: half + 0.4, wide: wide + 0.4 }] };
}
// The rectangle of a short straight road { from, to, width }.
export function roadFootprint({ from: [x0, z0], to: [x1, z1], width }) {
  const long = Math.hypot(x1 - x0, z1 - z0) || 1;
  return {
    x: (x0 + x1) / 2,
    z: (z0 + z1) / 2,
    dir: [(x1 - x0) / long, (z1 - z0) / long],
    half: long / 2 + 0.2,
    wide: width / 2,
  };
}
// Whether anything reaching `reach` from spot (x, z) would be inside one of the rectangles.
export function isUnderFootprint(rects, x, z, reach = 0) {
  return rects.some(({ x: cx, z: cz, dir: [dx, dz], half, wide }) => {
    const [ox, oz] = [x - cx, z - cz];
    return Math.abs(ox * dx + oz * dz) < half + reach && Math.abs(oz * dx - ox * dz) < wide + reach;
  });
}

// What a cabin is made of, as [forward, up from its floor, length, height, width, colour] boxes about its middle, in
// tiles and blocks; `stripe` takes the lift's colour.
export const LIFT_CABIN_PARTS = [
  [0, 0, LIFT_CABIN.len, 0.55, LIFT_CABIN.width, 'stripe'],
  [0, 0.55, LIFT_CABIN.len * 0.97, 0.75, LIFT_CABIN.width * 0.97, '#2a3644'],
  [0, 1.3, LIFT_CABIN.len, 0.4, LIFT_CABIN.width, '#e9e6df'],
  [0, LIFT_CABIN.height, 0.6, 0.25, 0.5, LOOK.steel], // the carriage on the rope
  [0, LIFT_CABIN.height + 0.25, 0.14, LIFT_CABIN.hang - LIFT_CABIN.height - 0.25, 0.14, LOOK.dark], // its hanger
];
