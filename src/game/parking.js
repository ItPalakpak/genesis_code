// Car parks on civilized streets: some building lots that face a road are paved instead, one parking bay per tile.
// Their tiles are road tiles (asphalt, walkable) labelled CAR_PARK; they are never on the planet-wide road grid, so
// lanes, junctions and stub trimming (roads.js) leave them alone. Traffic (game/traffic.js) parks cars in the bays
// and sends them out on trips from one car park to another. No DOM; nothing here is saved.
import { hs, W, NAMES, streetFrame } from './world.js';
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
  const kind = roadKind(frame.gx0 + x, frame.gy0 + y);
  return Boolean(kind) && kind.dir !== 'junction';
};
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

// Paves some of a street's lots as car parks (the same ones on every visit). `g` is the street's dressed ground.
export function addCarParks(g, seed, civ) {
  if (civ === null || civ === undefined) return g; // a natural world parks nothing
  const frame = streetFrame(seed);
  const asphalt = g.find((c) => c.n === NAMES.road && c.label !== 'trail')?.c;
  if (!asphalt) return g;
  const out = g.slice();
  for (const rect of lotRects(g)) {
    const tiles = rect.w * rect.h;
    if (tiles < MIN_TILES || tiles > MAX_TILES) continue;
    if ((hs(`${seed}:carpark:${rect.x},${rect.y}`) % 1000) / 1000 >= SHARE) continue;
    let facesRoad = false;
    for (let y = rect.y; y < rect.y + rect.h && !facesRoad; y++)
      for (let x = rect.x; x < rect.x + rect.w && !facesRoad; x++)
        facesRoad = SIDES.some(([dx, dy]) => isLaneRoad(g, W, frame, x + dx, y + dy));
    if (!facesRoad) continue;
    for (let y = rect.y; y < rect.y + rect.h; y++)
      for (let x = rect.x; x < rect.x + rect.w; x++)
        out[y * W + x] = { n: NAMES.road, c: asphalt, label: CAR_PARK };
  }
  return out;
}

const isCarPark = (cell) => cell?.n === NAMES.road && cell.label === CAR_PARK;

// The car parks on a map (a street's, or a traffic area's `cols` wide with its `frame`): [{ bays, gates }].
// bays: [{ x, y, dir }] tile and the way a parked car faces (nose in, towards the lot's road side);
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
        if (isLaneRoad(g, cols, frame, t.x + dx, t.y + dy))
          gates.push({ x: t.x, y: t.y, road: { x: t.x + dx, y: t.y + dy } });
    if (!gates.length) return; // no lane beside it (its road was trimmed away): nobody can drive in
    // bays face the road their first gate opens onto, so the rows of cars line up
    const [fx, fy] = [gates[0].road.x - gates[0].x, gates[0].road.y - gates[0].y];
    parks.push({ bays: tiles.map((t) => ({ ...t, dir: [fx, fy] })), gates });
  });
  return parks;
}

// Painted bay lines for a street's car parks, as road boxes { x, y, z, w, h, d, mat, c } (roads.js).
export function parkingBoxes(g, seed) {
  const boxes = [];
  for (const park of carParks(g, W, streetFrame(seed)))
    for (const { x, y, dir } of park.bays) {
      const alongX = dir[0] !== 0; // cars point along x: the bay's side lines run along x too
      for (const side of [0, 1])
        boxes.push(
          alongX
            ? { x: x + 0.5, y: 0, z: y + side, w: 0.9, h: 0.01, d: LINE.w, mat: 'plain', c: LINE.c }
            : { x: x + side, y: 0, z: y + 0.5, w: LINE.w, h: 0.01, d: 0.9, mat: 'plain', c: LINE.c },
        );
    }
  return boxes;
}
