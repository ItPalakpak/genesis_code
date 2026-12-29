// What lies where on a street's sky island (skyIslands.js), by the ground's rules: the same roads (side streets and
// main roads, 16, 32 or 64 tiles apart, a lane more each side in a city), and round them a city core, suburbs, small
// towns, farmland, woods and lakes. A road runs over level land only, never beside the rim, and always goes somewhere:
// whatever would stop short is left out, so no road ends at the island's edge. On a natural world the few roads are trails.
// Places are in cells of CELL blocks. A road runs along the edge between two cells; node (a, b) is the corner north-west
// of cell (a, b), so roads meet at nodes. No DOM; nothing here is saved.
import { hs, rng, noise, roadPos, roadWidth, CITY_EXTRA, ROAD_PERIOD } from './world.js';
import { CROPS_BY_BIOME } from './fields.js';
import { BIG_R, WIDE_R, CORNER_R } from './cornerShape.js';

export const CELL = 16; // blocks (tiles): the shortest block between two roads, so every road falls on a cell's edge
export const DIRS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
]; // north, east, south, west; +1 turns right // prettier-ignore
export const nodeAt = (a, b) => ({ x: (a - 0.5) * CELL, z: (b - 0.5) * CELL }); // blocks from the island's middle

// How far the city (Type 0 and I: the town) reaches from its middle, as a share of the island's radius, and how many
// small towns lie round it. Even the highest civilization leaves most of an island green, as it does the ground.
const CORE = [0.07, 0.17, 0.24, 0.29, 0.34, 0.38];
const TOWNS = [2, 3, 3, 4, 5, 6];
const SMALL = 0.35; // how built-up the heart of a small town is, beside a city's
const SUBURB = 1.55; // times the core's reach
const FARM = 0.62; // share of the open land beside roads that is farmed...
const DRY_FARM = 0.36; // ...and in a desert, where little will grow
const TRAIL_EVERY = 3; // on a natural world trails follow one road line in three
const PARK = 0.72; // noise above this keeps a city block green
const PONDS = 0.015; // share of an island under ponds: 1-2%, as on the ground (world.js isWet)
const WOODS = {
  tropical: 0.55,
  toxic: 0.45,
  temperate: 0.45,
  crystal: 0.4,
  alpine: 0.4,
  snowy: 0.3,
  beach: 0.25,
  desert: 0.08,
  volcanic: 0,
};
const URBAN = new Set(['city', 'town', 'suburb', 'park']);
export const isUrban = (cell) => URBAN.has(cell?.use);

const key = (a, b) => a + ',' + b;

// Roads across one axis: Map of cell edge → { width, infill }, a stretch of the ground's own road plan (world.js). A
// block of 64 has a side street through its middle where there is a town (`infill`), or its heart would stay empty.
function roadLines(seed, axis, span) {
  const first = hs(seed + ':roads' + axis) % ROAD_PERIOD;
  const lines = new Map();
  let last = null;
  for (let k = first; ; k++) {
    const at = (roadPos(k, axis) - roadPos(first, axis)) / CELL - span;
    if (last !== null && at - last === 4) lines.set(last + 2, { width: roadWidth(1), infill: true });
    if (at > span) return lines;
    lines.set(at, { width: roadWidth(k), infill: false, isTrail: k % TRAIL_EVERY === 0 });
    last = at;
  }
}

// The road pieces, one cell long each: { a, b, dir (1 east or 2 south, from node (a, b)), width, infill, cells: the two
// beside it }, wherever both cells beside it pass `isOpen`.
function pieces(cells, lines, isOpen) {
  const out = [];
  const add = (a, b, dir, line, beside) => {
    const two = beside.map(([i, j]) => cells.get(key(i, j)));
    if (two.every((c) => c && isOpen(c))) out.push({ a, b, dir, ...line, cells: two });
  };
  for (const { i, j } of cells.values()) {
    const down = lines.x.get(i),
      across = lines.y.get(j);
    if (down) add(i, j, 2, down, [[i - 1, j], [i, j]]); // prettier-ignore
    if (across) add(i, j, 1, across, [[i, j - 1], [i, j]]); // prettier-ignore
  }
  return out;
}

// Map of node → its four arms (the piece going north, east, south, west, or null).
function nodesOf(roads) {
  const nodes = new Map();
  const arm = (a, b, dir, road) => {
    if (!nodes.has(key(a, b))) nodes.set(key(a, b), { a, b, arms: [null, null, null, null] });
    nodes.get(key(a, b)).arms[dir] = road;
  };
  for (const road of roads) {
    const [da, db] = DIRS[road.dir];
    arm(road.a, road.b, road.dir, road);
    arm(road.a + da, road.b + db, (road.dir + 2) % 4, road);
  }
  return nodes;
}
export const armsOf = (node) => [0, 1, 2, 3].filter((dir) => node.arms[dir]);

