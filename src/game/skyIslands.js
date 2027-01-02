// The floating islands in a street's sky: wide lands, about 20 times wider than they are deep, hanging far out
// round the city. Each is a grid of cells (CELL blocks square); every cell is one column with its own top (hills)
// and bottom (the island narrows to a rocky point below). What covers the top follows the ground's own rules and the
// planet's civilization (islandLand.js: roads, towns, farms and wilds; islandLots.js: buildings): wild woods, meadows and
// trails on a natural world, a city with suburbs, small towns and farmland round it on an advanced one. Everything is in street blocks; the 3D view
// (ui/three/street.js) draws the boxes as they come. Scenery only: never part of the map, nothing is saved.
import { hs, rng, noise, NAMES } from './world.js';
import { SOIL, LAMP_GLASS } from './pixelPatterns.js';
import { plantLook, WALK_THROUGH } from './space.js';
import { CROPS, CROPS_BY_BIOME, FIELD_MAX, fieldBoxes } from './fields.js';
import { islandCount, islandDepth } from './islands.js';
import { featureCubes, SIDEWALK_W } from './structures.js';
import { RUIN_KINDS, ruinCubes, ruinSize } from './ruins.js';
import { TRAIL } from './streetLook.js';
import { CLOTHS, SIDES, stoneOf } from './wilds.js';
import { OUTER_HALF } from './viewRange.js';
import { CELL, DIRS, armsOf, islandLand, isUrban, nodeAt } from './islandLand.js';
import { buildingBoxes, cellLots, cornerInset, edgesOf, farmBoxes, isOffCorners, styleOf, yardOf } from './islandLots.js'; // prettier-ignore
import { BIG_CROSS, BIG_R, depthAt } from './cornerShape.js';
import { planSkyLift, isOnLiftWay, isUnderFootprint, liftFootprints, LIFT_STATION, WAY } from './skyLift.js';
import { planSkyFerry, ferryFootprints, PORT } from './skyFerry.js';
import { designVenue, venueColours, VENUE_SIZES } from './venues.js';
import { megaSitesSteps, megaTopNear } from './megaSites.js';

export { CELL };
export const WIDER = 20; // sky islands are this many times wider than the old 15–30 block ones
const MAX_ISLANDS = 5;
const PLAIN = 0.55; // hill noise below this is level land, where people can build
const TREE_CAP = 3500; // single trees per island, two simple shapes each; the thick of a wood is drawn as clumps

// The shape of one island: cells { i, j, top, bottom } (top = the ground layer's y, 0 or a hill; bottom < 0) and
// `reach`, the furthest any cell reaches from the middle, in blocks. `radius` is in blocks, `depth` in blocks too.
// A few overlapping lobes and a noisy edge give each island its own outline; it hangs deepest under the lobes'
// middles. Some spill a waterfall off one edge (`fall`, the cell it pours from).
export function islandShape(seed, radius, depth) {
  const r = rng(hs(seed + ':shape'));
  const R = radius / CELL; // in cells
  const sx = 0.85 + r() * 0.3,
    sz = 0.85 + r() * 0.3;
  const lobes = [{ x: 0, z: 0, s: 1 }];
  for (let n = Math.floor(r() * 3); n > 0; n--) {
    const a = r() * 2 * Math.PI;
    lobes.push({ x: Math.cos(a) * R * 0.4, z: Math.sin(a) * R * 0.4, s: 0.4 + r() * 0.3 });
  }
  const hills = Math.round(depth * (0.05 + r() * 0.15));
  const wobble = Math.max(3, R / 3);
  const cells = new Map();
  const span = Math.ceil(R * 1.5);
  for (let j = -span; j <= span; j++)
    for (let i = -span; i <= span; i++) {
      let gap = Infinity; // cells inside the nearest lobe's edge (negative = inside)
      for (const l of lobes) gap = Math.min(gap, Math.hypot((i - l.x) / sx, (j - l.z) / sz) - R * l.s);
      const edge = (noise(seed + ':edge', i, j, wobble) - 0.5) * R * 0.2;
      const inner = (edge - gap) / (R * 0.7); // 0 at the edge, 1 deep inside
      if (inner <= 0) continue;
      const deep = Math.min(1, inner) ** 0.7;
      const bottom = -Math.round(2 + (depth - 2) * deep * (0.8 + noise(seed + ':under', i, j, 4) * 0.4));
      const rise = Math.max(0, noise(seed + ':hill', i, j, wobble) - PLAIN) / (1 - PLAIN);
      const top = Math.round(rise * hills * Math.min(1, inner * 2) * 1.6);
      cells.set(i + ',' + j, { i, j, top, bottom: Math.min(bottom, -2) });
    }
  const list = [...cells.values()];
  const reach = Math.max(...list.map((c) => Math.hypot(c.i, c.j) + 0.75)) * CELL;
  const east = list.filter((c) => c.j === 0).reduce((a, b) => (b.i > a.i ? b : a));
  return { cells: list, reach, fall: r() < 0.45 ? east : null };
}

// How high an island's ground reaches round a spot, blocks above its level land: hills run on into the cells beside them.
export function groundNear({ cells }) {
  const tops = new Map(cells.map((c) => [c.i + ',' + c.j, c.top]));
  return (x, z) => {
    const [i, j] = [Math.round(x / CELL), Math.round(z / CELL)];
    const round = [-1, 0, 1].flatMap((di) => [-1, 0, 1].map((dj) => tops.get(i + di + ',' + (j + dj)) ?? 0));
    return Math.max(...round);
  };
}

