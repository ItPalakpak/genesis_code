// Sky ferries: where no sky lift's rope fits (skyLift.js: the ground beneath is sea, or the island's roads lie too far
// out), airships link the island to the ground instead. A sky port on the island, on an open cell beside a road, and
// one on the ground, on open, level, dry land beside one of the planet's roads, each with a pad of two berths, a
// mooring mast at each berth and a small terminal. Two airships shuttle between them, each in its own lane: up off the
// pad, across at cruising height, and down onto the other. Coordinates as skyLift.js: the street's 3D x, z (blocks from
// the middle of its middle cell) and y. No DOM; nothing here is saved.
import { W, H } from './world.js';
import { CELL, DIRS, isUrban } from './islandLand.js';
import { OUTER_HALF } from './viewRange.js';
import { FAR_STREETS } from './farLand.js';
import { groundReader, isInIsland, roadFootprint, LIFT_COLOURS } from './skyLift.js';

export const AIRSHIP = { len: 7.4, wide: 3, tall: 3, gondola: 1.4 }; // tiles and blocks; `gondola` = its cabin's height
export const PORT = { half: 6, wide: 5, berth: 2.7 }; // the pad: tiles along and across from its middle; berths from it
const LIFT = 14; // blocks a ship rises straight up off the island's pad before setting off
const OVER = 30; // blocks over the ground pad where a ship stops to come straight down
const CRUISE = 4.5; // tiles a second
const CLIMB = 1.6; // blocks a second, up or down
const DWELL = 20; // seconds at each pad
const ROAD_REACH = 16;
const MARGIN = 1.5;
const STEP = 5; // tiles between the ground spots tried
const FAR = { x: (FAR_STREETS.x + 0.5) * W - 6, z: (FAR_STREETS.y + 0.5) * H - 6 };
const ON_PAD = 0.3; // a pad's top over its ground
const mod = (v, n) => ((v % n) + n) % n;

const isDrawn = (x, z, margin = MARGIN) =>
  Math.abs(x) < OUTER_HALF.x + margin && Math.abs(z) < OUTER_HALF.z + margin;

// The island's sky port: on the open, level cell beside a straight road no wider than a main road that lies nearest the
// street's middle. { cell, side (DIRS index of its road), x, z (the pad's middle, in the island's blocks) }, or null.
const PORT_ROAD = 4; // the widest road a port's cell may lie beside: its pad keeps to the cell
function islandPort(isle, land) {
  let best = null;
  for (const c of land.cells) {
    if (!c.isLevel || c.top !== 0 || c.use === 'pond' || isUrban(c) || c.use === 'lift') continue;
    const side = c.sides.findIndex((width, n) => width > 0 && width <= PORT_ROAD && !c.bent[n]);
    if (side < 0) continue;
    const [x, z] = [c.i * CELL, c.j * CELL];
    if (land.isOnWinding?.(x, z, CELL / 2, CELL / 2)) continue;
    const far = Math.hypot(isle.x + x, isle.z + z);
    if (!best || far < best.far) best = { cell: c, side, x, z, far };
  }
  if (!best) return null;
  // the pad keeps a block from the road's pavement, whichever way it lies
  const [di, dj] = DIRS[best.side];
  const room = CELL / 2 - best.cell.sides[best.side] / 2 - 1.5; // middle of the cell to a block off the pavement
  const back = Math.max(0, Math.max(PORT.half, PORT.wide) - room);
  return { ...best, x: best.x - di * back, z: best.z - dj * back };
}