// Drops every piece that leads to a dead end, until none is left.
function withoutDeadEnds(roads) {
  let left = roads;
  for (;;) {
    const ends = new Set(
      [...nodesOf(left).values()].filter((n) => armsOf(n).length === 1).flatMap((n) => n.arms),
    );
    if (!ends.size) return left;
    left = left.filter((road) => !ends.has(road));
  }
}

// The cell in the quarter right of arm `dir` at node (a, b): north-east, south-east, south-west, north-west.
const QUARTERS = [[0, -1], [0, 0], [-1, 0], [-1, -1]]; // prettier-ignore
const ROW_LEAST = 5; // blocks of a built-up block's side that must be left between two corners, for its buildings
// Gives every node the round corners the ground's junctions have (corners.js): `corners`, the kerb's radius in each quarter
// between two arms (0: no corner). A junction has BIG_R at all its corners or, where a built-up block has no room for that,
// WIDE_R; where a road only turns it is BIG_R too where the block has the room (Rex, 2026-12-29), else CORNER_R. Each cell gets the
// radii at its own corners: north-west, north-east, south-east, south-west.
function roundCorners(nodes, cells) {
  for (const node of nodes.values()) {
    const { a, b, arms } = node;
    const quarters = [0, 1, 2, 3].filter((dir) => arms[dir] && arms[(dir + 1) % 4]);
    const cellOf = (dir) => cells.get(key(a + QUARTERS[dir][0], b + QUARTERS[dir][1]));
    const hasRoom = ({ use, sides }) =>
      !['city', 'town', 'suburb'].includes(use) ||
      [[0, 2], [1, 3]].every(([s, t]) => !sides[s] || !sides[t] || CELL - (sides[s] + sides[t]) / 2 - 2 * BIG_R >= ROW_LEAST); // prettier-ignore
    const isBig = quarters.every((dir) => hasRoom(cellOf(dir)));
    const isBend = armsOf(node).length < 3;
    const r = isBig ? BIG_R : isBend ? CORNER_R : WIDE_R;
    node.corners = [0, 0, 0, 0];
    for (const dir of quarters) {
      node.corners[dir] = r;
      cellOf(dir).corners[(dir + 3) % 4] = r;
    }
  }
}

// The largest set of roads that all lead to one another.
function mainNetwork(roads) {
  const nodes = nodesOf(roads);
  const seen = new Set();
  let best = [];
  for (const start of nodes.values()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const open = [start];
    const found = new Set();
    while (open.length) {
      const { a, b, arms } = open.pop();
      for (const dir of armsOf({ arms })) {
        found.add(arms[dir]);
        const next = nodes.get(key(a + DIRS[dir][0], b + DIRS[dir][1]));
        if (!seen.has(next)) open.push(next);
        seen.add(next);
      }
    }
    if (found.size > best.length) best = [...found];
  }
  return best;
}
const network = (roads) => mainNetwork(withoutDeadEnds(roads));

// The node with the most level land round it, for the core of the city: { a, b }.
function coreOf(nodes, cells, reach) {
  let best = null;
  for (const { a, b } of nodes.values()) {
    let level = 0;
    for (let j = b - reach; j < b + reach; j++)
      for (let i = a - reach; i < a + reach; i++) if (cells.get(key(i, j))?.isLevel) level++;
    const score = level - Math.hypot(a, b) * 0.5; // the nearer the island's middle the better
    if (!best || score > best.score) best = { a, b, score };
  }
  return best;
}

// The pieces on the shortest way from node `from` to each of `towns`, so no town is cut off.
function waysBetween(nodes, from, towns) {
  const cameBy = new Map([[key(from.a, from.b), null]]);
  const open = [key(from.a, from.b)];
  for (const at of open) {
    const { a, b, arms } = nodes.get(at);
    for (const dir of armsOf({ arms })) {
      const next = key(a + DIRS[dir][0], b + DIRS[dir][1]);
      if (cameBy.has(next)) continue;
      cameBy.set(next, { at, road: arms[dir] });
      open.push(next);
    }
  }
  const ways = new Set();
  for (const { a, b } of towns)
    for (let step = cameBy.get(key(a, b)); step; step = cameBy.get(step.at)) ways.add(step.road);
  return ways;
}