// What someone walking on an island stands on and runs into (ui/three/play.js), in the island's own blocks from its top
// middle, from its dressing (dressSkyIsland): `landAt(x, z)` the land as the smooth style draws it (each cell's top at
// its middle, the corners shared with the cells round it, smooth in between), or null off its edge; `surfaceAt(x, z)`
// that or a building's roof over it (so a building's side is a wall), or null; `trunkAt(x, z, r)` whether a body of
// radius r there touches a tree's trunk. Before (Rex, 2027-01-02) the land was each cell's column top, half a block
// under the drawn ground, and buildings and trees were not there at all.
const TRUNK = 0.16; // blocks: a trunk's half width
export function islandGround({ ground, boxes = [], plants = [] }) {
  const key = (i, j) => i + ',' + j;
  const tops = new Map(ground.map((c) => [key(c.i, c.j), c.top]));
  const corners = new Map();
  const corner = (i, j) => {
    const k = key(i, j);
    if (!corners.has(k)) {
      const round = [
        tops.get(key(i - 1, j - 1)),
        tops.get(key(i, j - 1)),
        tops.get(key(i - 1, j)),
        tops.get(key(i, j)),
      ];
      const there = round.filter((t) => t !== undefined);
      corners.set(k, there.reduce((sum, t) => sum + t, 0) / there.length);
    }
    return corners.get(k);
  };
  const mix = (a, b, k) => a + (b - a) * k;
  function landAt(x, z) {
    const [i, j] = [Math.round(x / CELL), Math.round(z / CELL)];
    const top = tops.get(key(i, j));
    if (top === undefined) return null;
    const [u, v] = [x / CELL - (i - 0.5), z / CELL - (j - 0.5)]; // 0…1 across the cell
    const [nw, ne, sw, se] = [corner(i, j), corner(i + 1, j), corner(i, j + 1), corner(i + 1, j + 1)];
    // the 3 × 3 points the smooth land is drawn through, then the quarter the spot is in
    const grid = [
      [nw, (nw + ne) / 2, ne],
      [(nw + sw) / 2, top, (ne + se) / 2],
      [sw, (sw + se) / 2, se],
    ];
    const [a, b] = [Math.min(1, Math.floor(u * 2)), Math.min(1, Math.floor(v * 2))];
    const [s, t] = [u * 2 - a, v * 2 - b];
    return mix(mix(grid[b][a], grid[b][a + 1], s), mix(grid[b + 1][a], grid[b + 1][a + 1], s), t);
  }
  // buildings and trees filed by the cells they stand over
  const byCell = new Map();
  const file = (thing, x0, x1, z0, z1) => {
    for (let i = Math.round(x0 / CELL); i <= Math.round(x1 / CELL); i++)
      for (let j = Math.round(z0 / CELL); j <= Math.round(z1 / CELL); j++) {
        const k = key(i, j);
        if (!byCell.has(k)) byCell.set(k, { built: [], trees: [] });
        byCell.get(k)[thing.sx ? 'built' : 'trees'].push(thing);
      }
  };
  for (const b of boxes)
    if (b.part === 'building' || b.part === null)
      file(b, b.x - b.sx / 2, b.x + b.sx / 2, b.z - b.sz / 2, b.z + b.sz / 2);
  for (const p of plants) file(p, p.x, p.x, p.z, p.z);
  const near = (x, z) => byCell.get(key(Math.round(x / CELL), Math.round(z / CELL)));
  function surfaceAt(x, z) {
    let top = landAt(x, z);
    for (const b of near(x, z)?.built ?? [])
      if (Math.abs(x - b.x) <= b.sx / 2 && Math.abs(z - b.z) <= b.sz / 2)
        top = Math.max(top ?? -Infinity, b.y + b.sy / 2);
    return top;
  }
  const trunkAt = (x, z, r) =>
    (near(x, z)?.trees ?? []).some((p) => Math.hypot(x - p.x, z - p.z) < TRUNK + r);
  return { landAt, surfaceAt, trunkAt };
}

const OUTSIDE = Math.max(OUTER_HALF.x, OUTER_HALF.z) + 10; // blocks from the street's middle to the nearest island's edge, at least

// Islands round a street: as many as fit on a ring round the city without crowding, each 20 times as wide as
// before. They hang past the drawn streets (10–55 blocks from their edge), so none hides them from a camera high up;
// the gap between neighbours (60–120) stays what it was with the small islands, and so does the height (top 48–96 up, the point well over the rooftops). Over
// mountains an island rises until its point clears them (`groundAt`, game/mountains.js terrainHeightAt).
// `above(x, z, reach)`: how high what stands round there reaches (megaSites.js), which an island keeps over too.
export function skyIslands(key, typeName, groundAt = null, above = null) {
  const r = rng(hs(key + ':skyislands'));
  const want = Math.min(MAX_ISLANDS, Math.ceil(islandCount(typeName) / 2) + Math.floor(r() * 3));
  let angle = r() * 2 * Math.PI;
  const list = [];
  const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) >= a.reach + b.reach + Math.max(a.gap, b.gap);
  for (let i = 0; i < want; i++) {
    const seed = key + ':sky' + i;
    const small = 15 + Math.floor(r() * 16); // the old radius, which keeps the old depth and height
    const radius = small * WIDER;
    const depth = islandDepth(seed, small);
    const shape = islandShape(seed, radius, depth);
    const isle = { seed, radius, depth, shape, reach: shape.reach, gap: 60 + r() * 60 };
    const distance = OUTSIDE + r() * 45 + isle.reach;
    const at = (a) => ({ ...isle, x: Math.cos(a) * distance, z: Math.sin(a) * distance });
    // step round from the last one until this one clears it (never more than once round)
    for (let turn = 0; list.length && !apart(at(angle), list.at(-1)) && turn < 630; turn++) angle += 0.01;
    const placed = at(angle);
    if (list.some((o) => !apart(placed, o))) break; // all the way round: no room left
    let y = Math.max(48 + r() * 48, depth + 24);
    if (groundAt) {
      const high = Math.max(
        ...shape.cells.map((c) => groundAt(placed.x + c.i * CELL, placed.z + c.j * CELL)),
      );
      y = Math.max(y, high + depth + 12);
    }
    if (above) y = Math.max(y, above(placed.x, placed.z, placed.reach) + depth + 20);
    list.push({ ...placed, y: Math.round(y) });
  }
  for (const isle of list) delete isle.gap; // only placement needs it
  return list;
}