// The sky ferry of one island: { name, colour, top { x, y, z } and bottom { x, y, z } (the pads' middles, y their tops),
// along (the pads' long way: [dx, dz], the same at both ends), port (the island's: cell, side, x, z in its blocks), road
// { from, to, width } (the short road to the ground pad), legs, ships }, or null where no ground has room.
export function planSkyFerry(isle, land, civ, { seed, groundAt = null, isles = [isle], index = 0 } = {}) {
  if (civ === null || civ === undefined || !seed || !land.roads.length) return null;
  const port = islandPort(isle, land);
  if (!port) return null;
  const top = { x: isle.x + port.x, y: isle.y + 0.5 + ON_PAD, z: isle.z + port.z };
  const read = groundReader(seed, civ, groundAt);
  const spots = [];
  for (let x = -FAR.x; x <= FAR.x; x += STEP)
    for (let z = -FAR.z; z <= FAR.z; z += STEP)
      spots.push({ at: [x, z], away: Math.hypot(x - top.x, z - top.z) });
  spots.sort((a, b) => a.away - b.away);
  // out in the far land beside a road first, then in the drawn streets' open land; with no road near, any open
  // land; and with no land at all, a floating pad on the sea
  for (const mode of MODES)
    for (const { at: spot } of spots) {
      const ferry = tryFerry(isle, top, port, spot, mode, read, isles);
      if (ferry)
        return { ...ferry, mode, name: 'Sky ferry', colour: LIFT_COLOURS[index % LIFT_COLOURS.length] };
    }
  return null;
}
const MODES = ['far', 'town', 'bare', 'sea'];
export const SEA_TOP = 1; // the sea's level, as the far land's (farLand.js WATER_TOP)

function tryFerry(isle, top, port, [x, z], mode, read, isles) {
  const [isSea, needsRoad] = [mode === 'sea', mode === 'far' || mode === 'town'];
  if (mode === 'far' && isDrawn(x, z, PORT.half + MARGIN)) return null;
  // the pads lie along the way between them, rounded to the nearest of the four ways
  const [dx, dz] = [top.x - x, top.z - z];
  const along = Math.abs(dx) > Math.abs(dz) ? [Math.sign(dx), 0] : [0, Math.sign(dz) || 1];
  const at = (s, a) => [x + along[0] * s - along[1] * a, z + along[1] * s + along[0] * a];
  const fits = (px, pz) => {
    const g = read(px, pz);
    return isSea ? g.wet : g.ok && !(isDrawn(px, pz, 0) && g.building);
  };
  const corners = [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]].map(([s, a]) => at(s * (PORT.half + MARGIN), a * (PORT.wide + MARGIN))); // prettier-ignore
  if (!corners.every(([px, pz]) => fits(px, pz))) return null;
  let lowest = Infinity,
    highest = -Infinity;
  for (let s = -PORT.half - MARGIN; s <= PORT.half + MARGIN; s += 1)
    for (let a = -PORT.wide - MARGIN; a <= PORT.wide + MARGIN; a += 1) {
      const [px, pz] = at(s, a);
      if (!fits(px, pz)) return null;
      const { top: h } = read(px, pz);
      [lowest, highest] = [Math.min(lowest, h), Math.max(highest, h)];
    }
  if (!isSea && highest - lowest > 0.6) return null;
  const ground = isSea ? SEA_TOP : highest;
  const bottom = { x, y: ground + ON_PAD + (isSea ? 0.4 : 0), z };
  const road = needsRoad ? roadTo(at, read) : null;
  if (needsRoad && !road) return null;
  const legs = legsOf(isle, top, bottom);
  // the way down keeps clear of every island and of the ground
  const [a, b] = [legs.path[2], legs.path[3]];
  for (let k = 0; k < 40; k++) {
    const u = k / 40;
    const [px, py, pz] = [a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, a.z + (b.z - a.z) * u];
    for (const side of [-1, 1]) {
      const [qx, qz] = [px - along[1] * side * PORT.berth, pz + along[0] * side * PORT.berth];
      if (Math.max(read(qx, qz).top, SEA_TOP) + 4 > py) return null;
      if (isles.some((o) => isInIsland(o, qx, qz, py - AIRSHIP.gondola - 1, py + AIRSHIP.tall + 1)))
        return null;
    }
  }
  return { top, bottom, along, port, road, legs, ships: legs.ships, ground };
}

