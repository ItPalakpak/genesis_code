// Port stations (2026-12-30, Rex: as in the real world, a station in each port where vehicles drop passengers off, turn round and
// pick others up, part of the port and handling the traffic of its port highway). Every port highway (portRoutes.js) ends in one,
// just inside the port's ground at its gate: the two ways split round a station island; every lane stops at the island to drop
// off, turns round its far end on a curve of its own, stops again to pick up, and goes back out the way it came, so nobody drives
// on into the port. Lanes are LANE_GAP apart there, wide enough for a bus beside a car on the curve.
// Pure: world.js only, so traffic.js can lay its lanes. Planet-wide tiles; heights in blocks.
import { W, NAMES, SIDE_WIDTH, medianOf, roadPos } from './world.js';

export const ISLAND = 6; // tiles across the station island: the building and a platform each side
const FIRST = ISLAND / 2 + 0.7; // tiles from the middle line to the lane beside the island
export const LANE_GAP = 1.5; // tiles between the lanes round the island
const SPLAY = 12; // tiles over which the lanes swing out from the road to the island
const PLATFORM = 10; // tiles of kerb along each side, where vehicles stop
const TURN = SPLAY + PLATFORM; // where the turn round the island's far end begins
export const STATION_DEPTH = 34; // tiles from the road's end to the port's gate: the station's length
export const DWELL = [4, 10]; // seconds a vehicle stands at the kerb
const SPAN = W * W;
const mod = (v, n) => ((v % n) + n) % n;
const centreOf = (route) => roadPos(route.index, route.axis) + SIDE_WIDTH / 2;
// how many lanes each way the port road has
export const lanesOf = (route) => (route.width - medianOf(route.width)) / 2;
// tiles from the middle line to the lane k (0 by the island) round the station, and the station's half width
const laneOff = (k) => FIRST + LANE_GAP * k;
export const halfWidth = (route) => laneOff(lanesOf(route) - 1) + 1.3;

// A place of the station in its own frame (`u` from the road's end toward the port, `s` to the right of the way in) and back.
export function toStation(route, gx, gy) {
  const start = route.edge + route.way * STATION_DEPTH; // where the road ends and the station begins
  const middle = centreOf(route);
  const near = (v) => v + mod(gx - v + SPAN / 2, SPAN) - SPAN / 2; // gx unwrapped near place v
  if (route.axis === 'x') return { u: (start - gy) * route.way, s: (near(middle) - middle) * route.way };
  const x = near(start);
  return { u: (start - x) * route.way, s: (middle - gy) * route.way };
}
export function fromStation(route, u, s) {
  const start = route.edge + route.way * STATION_DEPTH;
  const middle = centreOf(route);
  const along = start - route.way * u;
  return route.axis === 'x'
    ? { gx: middle + route.way * s, gy: along }
    : { gx: along, gy: middle - route.way * s };
}

// What covers tile (gx, gy) of a station: 'island' (the station building and its platforms), 'forecourt' (where the lanes run), or null.
export function stationPart(route, gx, gy) {
  if (!route) return null;
  const { u, s } = toStation(route, gx + 0.5, gy + 0.5);
  if (u < 0 || u > STATION_DEPTH || Math.abs(s) > halfWidth(route)) return null;
  // the island: from where the lanes have swung out to the far end of the kerbs, rounded there by the turn
  const isIsland =
    Math.abs(s) < ISLAND / 2 && u > SPLAY - 1 && (u < TURN || Math.hypot(u - TURN, s) < ISLAND / 2);
  return isIsland ? 'island' : 'forecourt';
}
// Whether tile (gx, gy) is the station's first row, across the road's own width: the road leads somewhere (roads.js trimRoadStubs).
export function isStationMouth(route, gx, gy) {
  if (!route) return false;
  const { u, s } = toStation(route, gx + 0.5, gy + 0.5);
  return u >= 0 && u < 1 && Math.abs(s) < route.width / 2;
}

// A street tile of the station, or null: park tiles drawn paved (as the rest of a port or an airport), so the road, the traffic's grid
// lanes and the crowd leave them alone; `kind` 'port' or 'airport' says whose. The forecourt is for vehicles only.
export function stationCell(route, gx, gy) {
  const part = stationPart(route, gx, gy);
  if (!part) return null;
  const whose = route.kind === 'airport' ? 'airport' : 'port';
  const common = { n: NAMES.grass, [whose]: 'station', noPlant: true, noTree: true, noFeature: true };
  if (part === 'island') return { ...common, tex: 'stone', c: '#bdb7aa', label: `${whose} station` };
  return {
    ...common,
    tex: NAMES.road,
    c: '#4a4a52',
    label: `${whose} station forecourt`,
    private: true,
    ...(isStationMouth(route, gx, gy) && { endsRoad: true }),
  };
}
// Whether a station reaches into a rectangle of planet-wide tiles (the globe wrapping east-west).
export function stationNear(route, gx0, gy0, cols, rows) {
  if (!route) return false;
  const corners = [
    [0, -halfWidth(route)],
    [STATION_DEPTH, halfWidth(route)],
  ].map(([u, s]) => fromStation(route, u, s));
  const [x0, x1] = [Math.min(...corners.map((c) => c.gx)), Math.max(...corners.map((c) => c.gx))];
  const [y0, y1] = [Math.min(...corners.map((c) => c.gy)), Math.max(...corners.map((c) => c.gy))];
  const overlapsX = mod(gx0 - x0, SPAN) < x1 - x0 || mod(x0 - gx0, SPAN) < cols;
  return overlapsX && y0 < gy0 + rows && gy0 < y1;
}