// The islands round a street and the way down from each, planned once for both styles and before the street's ground is
// drawn (ui/three/wideStreet.js keeps trees off the stations: `skyFootprints`): { isles, plans [{ land, lift, ferry }] }.
// It yields after each island. `groundAt` as for skyIslands (game/mountains.js terrainHeightAt).
const linkPlans = new Map(); // the last two streets'
export function* planSkyLinks(seed, look, civ, groundAt = null) {
  const id = [seed, civ, look.typeName, look.biome, Boolean(groundAt)].join('|');
  if (linkPlans.has(id)) return linkPlans.get(id);
  const megas = yield* megaSitesSteps(seed, civ);
  const above = megas.length ? (x, z, reach) => megaTopNear(megas, x, z, reach) : null;
  const isles = skyIslands(seed, look.typeName || 'earthlike', groundAt, above);
  const plans = [];
  for (const [index, isle] of isles.entries()) {
    const land = islandLand(isle.seed, isle.shape, look, civ);
    const sky = { seed, groundAt, isles, index };
    const lift = planSkyLift(isle, land, civ, sky);
    plans.push({ land, lift, ferry: lift ? null : planSkyFerry(isle, land, civ, sky) });
    yield;
  }
  if (linkPlans.size >= 2) linkPlans.delete(linkPlans.keys().next().value);
  const planned = { isles, plans };
  linkPlans.set(id, planned);
  return planned;
}
// What the ways down take of the ground, as turned rectangles (skyLift.js isUnderFootprint), in the street's coordinates.
export const skyFootprints = ({ plans }) =>
  plans.flatMap(({ lift, ferry }) => (lift ? liftFootprints(lift).ground : ferry ? ferryFootprints(ferry).ground : [])); // prettier-ignore

const TOP_KIND = { [NAMES.sand]: NAMES.sand, [NAMES.ice]: NAMES.ice, [NAMES.mtn]: NAMES.mtn };
const PLAZA = '#8a8a90'; // the paving between city buildings, as on the ground
const PATH = '#c9b98f';
const ASPHALT = '#4a4a52';
const PAVEMENT = '#b9b6ad';
// What lies flat on the ground, bottom to top: each level is drawn over the one before (ui/three/islandFlats.js).
export const FLAT = { plot: 0, pavement: 1, road: 2, paint: 3 };
const WHITE = '#f2f2ee';
const YELLOW = '#e8b030';
const LAMP_OUT = SIDEWALK_W - 0.04; // blocks from the road's edge to a lamp, at the back of the pavement
const CAMP_ONE_IN = 60; // meadow cells of a natural island
const RUIN_ONE_IN = 75;
const HERD_ONE_IN = 45;
const FARM_ONE_IN = 7; // fields
const VENUE_ONE_IN = 4; // level park cells of a civilized island: a small stadium, arena or race track instead (venues.js)
const ISLAND_VENUE_LEAST = 9; // blocks: the room's shorter side
const ISLAND_NAMES = { metal: 'plain', [NAMES.road]: 'plain', [NAMES.grass]: 'plain' }; // drawn as plain boxes on an island
const WIND_STEP = 1; // blocks: a winding road is laid in pieces this long