// The short road to the ground pad: straight out of one of its sides to the nearest of the planet's roads.
function roadTo(at, read) {
  let best = null;
  for (const [s, a, start] of [
    [0, 1, PORT.wide],
    [0, -1, PORT.wide],
    [1, 0, PORT.half],
    [-1, 0, PORT.half],
  ])
    for (let k = start + 1; k <= start + ROAD_REACH; k++) {
      const g = read(...at(s * k, a * k));
      if (g.road) {
        if (!best || k - start < best.long) best = { s, a, start, k, long: k - start };
        break;
      }
      if (!g.ok) break;
    }
  if (!best) return null;
  const { s, a, start, k } = best;
  return { from: at(s * start, a * start), to: at(s * (k + 0.5), a * (k + 0.5)), width: 2 };
}

// A ship's way from the island down to the ground: straight up off the pad to over the island's highest ground, across
// at that height to past its rim, down at a slant to over the ground pad, and straight down onto it. `path` [5 points],
// `times` of its four legs, and the time one crossing takes (`ride`).
function legsOf(isle, top, bottom) {
  const cruise = isle.y + Math.max(...isle.shape.cells.map((c) => c.top)) + LIFT;
  const way = Math.hypot(bottom.x - top.x, bottom.z - top.z);
  const [ux, uz] = [(bottom.x - top.x) / way, (bottom.z - top.z) / way];
  let out = 0; // how far across it is past the rim
  while (out < way && isInIsland(isle, top.x + ux * out, top.z + uz * out, cruise - 60, cruise))
    out += CELL / 2;
  out = Math.min(way, out + CELL);
  const path = [
    top,
    { ...top, y: cruise },
    { x: top.x + ux * out, y: cruise, z: top.z + uz * out },
    { ...bottom, y: bottom.y + OVER },
    bottom,
  ];
  const dist = (p, q) => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
  const times = [(cruise - top.y) / CLIMB, dist(path[1], path[2]) / CRUISE, dist(path[2], path[3]) / CRUISE, OVER / CLIMB]; // prettier-ignore
  const ride = times.reduce((a, b) => a + b, 0);
  return { path, times, ride, ships: { ride, period: 2 * (DWELL + ride) } };
}

// Smooth from 0 to 1 over a leg: slow off, slow on.
const ease = (u) => u * u * (3 - 2 * u);
const turnTo = (a, b, u) => a + (mod(b - a + Math.PI, 2 * Math.PI) - Math.PI) * u; // the short way round
const TURNING = 6; // seconds a docked ship takes to turn round for the way back

