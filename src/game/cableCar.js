// Cable cars over mountains on civilized planets: one to every main summit too steep for a road (mountainRoutes.js
// `bare`), straight over the top from the foot road on one side to the foot road on the other. Stations stand over the
// foot road at both ends, on the summit and, on a long line, on the way; towers standing on the ground hold a rope each
// way, which follows the mountain a cabin's height and more above it. Cabins go round and round, stopping at every
// station. Planned once per range in planet-wide street tiles, so every street shows its part of the same line.
// Heights are blocks above flat land. No DOM; nothing here is saved.
import { W, H, NAMES, streetFrame, groundTop, groundEnd } from './world.js';
import { insideMountain, FOOT } from './mountains.js';
import { rangeAt, climbAt, landAt } from './mountainRoutes.js';

export const CABIN = { len: 1, width: 0.8, height: 0.8, hang: 1.35 }; // tiles and blocks; `hang` = rope to its floor
export const CLEAR = CABIN.hang + 1.15; // the rope stays this far above the ground: a cabin's floor over a head
export const ROPE = 1.1; // tiles from the line's middle to each rope: cabins keep right
const DECK = 2.4; // an end station's floor, over the foot road: 7 m, room for anyone below
const AT_STATION = CABIN.hang + 0.1; // the rope over a station's floor
export const STATION = { half: 2, wide: 2.3, roof: 1.9 }; // tiles along and across from its middle; floor to roof
const TOWER = 4.5; // blocks: no tower holds the rope lower than this over its foot
const SPAN = 14; // tiles between towers at most
const SAG = 0.004; // of a span's length squared: how far the rope hangs down in the middle
const STEEPS = [1, 1.5, 2, 2.5, 3]; // blocks a tile: how steep a rope may be, the gentlest that will do
const NEAR_TOP = 0.6; // of the summit's height: a line passing lower than this beside it misses the mountain
const TALLEST = 24; // blocks: a line whose stations would have to stand higher over the ground is not built
const SHIFTS = [0, 3, -3, 6, -6, 9, -9, 12, -12]; // tiles beside the summit a line may pass
const BETWEEN = 45; // tiles between two stations that get another between them
const CORRIDOR = 3; // tiles each side of a line kept free of buildings and trees
const APART = 10; // tiles between two lines
const LONGEST = 260;
const SPEED = 2.4; // tiles a second: 26 km/h
const ACCEL = 0.8;
const DWELL = 4; // seconds at a station
const HEADWAY = 14; // seconds between cabins, at least
const COLOURS = ['#c0392b', '#2e6fb5', '#e0a030', '#2f8a4c'];
const PLANET_W = W * W;
const mod = (v, n) => ((v % n) + n) % n;

// Planet-wide tile `along` the line and `across` from its middle.
const tileOf = (line, along, across) =>
  line.axis === 'ns' ? [line.centre + across, along] : [along, line.centre + across];

// The highest ground across a cabin's way at tile `along` (both ropes' cabins fit within two tiles of the middle).
function landAcross(base, line, along) {
  let top = 0;
  for (let across = -2; across <= 2; across++)
    top = Math.max(top, landAt(base, ...tileOf(line, along, across)));
  return top;
}

// How far a line may run each way from tile `along`: out to the range's border over its foot road, or null when it
// leaves the mountain any other way (along a foot road, past a pole).
function footFrom(base, line, along, step) {
  for (let a = along, low = 0; Math.abs(a - along) < LONGEST; a += step) {
    const deep = insideMountain(base, ...tileOf(line, a, 0));
    if (deep < 0) return low <= FOOT ? a - step : null;
    low = deep < FOOT ? low + 1 : 0;
    if (low > FOOT) return null;
  }
  return null;
}

// A station with its middle at `at`, or null where a road is in its place.
function stationAt(base, line, at, kind) {
  let top = kind === 'foot' ? DECK : 0,
    low = Infinity;
  for (let a = Math.floor(at) - STATION.half; a < Math.floor(at) + STATION.half; a++)
    for (let across = -2; across <= 2; across++) {
      const tile = tileOf(line, a, across);
      if (climbAt(base, ...tile)) return null;
      const land = landAt(base, ...tile);
      top = Math.max(top, land + 0.2);
      low = Math.min(low, land);
    }
  return { at, kind, floor: top, low };
}