// The roads as flat strips: pavement, asphalt, and paint where the ground has it: a yellow line down the middle of main
// roads, white dashes between lanes, zebra crossings where people live. Trails are bare earth. Lamps and lights stand on
// the pavement of towns. `flat`, `patch` and `box` put things down (dressSkyIsland).
function layRoads({ roads, nodes, bend }, civ, flat, patch, box) {
  const floor = 0.5;
  // half the width of the road that runs along `dir` at a node, 0 without one: the wider of its two arms, or the narrower
  const halfAt = ({ arms }, dir, pick = Math.max) => {
    const widths = [arms[dir % 4], arms[(dir + 2) % 4]].filter(Boolean).map((road) => road.width / 2);
    return widths.length ? pick(...widths) : 0;
  };
  for (const { a, b, dir, width, cells, wind } of roads) {
    const from = nodeAt(a, b);
    const isEast = dir === 1;
    const half = width / 2;
    const at = (u, v) => (isEast ? [from.x + u, from.z + v] : [from.x + v, from.z + u]);
    // a strip from `u0` to `u1` along the road, `v` to its side; on a winding road in pieces that follow its curve
    const strip = (level, u0, u1, v, wide, colour) => {
      const [u, long] = [(u0 + u1) / 2, u1 - u0];
      if (wind) {
        const count = Math.max(1, Math.ceil(long / WIND_STEP));
        const on = (uu, vv) => {
          const p = bend(...at(uu, vv));
          return [p.x, p.z];
        };
        for (let k = 0; k < count; k++) {
          const [s0, s1] = [u0 + (long * k) / count, u0 + (long * (k + 1)) / count];
          patch([on(s0, v - wide / 2), on(s1, v - wide / 2), on(s1, v + wide / 2), on(s0, v + wide / 2)], colour, level); // prettier-ignore
        }
      } else if (isEast) flat(from.x + u, from.z + v, long, wide, colour, level);
      else flat(from.x + v, from.z + u, wide, long, colour, level);
    };
    const nodesOn = [nodes.get(a + ',' + b), nodes.get(a + DIRS[dir][0] + ',' + (b + DIRS[dir][1]))];
    const ends = nodesOn.map((node) => halfAt(node, dir + 1)); // half the road it meets
    // it covers the junction where it ends there; a road going on carries on itself, perhaps at another width
    const past = nodesOn.map((node, n) => (node.arms[n ? dir : (dir + 2) % 4] ? 0 : halfAt(node, dir + 1, Math.min))); // prettier-ignore
    if (civ === null) {
      strip(FLAT.road, -0.6, CELL + 0.6, 0, 1.2, TRAIL.c);
      continue;
    }
    strip(
      FLAT.pavement,
      -past[0] - (past[0] && SIDEWALK_W),
      CELL + past[1] + (past[1] && SIDEWALK_W),
      0,
      width + 2 * SIDEWALK_W,
      PAVEMENT,
    );
    strip(FLAT.road, -past[0], CELL + past[1], 0, width, ASPHALT);
    const inTown = cells.some(isUrban);
    const joins = nodesOn.map((node) => armsOf(node).length > 2);
    // the radius of the corners on either side (north or west, south or east) at both ends, and where the crossing begins
    const corners = nodesOn.map(({ corners: r }, end) => {
      const arm = end ? (dir + 2) % 4 : dir;
      const [left, right] = [r[(arm + 3) % 4], r[arm]];
      return (dir === 1) === !end ? [left, right] : [right, left];
    });
    const back = corners.map((both) => (both.includes(BIG_R) ? BIG_CROSS : 0) + 0.3);
    const start = joins[0] ? ends[0] + back[0] + 1.1 : 0;
    const stop = CELL - (joins[1] ? ends[1] + back[1] + 1.1 : 0);
    if (width >= 4) for (const v of [-0.1, 0.1]) strip(FLAT.paint, start, stop, v, 0.08, YELLOW);
    for (let v = width >= 4 ? 1 : 0; v < half; v++)
      for (const side of v ? [-v, v] : [0])
        for (let u = 0.8; u < CELL; u += 3.2)
          if (u >= start && u + 1.2 <= stop) strip(FLAT.paint, u, u + 1.2, side, 0.08, WHITE);
    if (!inTown) continue;
    joins.forEach((isJunction, end) => {
      if (!isJunction) return;
      const u = end ? CELL - ends[1] - back[1] - 0.7 : ends[0] + back[0];
      for (let v = -half + 0.35; v < half; v += 0.7) strip(FLAT.paint, u, u + 0.7, v, 0.35, WHITE);
      // one more over what the curve still adds to the road there
      corners[end].forEach((r, n) => {
        const wide = r ? depthAt(r, back[end] + 0.7) - 0.1 : 0;
        if (wide > 0.1) strip(FLAT.paint, u, u + 0.7, (n ? 1 : -1) * (half + 0.05 + wide / 2), wide, WHITE);
      });
    });
    for (const [u, side] of [
      [Math.max(CELL / 4, ends[0] + corners[0][0] + 0.3), -1], // past the corner's curve
      [Math.min((CELL * 3) / 4, CELL - ends[1] - corners[1][1] - 0.3), 1],
    ]) {
      // prettier-ignore
      const v = side * (half + LAMP_OUT);
      const [x, z] = isEast ? [from.x + u, from.z + v] : [from.x + v, from.z + u];
      const over = -side * 0.35;
      box(x, floor + 1.25, z, 0.08, 2.5, 0.08, 'plain', '#3a3f48');
      if (isEast) box(x, floor + 2.5, z + over, 0.16, 0.08, 0.7, 'glass', LAMP_GLASS);
      else box(x + over, floor + 2.5, z, 0.7, 0.08, 0.16, 'glass', LAMP_GLASS);
    }
  }
  if (civ === null) return;
  for (const node of nodes.values()) {
    layCorners(node, patch);
    if (armsOf(node).length < 3 || !node.arms.some((road) => road?.cells.some(isUrban))) continue;
    const { x, z } = nodeAt(node.a, node.b);
    for (const quarter of [0, 2]) {
      // on the pavement half-way round the corner
      const r = node.corners[quarter];
      const out = r ? r - (r - LAMP_OUT) * Math.SQRT1_2 : LAMP_OUT;
      const side = quarter ? -1 : 1;
      const [px, pz] = [x + side * (halfAt(node, 1) + out), z - side * (halfAt(node, 0) + out)];
      box(px, floor + 0.55, pz, 0.08, 1.1, 0.08, 'plain', '#3a3f48');
      box(px, floor + 1.2, pz, 0.16, 0.42, 0.16, 'plain', '#2a2a2e');
    }
  }
}

// The round corners of a node: asphalt out to the curve and pavement behind it, and where a road only turns, pavement over
// the outer corner of the bend. `patch(points, colour, level)` lays a flat shape that can be seen whole from its first point.
const ARC = 8; // pieces a curve is drawn in
function layCorners({ a, b, arms, corners }, patch) {
  const { x, z } = nodeAt(a, b);
  // from the corner point (px, pz), whose block lies toward (sx, sz), to the curve of radius r whose middle is `size` in from it
  const fan = (px, pz, sx, sz, size, r) => {
    const points = [[px, pz], [px + sx * size, pz]]; // prettier-ignore
    for (let k = 0; k <= ARC; k++) {
      const angle = (k / ARC) * (Math.PI / 2);
      points.push([px + sx * (size - r * Math.sin(angle)), pz + sz * (size - r * Math.cos(angle))]);
    }
    return [...points, [px, pz + sz * size]];
  };
  corners.forEach((r, dir) => {
    if (!r) return;
    const [sx, sz] = [dir < 2 ? 1 : -1, dir === 1 || dir === 2 ? 1 : -1];
    const upright = arms[dir % 2 ? (dir + 1) % 4 : dir]; // the arm north or south
    const level = arms[dir % 2 ? dir : (dir + 1) % 4];
    const [w, h] = [upright.width / 2, level.width / 2];
    patch(fan(x + sx * w, z + sz * h, sx, sz, r, r - SIDEWALK_W), PAVEMENT, FLAT.pavement);
    patch(fan(x + sx * w, z + sz * h, sx, sz, r, r), ASPHALT, FLAT.road);
    if (armsOf({ arms }).length > 2) return;
    const outer = r + 2 * Math.min(w, h); // round the same middle
    patch(fan(x - sx * w, z - sz * h, sx, sz, outer, outer), PAVEMENT, FLAT.paint);
  });
}