// Where the two airships are at street time t: [{ x, y (its gondola's floor), z, yaw, docked, ship }]. The first starts on
// the island, the second on the ground, half a round behind; each keeps to its own berth, and to the same side of the
// way between the pads, the whole way.
export function ferryShipsAt(ferry, t) {
  const { path, times, ride } = ferry.legs;
  const { period } = ferry.ships;
  const [ax, az] = ferry.along;
  const down = Math.atan2(path.at(-1).z - path[0].z, path.at(-1).x - path[0].x); // heading from the island to the ground
  const [toGround, toIsland] = [Math.atan2(-az, -ax), Math.atan2(az, ax)]; // facing on the pads, set to leave
  // where a ship is `since` seconds into a crossing, and which way it faces
  const last = times.length - 1;
  const crossing = (isDown, since) => {
    const legs = isDown ? times.map((_, k) => k) : times.map((_, k) => last - k);
    const [from, to] = isDown ? [toGround, toIsland + Math.PI] : [toIsland, toGround + Math.PI];
    const heading = isDown ? down : down + Math.PI;
    let left = since;
    for (const [k, leg] of legs.entries()) {
      const time = times[leg];
      if (left > time && k < last) {
        left -= time;
        continue;
      }
      const u = Math.min(1, left / time);
      const [p, q] = isDown ? [path[leg], path[leg + 1]] : [path[leg + 1], path[leg]];
      const isStraightUp = k === 0 || k === last;
      const e = isStraightUp ? ease(u) : u;
      const point = { x: p.x + (q.x - p.x) * e, y: p.y + (q.y - p.y) * e, z: p.z + (q.z - p.z) * e };
      // it turns from the pad's way to its heading over the first part across, and back over the last
      const yaw = k === 0 ? from : k === last ? to : k === 1 && u < 0.3 ? turnTo(from, heading, ease(u / 0.3)) : k === last - 1 && u > 0.7 ? turnTo(heading, to, ease((u - 0.7) / 0.3)) : heading; // prettier-ignore
      return { point, yaw };
    }
    return null;
  };
  const docked = (arrived, leaving, since) => turnTo(arrived, leaving, ease(Math.min(1, Math.max(0, (since - (DWELL - TURNING) / 2) / TURNING)))); // prettier-ignore
  return [0, 1].map((ship) => {
    const now = mod(t + ship * (DWELL + ride), period);
    let place;
    if (now < DWELL) place = { point: path[0], yaw: docked(toIsland + Math.PI, toGround, now), docked: true };
    else if (now < DWELL + ride) place = { ...crossing(true, now - DWELL), docked: false };
    else if (now < 2 * DWELL + ride)
      place = { point: path.at(-1), yaw: docked(toGround + Math.PI, toIsland, now - DWELL - ride), docked: true }; // prettier-ignore
    else place = { ...crossing(false, now - 2 * DWELL - ride), docked: false };
    const side = (ship ? -1 : 1) * PORT.berth; // its own berth, across the pads
    const { point, yaw } = place;
    return { x: point.x - az * side, y: point.y, z: point.z + ax * side, yaw, docked: place.docked, ship };
  });
}

const LOOK = {
  pad: '#8b8f96',
  paint: '#f2f2ee',
  mast: '#6b7480',
  wall: '#d8d2c4',
  roof: '#4a5560',
  glass: '#9fc4d8',
  road: '#45474c',
};