// The straight line through (or just beside) a summit with the gentlest rope and then the lowest stations: { axis,
// centre, from, to, stations, land, steep, height }, or null.
function bestLine(base, summit, others) {
  const lines = ['ns', 'ew'].flatMap((axis) =>
    SHIFTS.map((shift) => lineBeside(base, summit, axis, shift, others)),
  );
  for (const steep of STEEPS) {
    let best = null;
    for (const line of lines) {
      if (!line) continue;
      const stations = raised(line, steep);
      const height = Math.max(...stations.map((o) => o.floor - o.low));
      if (height <= TALLEST && (!best || height < best.height)) best = { ...line, stations, steep, height };
    }
    if (best) return best;
  }
  return null;
}

// The line on `axis`, `shift` tiles beside a summit, with its stations at their lowest; null where none can run.
function lineBeside(base, summit, axis, shift, others) {
  const [middle, along] = axis === 'ns' ? [summit.gx, summit.gy] : [summit.gy, summit.gx];
  const line = { axis, centre: middle + shift };
  if (insideMountain(base, ...tileOf(line, along, 0)) < FOOT) return null;
  const [first, last] = [footFrom(base, line, along, -1), footFrom(base, line, along, 1)];
  if (first === null || last === null || last - first > LONGEST) return null;
  const [from, to] = [first, last + 1];
  if (others.some((o) => tooNear(o, { ...line, from, to }))) return null;
  const land = Array.from({ length: to - from }, (_, k) => landAcross(base, line, from + k));
  if (Math.max(...land) < NEAR_TOP * summit.h) return null;
  const stations = stationsOn(base, line, from, to, land);
  return stations && { ...line, from, to, land, stations };
}

function tooNear(a, b) {
  if (a.axis === b.axis)
    return Math.abs(a.centre - b.centre) < APART && a.from < b.to + APART && b.from < a.to + APART;
  const [ns, ew] = a.axis === 'ns' ? [a, b] : [b, a];
  const x = ew.from + mod(ns.centre - ew.from + APART, PLANET_W) - APART;
  return x < ew.to + APART && ew.centre > ns.from - APART && ew.centre < ns.to + APART;
}

// Stations at both feet, on the highest point and, where two are far apart, on the levellest ground about half-way.
function stationsOn(base, line, from, to, land) {
  const ends = [from + STATION.half, to - STATION.half].map((at) => stationAt(base, line, at, 'foot'));
  let peak = STATION.half * 2 + 2;
  for (let k = peak; k < land.length - peak; k++) if (land[k] > land[peak]) peak = k;
  const top = stationAt(base, line, from + peak + 1, 'summit');
  if (ends.some((s) => !s) || !top || top.at - ends[0].at < 10 || ends[1].at - top.at < 10) return null;
  const out = [ends[0]];
  for (const next of [top, ends[1]]) {
    const before = out.at(-1);
    const stops = Math.floor((next.at - before.at) / BETWEEN);
    for (let n = 1; n <= stops; n++) {
      const about = Math.round(before.at + ((next.at - before.at) * n) / (stops + 1));
      const found = [];
      for (let at = about - 7; at <= about + 7; at++) {
        const s = stationAt(base, line, at, 'middle');
        if (s) found.push(s);
      }
      found.sort(
        (a, b) => a.floor - a.low - (b.floor - b.low) || Math.abs(a.at - about) - Math.abs(b.at - about),
      );
      if (found.length) out.push(found[0]);
    }
    out.push(next);
  }
  return out;
}

// The least height the rope needs over tile k of a line: more than a cabin's, or just that beside a platform (the
// whole tile within a tile of its edge: a steep rope runs past the tile's far side lower than over its middle).
const clearance = (from, k, stations) =>
  stations.some((s) => Math.abs(from + k + 0.5 - s.at) < STATION.half + 0.5) ? CABIN.hang + 0.1 : CLEAR;