// One island's look for its street: boxes { x, y, z, sx, sy, sz, name, colour, variant, part } centred at (x, y, z)
// from the island's top middle (`part` = 'ground', 'woods', 'building' or 'fall' where the smooth style draws something
// rounder, ui/three/smoothIslands.js); `flats` lying on level ground { x, z, sx, sz, y, colour, level } (see FLAT), or { points } in place of the size; the
// cells' ground { i, j, top, bottom, colour }; real trees { kind, seed, x, y, z, size } standing at height y; `herds`, the
// spots where animals graze; `land` (islandLand.js), which its traffic runs on; and a summary of what is
// on it (`parts` counts, for describeIsland). `civ` is the planet's level (0–5) or null for a natural world.
// `sky` { seed (the street's), groundAt, isles, index }: plan the island's sky lift down to that street's ground (skyLift.js),
// `lift`, and clear and pave its way from the road to the top station; without it the island has none.
export function dressSkyIsland(isle, look, civ, sky = null) {
  const { seed, shape } = isle;
  const biome = look.biome || 'temperate';
  const wet = look.lakes || biome === 'volcanic';
  const sandy = look.sea || look.shore || look.oceanMode || biome === 'beach';
  const park = look.park?.length ? look.park : [look.groundColour];
  const topKind = TOP_KIND[look.ground] || NAMES.grass;
  const trees = (look.trees || []).filter((k) => !WALK_THROUGH.has(k));
  const style = styleOf(biome);
  const boxes = [],
    flats = [],
    plants = [],
    ground = [],
    herds = [];
  const parts = { city: 0, town: 0, suburb: 0, park: 0, field: 0, woods: 0, pond: 0, meadow: 0, lift: 0, buildings: 0, camps: 0, ruins: 0, venues: 0, crops: new Set() }; // prettier-ignore
  const venues = []; // [{ kind, x, z (the venue's corner), L, S, along, floor, colours }] for islandLife
  const box = (x, y, z, sx, sy, sz, name, colour, variant = 0, part = null) =>
    boxes.push({ x, y, z, sx, sy, sz, name, colour, variant, part });
  const flat = (x, z, sx, sz, colour, level) => flats.push({ x, z, sx, sz, y: 0.5, colour, level });
  const patch = (points, colour, level) =>
    flats.push({ x: points[0][0], z: points[0][1], points, y: 0.5, colour, level });
  // planned before (planSkyLinks), or here
  const { plan } = sky ?? {};
  const land = plan?.land ?? islandLand(seed, shape, look, civ);
  const lift = sky ? (plan ? plan.lift : planSkyLift(isle, land, civ, sky)) : null;
  if (lift) layLiftWay(lift.way, flat);
  const ferry = sky && !lift ? (plan ? plan.ferry : planSkyFerry(isle, land, civ, sky)) : null; // airships where no rope fits
  if (ferry) layFerryPort(ferry.port, flat);
  const peak = Math.max(...shape.cells.map((c) => c.top));
  layRoads(land, civ, flat, patch, box);
  // the top station or the sky port's pad, in the island's blocks: no crown reaches into it (Rex, 2026-12-31)
  const tops = (lift ? liftFootprints(lift).top : ferry ? ferryFootprints(ferry).top : []).map((r) => ({ ...r, x: r.x - isle.x, z: r.z - isle.z })); // prettier-ignore
  const isNearLink = (x, z, reach) =>
    isUnderFootprint(tops, x, z, reach) || Boolean(lift && isOnLiftWay(lift, x, z, reach, reach));
  // nothing stands on a winding road or its pavement, nor on the way to the sky lift or its station
  const isOnRoad = (x, z, hx, hz) => land.isOnWinding(x, z, hx, hz) || isNearLink(x, z, Math.max(hx, hz));

  for (const c of land.cells) {
    const x = c.i * CELL,
      z = c.j * CELL;
    const floor = c.top + 0.5; // the cell's walking surface
    const salt = `:${c.i},${c.j}`;
    const r = rng(hs(seed + ':dress' + salt));
    const oneIn = (n, what) => hs(seed + salt + what) % n === 0;
    const isOpen = c.isLevel && c.use === 'meadow' && !c.sides.some(Boolean); // room for a camp, a ruin or a herd
    // the rock body under the surface layer, down to the cell's bottom
    box(
      x,
      (c.top - 0.5 + c.bottom) / 2,
      z,
      CELL,
      c.top - 0.5 - c.bottom,
      CELL,
      NAMES.mtn,
      look.rock,
      0,
      'ground',
    );
    let name = topKind,
      colour = park[hs(seed + salt) % park.length];
    if (c.use === 'city') [name, colour] = ['stone', PLAZA];
    else if (c.use === 'pond') [name, colour] = [NAMES.water, look.water];
    else if (sandy && c.isRim) [name, colour] = [NAMES.sand, look.sand];
    else if (biome === 'alpine' && peak >= 3 && c.top >= peak - 1)
      [name, colour] = [NAMES.ice, look.peakColour];
    else if (topKind === NAMES.grass && c.use === 'meadow' && biome === 'volcanic')
      [name, colour] = [SOIL, ''];
    box(x, c.top, z, CELL, 1, CELL, name, colour, hs(seed + salt + 'v') % 3, 'ground');
    ground.push({ i: c.i, j: c.j, top: floor, bottom: c.bottom, colour: colour || look.groundColour });
    parts[c.use]++;

    // `count` trees of the street's kinds, somewhere in the rectangle `room` (from the cell's middle)
    const plant = (count, { x0, x1, z0, z1 }, [least, most]) => {
      for (let n = 0; n < count && trees.length; n++) {
        const kind = trees[Math.floor(r() * trees.length)];
        const [u, v] = [x0 + r() * (x1 - x0), z0 + r() * (z1 - z0)];
        const size = least + r() * (most - least);
        const own = seed + salt + ':t' + n;
        const crown = 0.85 * plantLook(kind, own).scale * size + 0.3; // how far its leaves reach
        if (!isOnRoad(x + u, z + v, 0.6, 0.6) && !isNearLink(x + u, z + v, crown)) plants.push({ kind, seed: own, x: x + u, y: floor, z: z + v, size }); // prettier-ignore
      }
    };
    const edges = edgesOf(c).map((e, n) => (c.bent[n] ? 0 : e)); // a winding road has left the cell's edge
    const inside = (by) => {
      const out = c.isLevel ? Math.max(by, cornerInset(c)) : CELL / 4; // on a slope only the middle is at the cell's own height
      return { x0: edges[3] + out - CELL / 2, x1: CELL / 2 - edges[1] - out, z0: edges[0] + out - CELL / 2, z1: CELL / 2 - edges[2] - out }; // prettier-ignore
    };
    const build = (list) => {
      for (const b of list) box(x + b.x, floor + b.y, z + b.z, b.sx, b.sy, b.sz, b.name, b.colour, hs(seed + salt + b.x) % 3, b.part); // prettier-ignore
      parts.buildings++;
    };
    const place = (cubes, dx, dz) => {
      for (const q of cubes)
        box(x + dx + q.x, floor + q.y + q.s / 2, z + dz + q.z, q.s, q.s, q.s, q.mat, q.c);
    };

    if (c.use === 'city' || c.use === 'town' || c.use === 'suburb') {
      for (const lot of cellLots(seed, c)) build(buildingBoxes(seed + salt, lot, c, civ, style));
      const yard = yardOf(c);
      if (!yard) continue;
      const [w, d] = [yard.x1 - yard.x0, yard.z1 - yard.z0];
      if (c.use === 'city') flat(x + yard.x0 + w / 2, z + yard.z0 + d / 2, w, d, park[0], FLAT.plot);
      if (Math.min(w, d) > 3) plant(1 + Math.floor((w * d) / 60), { x0: yard.x0 + 1.3, x1: yard.x1 - 1.3, z0: yard.z0 + 1.3, z1: yard.z1 - 1.3 }, [0.8, 1.3]); // prettier-ignore
    } else if (c.use === 'park' && civ !== null && c.isLevel && oneIn(VENUE_ONE_IN, 'venue')) {
      const room = inside(0.8);
      const [w, d] = [room.x1 - room.x0, room.z1 - room.z0];
      if (Math.min(w, d) < ISLAND_VENUE_LEAST) continue;
      const along = w >= d ? 'x' : 'z';
      const [L, S] = along === 'x' ? [w, d] : [d, w];
      const kinds = Object.keys(VENUE_SIZES);
      const kind = kinds[hs(seed + salt + 'venue kind') % kinds.length];
      const colours = venueColours(rng(hs(seed + salt + 'venue look')));
      for (const b of designVenue(kind, L, S, colours)) {
        const [bx, bz, sx, sz] = along === 'x' ? [b.x, b.z, b.w, b.d] : [b.z, b.x, b.d, b.w];
        box(
          x + room.x0 + bx,
          floor + b.y + b.h / 2,
          z + room.z0 + bz,
          sx,
          b.h,
          sz,
          ISLAND_NAMES[b.mat] ?? b.mat,
          b.c,
        );
      }
      venues.push({ kind, x: x + room.x0, z: z + room.z0, L, S, along, floor, colours });
      parts.venues++;
    } else if (c.use === 'park') {
      const room = inside(1.8);
      const [w, d] = [room.x1 - room.x0, room.z1 - room.z0];
      const [mx, mz] = [(room.x0 + room.x1) / 2, (room.z0 + room.z1) / 2];
      flat(x + mx, z + mz, w + 3.6, 1, PATH, FLAT.plot);
      flat(x + mx, z + mz, 1, d + 3.6, PATH, FLAT.plot);
      if (oneIn(3, 'fountain')) {
        box(x + mx, floor + 0.25, z + mz, 2.4, 0.5, 2.4, 'stone', '#b8b4aa');
        box(x + mx, floor + 0.3, z + mz, 2, 0.5, 2, NAMES.water, look.water);
        box(x + mx, floor + 0.7, z + mz, 0.3, 1.4, 0.3, 'stone', '#b8b4aa');
      }
      for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) // prettier-ignore
        plant(1 + (hs(seed + salt + u + v) % 2), {
          x0: u ? mx + 2.2 : room.x0,
          x1: u ? room.x1 : mx - 2.2,
          z0: v ? mz + 2.2 : room.z0,
          z1: v ? room.z1 : mz - 2.2,
        }, [1, 2]); // prettier-ignore
    } else if (c.use === 'woods') {
      // a wood seen from afar: rounded clumps of the street's own trees, with single trees between them
      if (!trees.length) continue;
      // a wood runs on into the next cell, and keeps back from anything else
      const back = DIRS.map(([di, dj], n) => {
        const next = land.cellAt(c.i + di, c.j + dj);
        return (!c.sides[n] || c.bent[n]) && next?.use === 'woods' && next.top === c.top ? 0 : 3.5;
      });
      const room = { x0: edges[3] + back[3] - CELL / 2, x1: CELL / 2 - edges[1] - back[1], z0: edges[0] + back[0] - CELL / 2, z1: CELL / 2 - edges[2] - back[2] }; // prettier-ignore
      const kind = trees[hs(seed + salt + 'k') % trees.length];
      for (let n = 0; n < 5; n++) {
        const { leaf } = plantLook(kind, seed + salt + n);
        const [wide, h] = [4 + r() * 3, 2.5 + r() * 2.5];
        const [u, v] = [room.x0 + r() * (room.x1 - room.x0), room.z0 + r() * (room.z1 - room.z0)];
        if (!isOnRoad(x + u, z + v, wide / 2, wide / 2))
          box(x + u, floor + h / 2, z + v, wide, h, wide, NAMES.forest, leaf, n % 3, 'woods');
      }
      plant(3, inside(1.8), [1.5, 2.6]);
    } else if (c.use === 'field') {
      const side = c.sides.findIndex((width, n) => width && !c.bent[n]); // a farm faces a straight road
      const farm = side >= 0 && oneIn(FARM_ONE_IN, 'farm') ? farmBoxes(seed + salt, c, side, style) : [];
      const hasFarm = farm.length > 0 && farm.every((q) => isOffCorners(c, q) && !isOnRoad(x + q.x, z + q.z, q.sx / 2, q.sz / 2)); // prettier-ignore
      if (hasFarm) build(farm);
      const room = inside(0.4);
      if (hasFarm) room[['z0', 'x1', 'z1', 'x0'][side]] += (side === 0 || side === 3 ? 1 : -1) * 5;
      sow(c, room, { x, z, floor }, { seed: seed + salt, r, look, parts, flat, box, isOnRoad });
    } else if (c.use === 'meadow') {
      if (civ === null && isOpen && oneIn(CAMP_ONE_IN, 'camp')) {
        for (const q of campThings(seed + salt)) place(featureCubes({ x: 0, y: 0, ...q.thing }), q.x, q.z);
        parts.camps++;
      } else if (civ === null && isOpen && oneIn(RUIN_ONE_IN, 'ruin')) {
        const kind = RUIN_KINDS[hs(seed + salt + 'kind') % RUIN_KINDS.length];
        const turned = hs(seed + salt + 'turn') % 2 === 0;
        const [w, d] = ruinSize(kind, turned);
        place(ruinCubes({ kind, turned, stone: stoneOf(biome) }, 0, 0, seed + salt), -w / 2, -d / 2);
        parts.ruins++;
      } else if (civ === null && isOpen && oneIn(HERD_ONE_IN, 'herd'))
        herds.push({ x, y: floor, z, seed: seed + salt });
      else if (r() < 0.45) plant(1 + Math.floor(r() * 2), inside(1.8), [1.2, 2.6]);
    }
  }
  if (shape.fall && wet) {
    const { i, j, top, bottom } = shape.fall;
    const x = (i + 0.5) * CELL + 1;
    box(x, (top + bottom - 30) / 2, j * CELL, 2, top - bottom + 30, 4, NAMES.water, look.water, 0, 'fall');
    parts.fall = true;
  }
  return { boxes, flats, plants: thinned(plants), parts, ground, herds, land, lift, ferry, venues };
}