// What stands still at both ports: the pads with their berth marks, a mooring mast at each berth, the terminals, and
// the ground pad's road. Boxes as skyLiftBoxes { x, y, z, w, h, d, kind, c, yaw } (y = bottom), `w` along `yaw`.
export function skyFerryBoxes(ferry) {
  const out = [];
  const yaw = Math.atan2(ferry.along[1], ferry.along[0]);
  const [ax, az] = ferry.along;
  const isSea = ferry.mode === 'sea';
  for (const [pad, base] of [
    [ferry.top, ferry.top.y - ON_PAD],
    [ferry.bottom, ferry.ground - (isSea ? 0.6 : 0)],
  ]) {
    const add = (s, a, y, long, h, wide, kind, c) =>
      out.push({
        x: pad.x + ax * s - az * a,
        y,
        z: pad.z + az * s + ax * a,
        w: long,
        h,
        d: wide,
        kind,
        c,
        yaw,
      });
    add(0, 0, base - 0.4, 2 * PORT.half, pad.y - base + 0.4, 2 * PORT.wide, 'station', LOOK.pad);
    for (const side of [-1, 1]) {
      const a = side * PORT.berth;
      // a ring round the berth, its middle line, and the mast at its front
      add(0, a, pad.y, AIRSHIP.len + 1, 0.04, 0.25, 'station', LOOK.paint);
      for (const end of [-1, 1])
        add(end * (AIRSHIP.len / 2 + 0.5), a, pad.y, 0.25, 0.04, 2.6, 'station', LOOK.paint);
      // the mooring mast beside it, at the pad's edge, with a boarding arm out to the gondola
      const edge = side * (PORT.wide - 0.4);
      add(0, edge, pad.y, 0.45, AIRSHIP.gondola + AIRSHIP.tall + 0.6, 0.45, 'tower', LOOK.mast);
      add(0, edge, pad.y + AIRSHIP.gondola + AIRSHIP.tall + 0.6, 0.8, 0.3, 0.8, 'station', ferry.colour);
      add(
        0,
        (edge + a) / 2 + side * 0.4,
        pad.y + 0.9,
        1.1,
        0.12,
        Math.abs(edge - a) - 0.4,
        'station',
        LOOK.mast,
      );
    }
    // the terminal, at the pad's end away from the other port
    const back = (pad === ferry.top ? 1 : -1) * (PORT.half - 1.2);
    add(back, 0, pad.y, 2.4, 2.4, 2 * PORT.wide - 2, 'station', LOOK.wall);
    add(back, 0, pad.y + 0.8, 2.46, 1, 2 * PORT.wide - 2.4, 'glass', LOOK.glass);
    add(back, 0, pad.y + 2.4, 2.8, 0.3, 2 * PORT.wide - 1.6, 'station', LOOK.roof);
    add(back, 0, pad.y + 2.7, 2.8, 0.16, 2 * PORT.wide - 1.6, 'station', ferry.colour);
  }
  if (isSea) {
    // the floating pad's floats, round its edge
    const [ax2, az2] = ferry.along;
    for (const s2 of [-1, 1])
      for (const a2 of [-1, 1])
        out.push({ x: ferry.bottom.x + ax2 * s2 * (PORT.half - 1) - az2 * a2 * (PORT.wide - 0.8), y: SEA_TOP - 0.9, z: ferry.bottom.z + az2 * s2 * (PORT.half - 1) + ax2 * a2 * (PORT.wide - 0.8), w: 2.4, h: 1.2, d: 1.6, kind: 'station', c: ferry.colour, yaw }); // prettier-ignore
  }
  if (!ferry.road) return out;
  const [[x0, z0], [x1, z1]] = [ferry.road.from, ferry.road.to];
  out.push({
    x: (x0 + x1) / 2,
    z: (z0 + z1) / 2,
    y: ferry.ground,
    w: Math.hypot(x1 - x0, z1 - z0) + 0.4,
    h: 0.07,
    d: ferry.road.width,
    kind: 'station',
    c: LOOK.road,
    yaw: Math.atan2(z1 - z0, x1 - x0),
  });
  return out;
}

// What a sky ferry takes of the land, as skyLift.js liftFootprints: the ground pad and its road, and the island's pad.
export function ferryFootprints(ferry) {
  const pad = (p) => ({ x: p.x, z: p.z, dir: ferry.along, half: PORT.half + 0.5, wide: PORT.wide + 0.5 });
  const ground = ferry.mode === 'sea' ? [] : [pad(ferry.bottom)];
  if (ferry.road) ground.push(roadFootprint(ferry.road));
  return { ground, top: [pad(ferry.top)] };
}

// An airship, as [forward, up from its gondola's floor, length, height, width, colour, shape?] boxes about its middle:
// the envelope in the ferry's colour with a pale band, fins at the back, and the gondola hanging under it.
export const AIRSHIP_PARTS = [
  [0, 0, 3, AIRSHIP.gondola, 1.3, '#2a3644', 'cabin'],
  [0, AIRSHIP.gondola, AIRSHIP.len, AIRSHIP.tall, AIRSHIP.wide, 'stripe', 'coach'],
  [
    0,
    AIRSHIP.gondola + AIRSHIP.tall * 0.42,
    AIRSHIP.len * 0.7,
    AIRSHIP.tall * 0.16,
    AIRSHIP.wide + 0.04,
    '#e9e6df',
  ],
  [-AIRSHIP.len / 2 + 0.6, AIRSHIP.gondola + AIRSHIP.tall - 0.2, 1.4, 1.1, 0.16, 'stripe'],
  [-AIRSHIP.len / 2 + 0.6, AIRSHIP.gondola + AIRSHIP.tall * 0.4, 1.4, 0.16, AIRSHIP.wide + 1.4, 'stripe'],
];