// A line's stations, each lifted until a rope no steeper than `steep` clears the ground on its way out: a lift tower at
// the foot of a cliff, like real valley stations.
function raised({ from, land, stations }, steep) {
  return stations.map((s) => {
    let { floor } = s;
    land.forEach((ground, k) => {
      const off = Math.abs(from + k + 0.5 - s.at) - STATION.half - 0.5; // platform's edge to the tile's near side
      if (off < -0.5) return;
      const rope = ground + clearance(from, k, stations) - steep * Math.max(0, off);
      floor = Math.max(floor, rope - AT_STATION);
    });
    return { ...s, floor };
  });
}

const sagAt = (a, b, at) => 4 * SAG * (at - a.at) * (b.at - at);
// The rope's height between two supports.
const between = (a, b, at) => a.top + ((b.top - a.top) * (at - a.at)) / (b.at - a.at) - sagAt(a, b, at);

// The rope's supports along a line: [{ at, top, land?, tower }]: each station's two edges, and towers where the rope
// would come too near the ground or hang too far. `need(at)` is the least height that both clears the ground and lets
// the rope reach every tile without being steeper than the line allows.
function supportsOf(base, line) {
  const { from, land, stations, steep } = line;
  const edges = stations.flatMap((s) =>
    [-STATION.half, STATION.half].map((d) => ({ at: s.at + d, top: s.floor + AT_STATION, tower: false })),
  );
  const inStation = (at) => stations.some((s) => Math.abs(at - s.at) < STATION.half + 0.01);
  const need = (at) => {
    let top = 0;
    for (let k = 0; k < land.length; k++) {
      const middle = from + k + 0.5;
      if (inStation(middle)) continue;
      top = Math.max(
        top,
        land[k] + clearance(from, k, stations) - steep * Math.max(0, Math.abs(at - middle) - 0.5),
      );
    }
    return top;
  };
  const canStand = (at) =>
    !inStation(at) && [-1, 0, 1].every((d) => !climbAt(base, ...tileOf(line, Math.floor(at), d)));
  // how far the rope between two supports lies too low at a tile: at its middle and near both its edges
  const shortAt = (a, b, at) =>
    Math.max(
      ...[-0.45, 0, 0.45]
        .map((d) => at + d)
        .filter((v) => v > a.at && v < b.at)
        .map((v) => need(v) - between(a, b, v)),
    );
  const lowest = (list) => list.reduce((w, t) => (t.short > (w?.short ?? 0.01) ? t : w), null);
  const supports = [...edges];
  let i = 1;
  while (i < supports.length) {
    const [a, b] = [supports[i - 1], supports[i]];
    const isStation = stations.some((s) => s.at > a.at && s.at < b.at);
    const tiles = [];
    for (let at = Math.floor(a.at) + 0.5; at < b.at && !isStation; at += 1)
      if (at > a.at) tiles.push({ at, short: shortAt(a, b, at) });
    const free = tiles.filter(({ at }) => at - a.at >= 0.4 && b.at - at >= 0.4 && canStand(at));
    const middle = (a.at + b.at) / 2;
    const tooWide = b.at - a.at > SPAN && !lowest(tiles);
    const place =
      lowest(free) ??
      (tooWide ? free.toSorted((p, q) => Math.abs(p.at - middle) - Math.abs(q.at - middle))[0] : null);
    if (place) {
      const foot = land[Math.floor(place.at) - from];
      const top = Math.max(need(place.at) + 0.3, foot + TOWER);
      supports.splice(i, 0, { at: place.at, top, land: foot, tower: true });
    } else if (lowest(tiles) && (a.tower || b.tower)) {
      // too low where no tower can stand (a road runs there): the towers beside it reach higher instead
      const more = lowest(tiles).short + 0.1;
      for (const s of [a, b]) if (s.tower) s.top += more;
    } else {
      i++;
      continue;
    }
    i = Math.max(1, i - 1); // a change may let the rope before it be looked at again
  }
  return supports;
}