// The way from the road to the sky lift's top station: the rim cell kept open (use 'lift': nothing is built or planted
// there; elsewhere isOnLiftWay keeps things off it), a lane of road from the kerb, and a square before the station.
function layLiftWay({ out, cells, start, back }, flat) {
  cells.at(-1).use = 'lift';
  const [di, dj] = DIRS[out];
  const sign = di || dj;
  const square = back - sign * 7; // the square's far side; the way runs from the kerb to it
  const [u0, u1] = [di ? start[0] : start[1], square].sort((a, b) => a - b);
  const [mid, side] = [di ? start[1] : start[0], (u0 + u1) / 2];
  const strip = (along, length, across, colour, level) =>
    di ? flat(along, mid, length, across, colour, level) : flat(mid, along, across, length, colour, level);
  strip(side, u1 - u0, WAY, PAVEMENT, FLAT.pavement);
  strip(side, u1 - u0, WAY - 1, ASPHALT, FLAT.road);
  strip(square + sign * 3.5, 7, 2 * LIFT_STATION.wide + 6, PAVEMENT, FLAT.pavement);
}

// The island's sky port: its cell kept open (use 'lift'), paved from the road's pavement to the pad.
function layFerryPort({ cell, side, x, z }, flat) {
  cell.use = 'lift';
  const [di, dj] = DIRS[side]; // toward the road
  const [cx, cz] = [cell.i * CELL, cell.j * CELL];
  const reach = Math.max(PORT.half, PORT.wide) + 1;
  const back = Math.hypot(x - cx, z - cz); // how far the pad sits back from the cell's middle
  const [far, near] = [-back - reach, CELL / 2 - cell.sides[side] / 2]; // the pad's far side, and the kerb
  const mid = (far + near) / 2;
  if (di) flat(cx + di * mid, cz, near - far, 2 * reach, PAVEMENT, FLAT.pavement);
  else flat(cx, cz + dj * mid, 2 * reach, near - far, PAVEMENT, FLAT.pavement);
}

