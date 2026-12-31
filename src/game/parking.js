// Car parks on civilized streets: some building lots that face a road are paved instead, one parking bay per tile.
// Their tiles are road tiles (asphalt, walkable) labelled CAR_PARK; they are never on the planet-wide road grid, so
// lanes, junctions and stub trimming (roads.js) leave them alone. Traffic (game/traffic.js) parks cars in the bays
// and sends them out on trips from one car park to another. No DOM; nothing here is saved.
import { hs, W, NAMES, streetFrame, cityBase, isWindow, landName } from './world.js';
import { BIG_R } from './cornerShape.js';
import { roadKind } from './roads.js';
import { lotRects } from './structures.js';

export const CAR_PARK = 'car park';
const SHARE = 0.16; // of the lots that face a road
const MIN_TILES = 4;
const MAX_TILES = 30;
const LINE = { w: 0.05, c: '#f2f2ee' };

const isLaneRoad = (g, cols, frame, x, y) => {
  const rows = g.length / cols;
  if (x < 0 || y < 0 || x >= cols || y >= rows || g[y * cols + x].n !== NAMES.road) return false;
  const kind = roadKind(frame.gx0 + x, frame.gy0 + y, cityBase(frame));
  return Boolean(kind) && kind.dir !== 'junction';
};
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

// Whether a lot reaches into a street corner, where the kerb needs the room for its curve (corners.js).
function isAtCorner(frame, rect) {
  const city = cityBase(frame);
  const isRoad = (x, y) => Boolean(roadKind(frame.gx0 + x, frame.gy0 + y, city));
  const nearRoad = (x, y, dx, dy) =>
    [1, -1].some((s) =>
      Array.from({ length: BIG_R }, (_, k) => k + 1).some((k) => isRoad(x + dx * s * k, y + dy * s * k)),
    );
  for (let y = rect.y; y < rect.y + rect.h; y++)
    for (let x = rect.x; x < rect.x + rect.w; x++)
      if (nearRoad(x, y, 1, 0) && nearRoad(x, y, 0, 1)) return true;
  return false;
}

// Paves some of a street's lots as car parks (the same ones on every visit). `g` is the street's dressed ground.
export function addCarParks(g, seed, civ) {
  if (civ === null || civ === undefined) return g; // a natural world parks nothing
  const frame = streetFrame(seed);
  const asphalt = g.find((c) => c.n === NAMES.road && c.label !== 'trail' && !c.winding)?.c;
  if (!asphalt) return g;
  const out = g.slice();
  for (const rect of lotRects(g)) {
    const tiles = rect.w * rect.h;
    if (tiles < MIN_TILES || tiles > MAX_TILES) continue;
    if ((hs(`${landName(seed)}:carpark:${rect.x},${rect.y}`) % 1000) / 1000 >= SHARE) continue;
    let facesRoad = false;
    for (let y = rect.y; y < rect.y + rect.h && !facesRoad; y++)
      for (let x = rect.x; x < rect.x + rect.w && !facesRoad; x++)
        facesRoad = SIDES.some(([dx, dy]) => isLaneRoad(g, W, frame, x + dx, y + dy));
    if (!facesRoad || (isWindow(frame.base) && isAtCorner(frame, rect))) continue;
    for (let y = rect.y; y < rect.y + rect.h; y++)
      for (let x = rect.x; x < rect.x + rect.w; x++)
        out[y * W + x] = { n: NAMES.road, c: asphalt, label: CAR_PARK };
  }
  return out;
}

const isCarPark = (cell) => cell?.n === NAMES.road && cell.label === CAR_PARK;

// A car (1.5 tiles) is longer than a tile, so each bay takes two tiles one behind the other, counted from the road
// side: { x, y } is its front tile, { cx, cy } where the car's centre stands, set back so its nose stays NOSE behind
// the front edge (clear of the sidewalk that runs through the front tiles) and `dir` the way it faces.
const NOSE = 0.5; // the front tile's middle: walkers on the sidewalk through it stay at least 0.45 from the edge
const CAR_HALF = 0.75;
function baysOf(tiles, dir) {
  const has = new Set(tiles.map((t) => t.x + ',' + t.y));
  const used = new Set();
  // front to back: the tile furthest along `dir` first
  const order = tiles.slice().sort((a, b) => b.x * dir[0] + b.y * dir[1] - (a.x * dir[0] + a.y * dir[1]));
  const bays = [];
  for (const t of order) {
    const back = { x: t.x - dir[0], y: t.y - dir[1] };
    if (used.has(t.x + ',' + t.y) || used.has(back.x + ',' + back.y) || !has.has(back.x + ',' + back.y))
      continue;
    used.add(t.x + ',' + t.y);
    used.add(back.x + ',' + back.y);
    const shift = 0.5 - NOSE - CAR_HALF; // from the front tile's centre to the car's centre, along `dir`
    bays.push({ x: t.x, y: t.y, dir, cx: t.x + 0.5 + dir[0] * shift, cy: t.y + 0.5 + dir[1] * shift });
  }
  return bays;
}

// The car parks on a map (a street's, or a traffic area's `cols` wide with its `frame`): [{ bays, gates }].
// bays: [{ x, y, cx, cy, dir }] two tiles deep (see baysOf), facing the lot's road side;
// gates: [{ x, y, road: { x, y } }] car park tiles beside a lane, and the road tile in front.
export function carParks(g, cols, frame) {
  const rows = g.length / cols;
  const seen = new Set();
  const parks = [];
  g.forEach((cell, start) => {
    if (!isCarPark(cell) || seen.has(start)) return;
    const tiles = [];
    const todo = [start];
    seen.add(start);
    while (todo.length) {
      const i = todo.pop();
      const x = i % cols,
        y = (i - x) / cols;
      tiles.push({ x, y });
      for (const [dx, dy] of SIDES) {
        const [nx, ny] = [x + dx, y + dy];
        const j = ny * cols + nx;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen.has(j) || !isCarPark(g[j])) continue;
        seen.add(j);
        todo.push(j);
      }
    }
    const gates = [];
    for (const t of tiles)
      for (const [dx, dy] of SIDES)
        if (!g[t.y * cols + t.x].noGate && isLaneRoad(g, cols, frame, t.x + dx, t.y + dy))
          gates.push({ x: t.x, y: t.y, road: { x: t.x + dx, y: t.y + dy } });
    if (!gates.length) return; // no lane beside it (its road was trimmed away): nobody can drive in
    // bays face the road their first gate opens onto, so the rows of cars line up
    const dir = [gates[0].road.x - gates[0].x, gates[0].road.y - gates[0].y];
    parks.push({ bays: baysOf(tiles, dir), gates });
  });
  return parks;
}

// Painted bay lines for a street's car parks, as road boxes { x, y, z, w, h, d, mat, c } (roads.js).
export function parkingBoxes(g, seed) {
  const boxes = [];
  for (const park of carParks(g, W, streetFrame(seed)))
    for (const { x, y, dir } of park.bays) {
      // side lines along the bay's two tiles, from just inside its front edge to the back of the tile behind
      const alongX = dir[0] !== 0;
      const mid = alongX ? x + 0.5 - dir[0] * 0.55 : y + 0.5 - dir[1] * 0.55;
      for (const side of [0, 1])
        boxes.push(
          alongX
            ? { x: mid, y: 0, z: y + side, w: 1.7, h: 0.01, d: LINE.w, mat: 'plain', c: LINE.c }
            : { x: x + side, y: 0, z: mid, w: LINE.w, h: 0.01, d: 1.7, mat: 'plain', c: LINE.c },
        );
    }
  return boxes;
}