// Where along the station's lanes vehicles stop at the kerb: near the far end on the way in (dropping off), and soon after the
// turn on the way out (picking up), so that a queue for either runs back along the kerb.
const STOP_IN = TURN - 2;
const STOP_OUT = SPLAY + 4;
// The station's lanes, one for each lane of the way in: in from the road's end, along the island (a stop), round its far end, back
// along it (a stop) and out onto the lane of the way out that mirrors its own. [{ id, k, points [[gx, gy]], stops [distances along
// it] }], the points a tile apart or less.
export function stationLoops(route) {
  const out = [];
  const ease = (t) => t * t * (3 - 2 * t);
  for (let k = 0; k < lanesOf(route); k++) {
    const road = 1.5 + k; // the lane's middle on the road, from its middle line (past the island's two tiles)
    const off = laneOff(k);
    const swing = (u) => road + (off - road) * ease(u / SPLAY);
    const pts = [];
    for (let u = 0; u <= SPLAY; u += 0.5) pts.push([u, swing(u)]);
    for (let u = SPLAY + 1; u <= TURN; u += 1) pts.push([u, off]);
    const steps = Math.ceil((Math.PI * off) / 0.8);
    for (let i = 1; i < steps; i++) {
      const a = (Math.PI * i) / steps;
      pts.push([TURN + off * Math.sin(a), off * Math.cos(a)]);
    }
    for (let u = TURN; u >= SPLAY + 1; u -= 1) pts.push([u, -off]);
    for (let u = SPLAY; u >= 0; u -= 0.5) pts.push([u, -swing(u)]);
    const far = [0];
    for (let i = 1; i < pts.length; i++)
      far.push(far[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const stopAt = (u, side) => far[pts.findIndex(([pu, ps]) => pu === u && Math.sign(ps) === side)];
    out.push({
      id: `station:${route.kind}:${route.id}:${k}`,
      k,
      points: pts.map(([u, s]) => {
        const { gx, gy } = fromStation(route, u, s);
        return [gx, gy];
      }),
      stops: [stopAt(STOP_IN, 1), stopAt(STOP_OUT, -1)],
    });
  }
  return out;
}

const COLOURS = {
  kerb: '#c9c5bb',
  floor: '#b8b2a6',
  wall: '#e6e2d8',
  glass: '#86bcd8',
  roof: '#7c848c',
  post: '#5e656d',
  sign: '#1f5fa8',
  paint: '#f2f2ee',
};
// What stands on a station, as boxes { x, z (planet-wide tiles, the box's middle), w, d, y, h, mat, c } along the axes: the island's
// kerb and platform, rounded at its far end, the station hall with its glass sides, a canopy over each kerb on its posts, the sign at
// its nose and the kerbs' edge lines.
export function stationBoxes(route) {
  const out = [];
  const box = (u0, u1, s0, s1, y, h, mat, c) => {
    const [a, b] = [fromStation(route, u0, s0), fromStation(route, u1, s1)];
    const [x0, x1] = [Math.min(a.gx, b.gx), Math.max(a.gx, b.gx)];
    const [z0, z1] = [Math.min(a.gy, b.gy), Math.max(a.gy, b.gy)];
    out.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, y, h, mat, c });
  };
  const half = ISLAND / 2;
  const [u0, u1] = [SPLAY - 1, TURN];
  box(u0, u1, -half, half, 0, 0.18, 'stone', COLOURS.kerb); // the island, a kerb's height up
  box(u0 + 0.3, u1, -half + 0.3, half - 0.3, 0.18, 0.02, 'stone', COLOURS.floor);
  // the far end, round: strips stepping in
  for (let r = half - 0.3; r > 0; r -= 0.6)
    box(u1, u1 + Math.sqrt(half * half - r * r), -r, r, 0, 0.18, 'stone', COLOURS.kerb);
  // the hall down the middle, glass along both sides
  box(u0 + 2, u1 - 1, -1.6, 1.6, 0.2, 3.2, 'plaster', COLOURS.wall);
  for (const side of [-1, 1])
    box(u0 + 2.5, u1 - 1.5, side * 1.6 - 0.05, side * 1.6 + 0.05, 0.4, 2.4, 'glass', COLOURS.glass);
  for (const side of [-1, 1]) {
    // a canopy over the kerb on posts at the island's edge, and the kerb's edge line on the forecourt
    const [s0, s1] = side > 0 ? [1.6, half + 0.6] : [-half - 0.6, -1.6];
    box(u0 + 1, u1, s0, s1, 3.4, 0.15, 'metal', COLOURS.roof);
    for (let u = u0 + 1.5; u <= u1; u += 3)
      box(
        u - 0.08,
        u + 0.08,
        side * (half - 0.35) - 0.08,
        side * (half - 0.35) + 0.08,
        0.2,
        3.2,
        'metal',
        COLOURS.post,
      );
    const edge = side * (half + 0.2);
    box(
      u0 + 1,
      u1,
      Math.min(edge, edge + side * 0.1),
      Math.max(edge, edge + side * 0.1),
      0,
      0.015,
      'plain',
      COLOURS.paint,
    );
  }
  box(u0 + 0.2, u0 + 0.4, -1.2, 1.2, 0.2, 2.6, 'metal', COLOURS.post); // the sign at the island's nose
  box(u0 + 0.15, u0 + 0.45, -1.1, 1.1, 1.9, 0.8, 'plain', COLOURS.sign);
  return out;
}