// At most TREE_CAP trees, the same share gone everywhere.
const thinned = (plants) =>
  plants.length <= TREE_CAP
    ? plants
    : plants.filter((_, i) => Math.floor((i * TREE_CAP) / plants.length) !== Math.floor(((i + 1) * TREE_CAP) / plants.length)); // prettier-ignore

// Sows a field: two to four plots inside `room` (from the cell's middle), none longer than the ground's largest, with a path
// between them, each with its crop in rows (game/fields.js).
function sow(c, room, { x, z, floor }, { seed, r, look, parts, flat, box, isOnRoad }) {
  // a row of crops, cut where a winding road crosses it
  const row = (mx, y, mz, sx, sy, sz, mat, colour) => {
    if (!isOnRoad(mx, mz, sx / 2, sz / 2)) return box(mx, y, mz, sx, sy, sz, mat, colour);
    const isAlong = sx > sz;
    const long = isAlong ? sx : sz;
    const count = Math.ceil(long / 0.5);
    const piece = long / count;
    let first = null;
    for (let k = 0; k <= count; k++) {
      const off = -long / 2 + (k + 0.5) * piece;
      const [px, pz] = isAlong ? [mx + off, mz] : [mx, mz + off];
      const isFree =
        k < count && !isOnRoad(px, pz, isAlong ? piece / 2 : sx / 2, isAlong ? sz / 2 : piece / 2);
      if (isFree && first === null) first = k;
      if (isFree || first === null) continue;
      const [from, to] = [-long / 2 + first * piece, -long / 2 + k * piece];
      const mid = (from + to) / 2;
      if (isAlong) box(mx + mid, y, mz, to - from, sy, sz, mat, colour);
      else box(mx, y, mz + mid, sx, sy, to - from, mat, colour);
      first = null;
    }
  };
  const cut = ([from, to], most) => {
    const half = from + (to - from) * (0.4 + r() * 0.2);
    return to - from > most || r() < 0.35 ? [[from, half - 0.3], [half + 0.3, to]] : [[from, to]]; // prettier-ignore
  };
  const all = CROPS_BY_BIOME[look.biome];
  for (const [x0, x1] of cut([room.x0, room.x1], FIELD_MAX.w))
    for (const [z0, z1] of cut([room.z0, room.z1], FIELD_MAX.h)) {
      const kind = r() < 0.7 ? c.crop : all[Math.floor(r() * all.length)];
      const crop = fieldBoxes(kind, seed, look.water).find((b) => b.mat !== NAMES.water);
      const [w, d] = [x1 - x0, z1 - z0];
      const [mx, mz] = [x + x0 + w / 2, z + z0 + d / 2];
      parts.crops.add(CROPS[kind].label);
      flat(mx, mz, w, d, CROPS[kind].ground, FLAT.plot);
      const isAlong = r() < 0.5; // the rows run along x
      const rows = Math.max(1, Math.floor((isAlong ? d : w) / 2.4));
      for (let n = 0; n < rows; n++) {
        const off = ((n + 0.5) / rows - 0.5) * (isAlong ? d : w);
        row(mx + (isAlong ? 0 : off), floor + crop.h / 2, mz + (isAlong ? off : 0), isAlong ? w - 0.6 : 1.1, crop.h, isAlong ? 1.1 : d - 0.6, crop.mat, crop.c); // prettier-ignore
      }
    }
}