// How high the rope hangs at `along` the line.
export function ropeAt(line, along) {
  const { supports, stations } = line;
  const at = Math.max(supports[0].at, Math.min(supports.at(-1).at, along));
  const station = stations.find((s) => Math.abs(at - s.at) <= STATION.half);
  if (station) return station.floor + AT_STATION;
  const i = supports.findIndex((s) => s.at >= at);
  return between(supports[i - 1], supports[i], at);
}

// The cable cars of a range, planned the first time someone comes near it.
const planned = new WeakMap();
function linesOf(base, range) {
  if (!planned.has(range)) {
    const lines = [];
    for (const summit of range.laid().bare) {
      const line = bestLine(base, summit, lines);
      if (!line) continue;
      const id = `${line.axis}:${line.centre}:${line.from}`;
      Object.assign(line, {
        id,
        name: `Cable car ${lines.length + 1}`,
        colour: COLOURS[lines.length % COLOURS.length],
      });
      line.supports = supportsOf(base, line);
      line.round = roundTrip(line);
      lines.push(line);
    }
    planned.set(range, lines);
  }
  return planned.get(range);
}

// The cable cars that come within `reach` planet tiles of the street with frame `frame`, each with `offset` [x, z]:
// where planet-wide tile (0, 0) lies in that street's tiles, on the side of the globe nearest to it.
export function cableCarsNear(frame, reach = 0) {
  if (!frame.wrap) return [];
  const found = new Map();
  for (let dy = -reach; dy <= reach; dy++)
    for (let dx = -reach; dx <= reach; dx++) {
      const [gx, gy] = [frame.gx0 + dx * W, frame.gy0 + dy * H];
      const range = gy >= groundTop(frame.base) && gy < groundEnd(frame.base) && rangeAt(frame.base, gx, gy);
      if (!range) continue;
      for (const line of linesOf(frame.base, range)) found.set(line.id, line);
    }
  return [...found.values()].map((line) => {
    const x = line.axis === 'ns' ? line.centre : (line.from + line.to) / 2;
    const turns = Math.round((frame.gx0 + W / 2 - x) / PLANET_W);
    return { ...line, offset: [turns * PLANET_W - frame.gx0, -frame.gy0] };
  });
}

// The timetable of one cabin's round trip: { length, time, legs: [{ t, s, length }] }, `s` tiles round the loop (out
// along one rope, round the wheel, back along the other). It stops in the middle of every station, both ways.
const WHEEL = 1; // tiles past an end station's middle where the ropes turn round
function roundTrip(line) {
  const [a, b] = [line.stations[0].at, line.stations.at(-1).at];
  const way = b - a + 2 * WHEEL;
  const half = Math.PI * ROPE;
  const stops = [
    ...line.stations.map((s) => s.at - a + WHEEL),
    ...line.stations.map((s) => way + half + (b - s.at) + WHEEL).reverse(),
  ];
  const loop = 2 * (way + half);
  let t = 0;
  const legs = stops.map((s, i) => {
    const length = i + 1 < stops.length ? stops[i + 1] - s : loop - s + stops[0];
    const leg = { t, s, length };
    t += DWELL + driveTime(length);
    return leg;
  });
  return { way, half, loop, time: t, legs, start: a - WHEEL, cabins: Math.max(1, Math.floor(t / HEADWAY)) };
}
// Speeding up, cruising and slowing down over `length` tiles: how long it takes, and how far it is after `t` seconds.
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

// Where a line's cabins are at time t: [{ along, across, rope, turn, stopped }]: planet-wide tiles along the line and
// from its middle, the rope's height there, and `turn` the way it faces as an angle from the line's way (radians).
export function cabinsAt(line, t) {
  const { way, half, loop, time, legs, start, cabins } = line.round;
  return Array.from({ length: cabins }, (_, k) => {
    const now = mod(t + (k * time) / cabins, time);
    const leg = legs.findLast((l) => l.t <= now);
    const since = now - leg.t - DWELL;
    const s = mod(leg.s + (since > 0 ? driven(leg.length, since) : 0), loop);
    let along, across, turn;
    if (s <= way) [along, across, turn] = [start + s, ROPE, 0];
    else if (s < way + half) {
      const a = (s - way) / ROPE;
      [along, across, turn] = [start + way + Math.sin(a) * ROPE, Math.cos(a) * ROPE, -a];
    } else if (s <= 2 * way + half) [along, across, turn] = [start + way - (s - way - half), -ROPE, Math.PI];
    else {
      const a = (s - 2 * way - half) / ROPE;
      [along, across, turn] = [start - Math.sin(a) * ROPE, -Math.cos(a) * ROPE, Math.PI - a];
    }
    return { along, across, rope: ropeAt(line, along), turn, stopped: since <= 0 };
  });
}