// The land of one island: { cells, cellAt(i, j), roads, nodes, towns }. Each cell is the shape's { i, j, top, bottom } with `isLevel` (flat, away from
// the rim and any hill), `isRim`, `use` ('city', 'town', 'suburb', 'park', 'field', 'woods', 'meadow' or 'pond'), `centre` (1 in the
// middle of the city, 0 at its edge), `crop`, and `sides`: how wide the road on its north, east, south and west is (0 = none), and `corners` (roundCorners).
export function islandLand(seed, shape, look, civ) {
  const biome = look.biome || 'temperate';
  const wet = look.lakes || biome === 'volcanic';
  const crops = civ === null ? [] : (CROPS_BY_BIOME[biome] ?? []);
  const cells = new Map(shape.cells.map((c) => [key(c.i, c.j), { ...c, use: null, centre: 0, crop: null, sides: [0, 0, 0, 0], corners: [0, 0, 0, 0] }])); // prettier-ignore
  const R = Math.max(...shape.cells.map((c) => Math.hypot(c.i, c.j)));
  for (const c of cells.values()) {
    const round = [-1, 0, 1].flatMap((dj) => [-1, 0, 1].map((di) => cells.get(key(c.i + di, c.j + dj))));
    c.isRim = DIRS.some(([di, dj]) => !cells.has(key(c.i + di, c.j + dj)));
    c.isLevel = round.every((n) => n?.top === 0);
  }
  if (wet) {
    // the deepest hollows, so that every island has its share and no more
    const depth = (c) => noise(seed + ':pond', c.i, c.j, 5);
    const hollows = [...cells.values()].filter((c) => c.isLevel).sort((a, b) => depth(b) - depth(a));
    for (const c of hollows.slice(0, Math.round(cells.size * PONDS))) c.use = 'pond';
  }
  const span = Math.ceil(R) + 1;
  const lines = { x: roadLines(seed, 'x', span), y: roadLines(seed, 'y', span) };
  const isDry = (c) => c.isLevel && c.use !== 'pond';
  const every = pieces(cells, lines, isDry);
  const plan = network(every.filter((road) => !road.infill));

  const spots = []; // the towns: { a, b, reach (cells), use }
  let ways = new Set();
  if (civ !== null && plan.length) {
    const nodes = nodesOf(plan);
    const reach = Math.max(1.5, R * CORE[civ]);
    const core = coreOf(nodes, cells, Math.ceil(reach));
    spots.push({ ...core, reach, use: civ >= 2 ? 'city' : 'town', suburb: civ > 0 ? SUBURB : 1, share: 1 });
    const r = rng(hs(seed + ':towns'));
    const free = [...nodes.values()];
    for (let tries = 0; tries < 200 && spots.length <= TOWNS[civ]; tries++) {
      const { a, b } = free[Math.floor(r() * free.length)];
      const small = 1.2 + r() * (civ > 0 ? 1.3 : 0.5);
      if (spots.every((s) => Math.hypot(a - s.a, b - s.b) > s.reach * s.suburb + small + 4))
        spots.push({ a, b, reach: small, use: 'town', suburb: 1, share: SMALL });
    }
    ways = waysBetween(nodes, core, spots);
  }
  for (const c of cells.values()) {
    if (!isDry(c)) continue;
    const wander = 0.8 + noise(seed + ':town', c.i, c.j, 6) * 0.4;
    for (const s of spots) {
      const out = Math.hypot(c.i + 0.5 - s.a, c.j + 0.5 - s.b) / (s.reach * wander);
      if (out < 1) [c.use, c.centre] = [s.use, (1 - out) * s.share];
      else if (out < s.suburb) c.use = 'suburb';
    }
    if (c.use === 'city' && c.centre < 0.8 && noise(seed + ':park', c.i, c.j, 2) > PARK) c.use = 'park';
  }

  // side streets run where people live or farm; past that only the main roads and the ways between towns go on
  const isFarmed = (c) => crops.length > 0 && noise(seed + ':farm', c.i, c.j, 9) < (biome === 'desert' ? DRY_FARM : FARM); // prettier-ignore
  const isWanted = (road) => {
    const { infill, width, cells: beside } = road;
    if (ways.has(road) || beside.some(isUrban)) return true;
    if (civ === null) return Boolean(road.isTrail);
    return !infill && (width > roadWidth(1) || beside.some(isFarmed));
  };
  const roads = network(every.filter(isWanted));
  for (const road of roads) {
    if (civ >= 1 && road.cells.some((c) => c.use === 'city')) road.width += CITY_EXTRA;
    const [before, after] = road.cells; // north and south of it, or west and east
    before.sides[road.dir === 1 ? 2 : 1] = road.width;
    after.sides[road.dir === 1 ? 0 : 3] = road.width;
  }

  const nodes = nodesOf(roads);
  if (civ !== null) roundCorners(nodes, cells); // trails have none

  const woods = WOODS[biome] ?? 0.35;
  for (const c of cells.values()) {
    const hasRoad = c.sides.some(Boolean);
    if (isUrban(c) && !hasRoad) c.use = c.centre > 0 && c.use !== 'town' ? 'park' : null; // no building without a street
    if (c.use) continue;
    if (c.isLevel && hasRoad && isFarmed(c)) {
      c.use = 'field';
      c.crop = crops[Math.floor(noise(seed + ':crop', c.i, c.j, 3) * crops.length)];
    } else c.use = noise(seed + ':woods', c.i, c.j, 7) < woods ? 'woods' : 'meadow';
  }
  return {
    cells: [...cells.values()],
    cellAt: (i, j) => cells.get(key(i, j)),
    roads,
    nodes,
    towns: spots,
  };
}