// A camp as on natural streets (wilds.js): tents round a fire, logs to sit on, a crate.
function campThings(seed) {
  const cloth = CLOTHS[hs(seed + ':cloth') % CLOTHS.length];
  const tents = 2 + (hs(seed + ':tents') % 3);
  return [
    { x: 0, z: 0, thing: { kind: 'campfire' } },
    ...SIDES.slice(0, tents).map(({ dx, dy, turn }) => ({ x: dx * 2, z: dy * 2, thing: { kind: 'tent', turn, cloth } })), // prettier-ignore
    ...SIDES.slice(2).map(({ dx, dy, turn }) => ({ x: dx, z: dy, thing: { kind: 'log', turn } })),
    { x: 2, z: 2, thing: { kind: 'crate' } },
  ];
}

// A line for the island viewer, e.g. "Sky island 2 of 3: a giant temperate island with a city, farmland and woods".
const SIZE_WORDS = [
  [400, 'vast'],
  [520, 'huge'],
  [Infinity, 'giant'],
];
export function describeSkyIsland(index, count, isle, dressed, look) {
  const size = SIZE_WORDS.find(([below]) => isle.radius < below)[1];
  const { parts } = dressed;
  const liquid = look.biome === 'volcanic' ? 'lava' : 'water';
  const parts2 = [
    parts.city > 0 && 'a city',
    parts.town > 0 && (parts.town > 22 ? 'a town' : 'a village'),
    parts.field > 0 && 'farmland' + (parts.crops.size ? ` (${[...parts.crops].slice(0, 2).join(', ')})` : ''),
    parts.woods > 0 && 'woods',
    parts.pond > 0 && (liquid === 'lava' ? 'lava pools' : 'lakes'),
    parts.camps > 0 && 'camps',
    parts.ruins > 0 && 'old ruins',
    parts.fall && (liquid === 'lava' ? 'a lavafall' : 'a waterfall'),
    dressed.lift && 'a sky lift down to the ground',
    dressed.ferry && 'a sky port with airships to the ground',
  ].filter(Boolean);
  const tail = parts2.length > 1 ? parts2.slice(0, -1).join(', ') + ' and ' + parts2.at(-1) : parts2[0];
  const what = `a ${size} ${look.biome || 'grassy'} island`;
  return `Sky island ${index + 1} of ${count}: ${tail ? what + ' with ' + tail : 'a bare ' + what.slice(2)}`;
}