// A street's ground with the way under its cable cars cleared: no building stands and no tree grows there.
export function cableLand(g, seed, look) {
  const frame = streetFrame(seed);
  const lines = cableCarsNear(frame);
  if (!lines.length) return g;
  return g.map((cell, i) => {
    if (cell.n !== NAMES.bld && cell.n !== NAMES.grass) return cell;
    const [x, y] = [i % W, Math.floor(i / W)];
    const under = lines.some((line) => {
      const [along, across] = onLine(line, x + 0.5, y + 0.5);
      return Math.abs(across) <= CORRIDOR && along > line.from - 1 && along < line.to + 1;
    });
    if (!under) return cell;
    const open =
      cell.n === NAMES.bld
        ? { n: NAMES.grass, c: look.park[i % look.park.length], label: 'cable car way' }
        : cell;
    return { ...open, noTree: true, noPlant: true, noFeature: true };
  });
}

// A point of the street in a line's own terms: [along, across from its middle].
export function onLine(line, x, z) {
  const [gx, gz] = [x - line.offset[0], z - line.offset[1]];
  return line.axis === 'ns' ? [gz, gx - line.centre - 0.5] : [gx, gz - line.centre - 0.5];
}
// …and back: the street's [x, z] of a place on the line.
export function offLine(line, along, across) {
  const side = line.centre + 0.5 + across;
  return line.axis === 'ns'
    ? [side + line.offset[0], along + line.offset[1]]
    : [along + line.offset[0], side + line.offset[1]];
}

const LOOK = {
  concrete: '#b3b0a8',
  steel: '#6b7480',
  dark: '#3a3f48',
  roof: '#4a5560',
  glass: '#9fc4d8',
  step: '#9a968c',
};
const FLOOR = 0.25; // a platform's thickness
const ARM = ROPE + 0.35; // a tower's crossbar, from the middle

// The parts of the street's cable cars that stand still, as boxes in the street's tiles { x, y, z, w, h, d, kind, c,
// yaw?, pitch? } (as elevatedBoxes; y = bottom, `ground` the top of flat ground): stations, at the foot on columns with
// a lift up from the foot road, towers with a crossbar and rope wheels, and the two ropes. Each street gives
// the parts whose middle lies on it, so neighbours never draw one twice.
export function cableCarBoxes(seed, civ, ground, rows = H) {
  if (civ === null || civ === undefined) return [];
  const out = [];
  for (const line of cableCarsNear(streetFrame(seed))) {
    const ns = line.axis === 'ns';
    // a box `long` along the line and `wide` across it, with its middle at (along, across)
    const add = (along, across, y, long, h, wide, kind, c, pitch) => {
      const [x, z] = offLine(line, along, across);
      if (x < 0 || z < 0 || x >= W || z >= rows) return;
      const box = { x, y: ground + y, z, h, kind, c };
      if (pitch === undefined) out.push({ ...box, w: ns ? wide : long, d: ns ? long : wide });
      else out.push({ ...box, w: long, d: wide, yaw: ns ? Math.PI / 2 : 0, pitch });
    };
    for (const s of line.stations) addStation(add, line, s);
    for (const s of line.supports) if (s.tower) addTower(add, s);
    addRopes(add, line);
  }
  return out;
}

function addStation(add, line, s) {
  const { half, wide, roof } = STATION;
  const { at, floor, low, kind } = s;
  add(at, 0, floor - FLOOR, 2 * half, FLOOR, 2 * wide, 'station', LOOK.concrete);
  // over the foot road the platform stands on corner columns and a lift shaft, so the road runs on underneath
  if (kind === 'foot') {
    for (const along of [-1, 1])
      for (const across of [-1, 1])
        add(
          at + along * (half - 0.2),
          across * (wide - 0.2),
          0,
          0.3,
          floor - FLOOR,
          0.3,
          'station',
          LOOK.concrete,
        );
    const inward = at < (line.from + line.to) / 2 ? 1 : -1;
    add(at + inward * (half - 0.6), 0, 0, 0.9, floor - FLOOR, 0.9, 'station', line.colour);
  } else if (floor - FLOOR > low)
    add(at, 0, low, 2 * half - 0.2, floor - FLOOR - low, 2 * wide - 0.2, 'station', LOOK.concrete);
  // the hall: glass along both sides, posts at the corners, a roof with a stripe in the line's colour
  for (const across of [-1, 1]) {
    add(at, across * (wide - 0.05), floor, 2 * half - 0.3, 0.45, 0.06, 'glass', LOOK.glass);
    for (const along of [-1, 1])
      add(at + along * (half - 0.1), across * (wide - 0.1), floor, 0.14, roof, 0.14, 'station', LOOK.steel);
    add(at, across * wide, floor + roof, 2 * half + 0.2, 0.18, 0.1, 'station', line.colour);
  }
  add(at, 0, floor + roof, 2 * half + 0.2, 0.18, 2 * wide, 'station', LOOK.roof);
  // the platform between the ropes, and a big wheel turning the rope round at an end
  add(at, 0, floor, 2 * half - 1.4, 0.12, 0.7, 'station', LOOK.step);
  if (kind === 'foot') add(at, 0, floor + AT_STATION, 2 * ROPE - 0.3, 0.08, 2 * ROPE, 'station', LOOK.dark);
}

function addTower(add, { at, top, land }) {
  const height = top - land;
  const thick = height > 16 ? 0.55 : 0.36;
  add(at, 0, land - 0.3, thick + 0.5, 0.5, thick + 0.5, 'tower', LOOK.concrete); // its foundation
  add(at, 0, land, thick, height + 0.25, thick, 'tower', LOOK.steel);
  add(at, 0, top + 0.12, 0.22, 0.22, 2 * ARM, 'tower', LOOK.steel);
  for (const side of [-1, 1]) add(at, side * ROPE, top, 0.7, 0.12, 0.12, 'tower', LOOK.dark); // the rope's wheels
}

const ROPE_THICK = 0.06;
function addRopes(add, line) {
  const [from, to] = [line.stations[0].at, line.stations.at(-1).at];
  // from one support to the next in short straight pieces, so the ropes hang in a curve and never miss a tower
  const marks = [from, ...line.supports.map((s) => s.at).filter((v) => v > from && v < to), to];
  for (let i = 1; i < marks.length; i++) {
    const [a, b] = [marks[i - 1], marks[i]];
    const pieces = Math.ceil((b - a) / 2);
    for (let n = 0; n < pieces; n++) {
      const [u, v] = [a + ((b - a) * n) / pieces, a + ((b - a) * (n + 1)) / pieces];
      const [hu, hv] = [ropeAt(line, u), ropeAt(line, v)];
      const long = Math.hypot(v - u, hv - hu) + 0.02;
      const pitch = Math.atan2(hv - hu, v - u);
      for (const side of [-1, 1])
        add(
          (u + v) / 2,
          side * ROPE,
          (hu + hv) / 2 - ROPE_THICK / 2,
          long,
          ROPE_THICK,
          ROPE_THICK,
          'rope',
          LOOK.dark,
          pitch,
        );
    }
  }
}

// What a cabin is made of, as [forward, up from its floor, length, height, width, colour] boxes about its middle, in
// tiles and blocks; `stripe` takes the line's colour.
export const CABIN_PARTS = [
  [0, 0, CABIN.len, 0.3, CABIN.width, 'stripe'],
  [0, 0.3, CABIN.len * 0.96, 0.36, CABIN.width * 0.96, '#2a3644'],
  [0, 0.66, CABIN.len, 0.14, CABIN.width, '#e9e6df'],
  [0, CABIN.height, 0.1, CABIN.hang - CABIN.height, 0.1, LOOK.dark], // the hanger up to the rope
];
