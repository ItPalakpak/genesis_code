// Everything solid on a street at people's height, in one list made from the same boxes the 3D street draws: walls,
// plants, crops, lamps, benches, railings, fences, kerbs, station buildings, pylons, piers. From it come the place
// where someone stands on a tile (`spot`: beside a lamp, not in it), the way they take from one tile to the next
// (`route`, or null when a fence or wall is between) and how high a flyer must be to pass over (`skyAt`).
// Units: map tiles across (tile (x, y) spans x…x+1), blocks up from the bottom of the ground.
import { megaSolidBoxes } from './megaSites.js';
import { W, NAMES, hs } from './world.js';
import {
  GROUND,
  GIANT_CUBE,
  WALK_THROUGH,
  giantVoxels,
  plantLook,
  plantVoxels,
  streetHeight,
  streetPlants,
} from './space.js';
import { streetStructures, parkFeatures, featureCubes } from './structures.js';
import { fieldTile, PAVEMENT } from './fields.js';
import { streetRoads } from './roads.js';
import { parkingBoxes } from './parking.js';
import { airportBoxes } from './airports.js';
import { portBoxes } from './ports.js';
import { streetSubway, subwayBoxes } from './subway.js';
import { elevatedLines, elevatedBoxes, stationBuildingBoxes, stationFootprints } from './elevated.js';
import { streetHighways, highwayBoxes } from './highways.js';
import { levelLots } from './mountains.js';
import { roadHeightAt, streetLift } from './mountainRoutes.js';
import { cableCarBoxes } from './cableCar.js';
import { BARK } from './pixelPatterns.js';
import { runSteps } from './steps.js';

const PLANTS_A_STEP = 25;
export const BODY = { half: 0.13, tall: 0.58 }; // a street figure seen from above, and its height
const STEP_UP = 0.13; // anything this low (kerbs, paint) is walked over, not round
const ROOMY = BODY.half + 0.02; // room kept when choosing a place or a way, so nobody grazes what they pass
export const CLIFF = 3; // blocks: a step this high (up or down) between tiles is a cliff that walkers go round
const REACH_UP = 2; // blocks above the ground that people can touch
const PLANT_CUBE = 1 / 3; // as the 3D street draws them
const SAMPLE = 0.04; // tiles between the places checked along a way (twice the room kept: nothing thin slips between)
const CLIMB_RATE = 4; // blocks a flyer rises or sinks per tile on its way over something tall
const HARD_PLANT_PARTS = new Set(['trunk', 'cactus']); // leaves and stalks give way when there is no other way
const OFFSETS = [-0.36, -0.27, -0.18, -0.09, 0, 0.09, 0.18, 0.27, 0.36];
const SPOTS = OFFSETS.flatMap((dx) => OFFSETS.map((dy) => [dx, dy])).sort(
  (a, b) => Math.hypot(...a) - Math.hypot(...b),
);
const cache = new WeakMap(); // street map → its solids

// The plants that really grow on a street, and the tiles they take: not on `closed` tiles (dug out for a subway
// station, under a station building) nor where the ground is kept clear.
const FAT_TRUNKS = new Set(['baobab']); // as wide as the whole plant: may spill onto the next tile
export function grownPlants(view, look, closed) {
  const taken = new Set(closed);
  const all = streetPlants(view.g, view.seed, look);
  const fat = all.filter(
    (p) => FAT_TRUNKS.has(p.kind) && !p.foot && treeCube(p, `${view.seed}:${p.x},${p.y}`) * 3 > 1,
  );
  const plants = all.filter((plant) => {
    const i = plant.y * W + plant.x;
    const cell = view.g[i];
    const small = WALK_THROUGH.has(plant.kind);
    if (closed.has(i) || cell?.noPlant || (cell?.noTree && !small)) return false;
    // no room for grass and a walker beside a trunk that spills over
    if (small && fat.some((t) => Math.abs(t.x - plant.x) <= 1 && Math.abs(t.y - plant.y) <= 1)) return false;
    const foot = plant.foot ?? 0;
    for (let dy = -foot; dy <= foot; dy++)
      for (let dx = -foot; dx <= foot; dx++) taken.add((plant.y + dy) * W + plant.x + dx);
    return true;
  });
  return { plants, taken };
}
// How far a plant, lamp or bench on tile (x, y) stands back from the roads beside it, as [dx, dz], so the pavement
// along the kerb stays free to walk on.
const SET_BACK = 0.24;
export function setBack(g, x, y) {
  const road = (dx, dy) => {
    const [nx, ny] = [x + dx, y + dy];
    return nx >= 0 && ny >= 0 && nx < W && ny < g.length / W && g[ny * W + nx].n === NAMES.road ? 1 : 0;
  };
  return [(road(-1, 0) - road(1, 0)) * SET_BACK, (road(0, -1) - road(0, 1)) * SET_BACK];
}
// How a street's plant stands on its tile: a function giving each of its cubes { x, y, z, part } as { x, y, z, s }, its
// middle from the middle of the tile and its size, or null for one that is left out. Flowers and grasses grow in one
// corner of their tile, so there is room to walk past. Leaves that would hang in people's faces over the next tile or
// the pavement are trimmed; `groundOf` is the height of every tile, since on a slope the next one may lie higher.
const CLUMP = 0.6; // a small plant's width against a whole tile
const BY_A_WALL = 0.65; // the size of a tree beside a building, against one in the open
const WALL_BACK = 0.2; // how far a tree beside a building stands back from it
const EAVES = 0.27; // tiles a building's roof may reach out past its own
const HEADROOM = BODY.tall + 0.05;
const TRUCK_ROOM = 1.35; // over a road: a truck (1.17) and a little air
export function plantPlacer(plant, key, g, groundOf) {
  const { small, dx, dz, s, clearTo } = plantStand(plant, key, g, groundOf);
  return (c) => {
    const at = { x: dx + c.x * s, z: dz + c.z * s, y: c.y * s, s };
    if (small || !softPart(plant, c.part)) return at;
    const r = s / 2 - 1e-6;
    const inTheWay = [-r, r].some((ex) => [-r, r].some((ez) => at.y < clearTo(at.x + ex, at.z + ez)));
    return inTheWay ? null : at;
  };
}
const isBuilding = (g, x, y) =>
  x >= 0 && y >= 0 && x < W && y < g.length / W && g[Math.floor(y) * W + Math.floor(x)].n === NAMES.bld;
const nearWall = (g, x, y) =>
  [-EAVES, EAVES].some((dx) => [-EAVES, EAVES].some((dy) => isBuilding(g, x + dx, y + dy)));
const hasWallBeside = (g, { x, y }) =>
  [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => isBuilding(g, x + dx, y + dy)));
// Tiles from (x, y) to the nearest building's eaves, as far as the widest crown (Infinity past that).
const WIDEST = 5;
function wallDistance(g, x, y) {
  let nearest = Infinity;
  for (let ty = Math.floor(y) - WIDEST; ty <= y + WIDEST; ty++)
    for (let tx = Math.floor(x) - WIDEST; tx <= x + WIDEST; tx++) {
      if (!isBuilding(g, tx, ty)) continue;
      const out = [x - tx, y - ty].map((v) => Math.max(0, -EAVES - v, v - 1 - EAVES));
      nearest = Math.min(nearest, Math.hypot(...out));
    }
  return nearest;
}
const awayFromWalls = (g, { x, y }) => {
  const wall = (dx, dy) => (isBuilding(g, x + dx, y + dy) ? 1 : 0);
  return [(wall(-1, 0) - wall(1, 0)) * WALL_BACK, (wall(0, -1) - wall(0, 1)) * WALL_BACK];
};
// Where a plant stands from the middle of its tile (dx, dz), the size of its cubes (s), and `clearTo(x, z)`: the
// height above its ground that must stay clear there; `toWall`: how far it is to the nearest building.
export function plantStand(plant, key, g, groundOf) {
  const small = WALK_THROUGH.has(plant.kind);
  const back = setBack(g, plant.x, plant.y);
  const width = back.some(Boolean) ? 1 - PAVEMENT : CLUMP;
  const grown = small ? width : hasWallBeside(g, plant) ? BY_A_WALL : 1;
  const s = plant.giant ? GIANT_CUBE : treeCube(plant, key) * grown;
  const corner = [':cornerX', ':cornerZ'].map((salt) => (hs(key + salt) % 2 ? 1 : -1) * (0.5 - width / 2));
  const [dx, dz] = small
    ? back.map((d, axis) => (d ? Math.sign(d) * (0.5 - width / 2) : corner[axis]))
    : back.map((d, axis) => d || awayFromWalls(g, plant)[axis]);
  const own = groundOf[plant.y * W + plant.x];
  const foot = plant.foot ?? 0;
  const clearTo = (x, z) => {
    const [tx, ty] = [Math.floor(plant.x + 0.5 + x), Math.floor(plant.y + 0.5 + z)];
    if (!plant.giant && nearWall(g, plant.x + 0.5 + x, plant.y + 0.5 + z)) return Infinity; // a crown stops at a wall
    if (tx < 0 || ty < 0 || tx >= W || ty >= g.length / W) return -Infinity;
    if (Math.max(Math.abs(tx - plant.x), Math.abs(ty - plant.y)) <= foot) {
      const onPavement = x * back[0] < 0 && Math.abs(x) > 0.5 - PAVEMENT;
      return onPavement || (z * back[1] < 0 && Math.abs(z) > 0.5 - PAVEMENT) ? HEADROOM : -Infinity;
    }
    const room = g[ty * W + tx].n === NAMES.road ? TRUCK_ROOM : HEADROOM;
    return climbTop(groundOf, tx, ty) - own + room;
  };
  const toWall = small || plant.giant ? Infinity : wallDistance(g, plant.x + 0.5 + dx, plant.y + 0.5 + dz);
  return { small, dx, dz, s, foot, clearTo, toWall };
}
// How a round-crowned tree (the smooth style) keeps clear of the people walking past, like the trimmed cubes above:
// its crown is lifted on a longer trunk, and drawn in where that is not enough. `crown`: { reach, bottom, canLift }
// in the tree's own units (its cubes); `sunk`: how far below its tile's height its foot is. Returns { across, lift }: the
// share of its width it keeps, and how far up the crown goes in its own units.
const LIFT_MAX = 0.5; // blocks
const RIM = Array.from({ length: 16 }, (_, k) => [Math.cos((k * Math.PI) / 8), Math.sin((k * Math.PI) / 8)]);
export function crownFit({ dx, dz, s, clearTo, toWall }, { reach, bottom, canLift }, sunk = 0) {
  const need = (across) =>
    Math.max(
      ...[0.4, 0.6, 0.8, 1].flatMap((share) =>
        RIM.map(([a, b]) =>
          clearTo(dx + a * reach * s * across * share, dz + b * reach * s * across * share),
        ),
      ),
    ) + sunk;
  const low = bottom * s;
  const most = low + (canLift ? LIFT_MAX : 0);
  let across = Math.min(1, (0.99 * toWall) / (reach * s)); // a hair short of touching
  while (across > 0.2 && need(across) > most) across -= 0.05;
  return { across, lift: Math.max(0, Math.min(most, need(across)) - low) / s };
}
const treeCube = (plant, key) => plantLook(plant.kind, key).scale * (plant.size ?? 1) * PLANT_CUBE;
// The highest ground someone on tile (x, y) may be climbing to or from.
function climbTop(groundOf, x, y) {
  const own = groundOf[y * W + x];
  return [-1, 0, 1]
    .flatMap((dy) => [-1, 0, 1].map((dx) => [x + dx, y + dy]))
    .filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < W && ny < groundOf.length / W)
    .map(([nx, ny]) => groundOf[ny * W + nx])
    .reduce((top, h) => (h - own < CLIFF ? Math.max(top, h) : top), own);
}

// The solids of a street's view; null on other layers and bare maps (nothing is in the way there).
export const solidsOf = (view) => {
  if (view.L !== 0 || !view.look) return null;
  return streetSolids(view, view.civ);
};
// …of a map, when someone has asked for them: the one on screen always has them.
export const solidsOnMap = (g) => cache.get(g) ?? null;

export const streetSolids = (view, civ) => solidsWithin(view, civ, Infinity);
// The same, worked on for about `ms` a call; null until it is done.
const making = new WeakMap(); // map → its steps under way
export function solidsWithin(view, civ, ms) {
  const { g } = view;
  if (cache.has(g)) return cache.get(g);
  if (!making.has(g)) making.set(g, makeSolids(view, civ));
  const { done, value } = runSteps(making.get(g), ms);
  if (!done) return null;
  making.delete(g);
  cache.set(g, value);
  return value;
}

// The height of the ground on every tile of a street (a building's: its lot). `lift` and `ramp`: how far a mountain
// street's tiles and climbing roads rise (game/mountains.js), or null.
export function groundHeights({ g, seed }, lift, ramp) {
  return g.map((cell, i) => {
    const x = i % W,
      y = (i - x) / W;
    if (ramp && cell.n === NAMES.road) return GROUND + ramp(x + 0.5, y + 0.5);
    return (cell.n === NAMES.bld ? GROUND : streetHeight(cell, x, y, seed)) + (lift?.[i] ?? 0);
  });
}

// In steps (steps.js): all at once it takes long enough to be seen.
function* makeSolids(view, civ) {
  const { g, seed, look } = view;
  const rows = g.length / W;
  const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < rows;
  const { structures, tops } = streetStructures(g, seed, civ);
  yield;
  const lift = levelLots(
    streetLift(seed, rows),
    structures.map((s) => s.rect),
  );
  const ramp = lift ? roadHeightAt(seed) : null; // roads that climb do it smoothly
  const isRoad = (i) => g[i].n === NAMES.road;
  const isBuilding = (i) => g[i].n === NAMES.bld;
  const groundOf = groundHeights(view, lift, ramp);
  const standing = (i) => groundOf[i] + (isBuilding(i) ? (tops.get(i) ?? 0) : 0);

  const solid = Array.from(g, () => []); // per tile: what a body in it could touch
  const low = Array.from(g, () => []); // per tile: kerbs and paint, which lift the feet
  const covers = Array.from(g, () => []); // per tile: roofs, decks and beams overhead
  const roof = Float32Array.from(g, (_, i) => standing(i)); // the top of the highest thing over each tile
  // Adds a box { x, y, z, w, h, d, yaw?, pitch? }, y its bottom from the bottom of the ground.
  const add = (b, soft = false) => {
    const [cos, sin] = [Math.cos(b.yaw ?? 0), Math.sin(b.yaw ?? 0)];
    const tilt = Math.tan(b.pitch ?? 0);
    const box = { x: b.x, z: b.z, cos, sin, hw: b.w / 2, hd: b.d / 2, y0: b.y, y1: b.y + b.h, tilt, soft };
    const rx = Math.abs(cos) * box.hw + Math.abs(sin) * box.hd,
      rz = Math.abs(sin) * box.hw + Math.abs(cos) * box.hd;
    const [low0, high] = [box.y0 - Math.abs(tilt) * box.hw, box.y1 + Math.abs(tilt) * box.hw];
    for (let y = Math.floor(b.z - rz - ROOMY); y <= Math.floor(b.z + rz + ROOMY); y++)
      for (let x = Math.floor(b.x - rx - ROOMY); x <= Math.floor(b.x + rx + ROOMY); x++) {
        if (!inside(x, y)) continue;
        const i = y * W + x;
        const over = b.x + rx > x && b.x - rx < x + 1 && b.z + rz > y && b.z - rz < y + 1;
        if (over) roof[i] = Math.max(roof[i], high);
        if (high <= groundOf[i] + STEP_UP) {
          if (high > groundOf[i]) low[i].push(box);
        } else if (low0 < groundOf[i] + REACH_UP) solid[i].push(box);
        if (high > groundOf[i] + REACH_UP) covers[i].push(box);
      }
  };
  // …one whose bottom is measured from the street's ground, which rises with the tile it is on
  const onGround = (b, soft) => {
    const [x, y] = [Math.floor(b.x), Math.floor(b.z)];
    const i = y * W + x;
    const rise = !inside(x, y) ? 0 : ramp && isRoad(i) ? ramp(b.x, b.z) : (lift?.[i] ?? 0);
    add({ ...b, y: GROUND + rise + b.y }, soft);
  };
  const cube = (c, base) => add({ x: c.x, z: c.z, y: base + c.y, w: c.s, h: c.s, d: c.s });

  for (const { cubes, rect } of structures) {
    yield;
    for (const c of cubes) cube(c, GROUND + (lift?.[rect.y * W + rect.x] ?? 0));
  }
  yield;
  for (const b of [
    ...streetRoads(g, seed).boxes,
    ...parkingBoxes(g, seed),
    ...airportBoxes(seed, civ, rows),
    ...portBoxes(seed, civ, rows),
    ...megaSolidBoxes(g, seed, civ), // the feet of the towers and world trees (megaSites.js)
  ])
    onGround(b);
  yield;
  const subway = streetSubway(g, seed, civ);
  const lines = elevatedLines(g, seed, civ);
  const highways = streetHighways(g, seed, civ);
  yield;
  for (const b of [
    ...(subway.lines.length ? subwayBoxes(subway, GROUND) : []),
    ...elevatedBoxes(lines, GROUND),
    ...stationBuildingBoxes(lines, GROUND),
    ...cableCarBoxes(seed, civ, GROUND, rows),
    ...(highways.lanes.length || highways.ramps.length ? highwayBoxes(highways, g, seed, GROUND).boxes : []),
  ])
    add(b);
  yield;

  const closed = new Set([...subway.openings, ...stationFootprints(g, seed, civ).keys()]);
  const { plants, taken } = grownPlants(view, look, closed);
  for (const [n, plant] of plants.entries()) {
    if (n % PLANTS_A_STEP === 0) yield;
    const key = `${seed}:${plant.x},${plant.y}`;
    const place = plantPlacer(plant, key, g, groundOf);
    for (const c of plant.giant ? giantVoxels(plant.kind, key) : plantVoxels(plant.kind, key)) {
      const at = place(c);
      if (at) onGroundOf(plant, { ...at, w: at.s, h: at.s, d: at.s }, softPart(plant, c.part));
    }
  }
  yield;
  // …a box placed from the middle of a plant's own tile, at that tile's height
  function onGroundOf({ x, y }, b, soft) {
    add({ ...b, x: x + 0.5 + b.x, z: y + 0.5 + b.z, y: groundOf[y * W + x] + b.y }, soft);
  }
  for (const f of parkFeatures(g, seed, taken)) {
    const [backX, backZ] = setBack(g, f.x, f.y);
    for (const c of featureCubes(f)) cube({ ...c, x: c.x + backX, z: c.z + backZ }, groundOf[f.y * W + f.x]);
  }
  g.forEach((cell, i) => {
    if (!cell.crop) return;
    const x = i % W,
      y = (i - x) / W;
    for (const b of fieldTile(g, x, y, `${seed}:${x},${y}`))
      onGroundOf({ x, y }, { ...b, x: b.x - 0.5, z: b.z - 0.5 }, b.mat !== BARK);
  });

  yield;

  const planted = solid.map((boxes, i) =>
    boxes.some((b) => b.soft && Math.floor(b.z) * W + Math.floor(b.x) === i),
  );

  // What reaches the body of someone standing on tile i: all most steps have to look at.
  const walkLists = [];
  function atWalk(i) {
    const y = groundOf[i];
    return (walkLists[i] ??= solid[i].filter((b) => {
      const slant = Math.abs(b.tilt) * (b.hw + 0.5);
      return b.y0 - slant < y + BODY.tall && b.y1 + slant > y + STEP_UP;
    }));
  }

  // Whether a body at (x, z) from height y0 to y1 touches something; `hardOnly` lets leaves and crops give way.
  function touches(x, z, y0, y1, hardOnly = false, half = BODY.half) {
    const [tx, ty] = [Math.floor(x), Math.floor(z)];
    if (!inside(tx, ty)) return false;
    const i = ty * W + tx;
    const isHit = (boxes) => hits(boxes, x, z, y0, y1, hardOnly, half);
    if (y0 === groundOf[i] && y1 <= y0 + BODY.tall) return isHit(atWalk(i));
    return isHit(solid[i]) || (y1 > groundOf[i] + REACH_UP && isHit(covers[i]));
  }

  // Where someone stands on tile i, as [x, z]: its middle, or the clear place nearest to it; null when something
  // solid fills the tile. On a building it is a place on the roof.
  const spots = new Map();
  function spot(i) {
    if (!spots.has(i)) spots.set(i, findSpot(i));
    return spots.get(i);
  }
  const place = (i) => spot(i) ?? middle(i);
  function findSpot(i) {
    const mid = middle(i);
    const y = standing(i);
    for (const [dx, dz] of SPOTS)
      if (!touches(mid[0] + dx, mid[1] + dz, y, y + BODY.tall, false, ROOMY))
        return [mid[0] + dx, mid[1] + dz];
    return isBuilding(i) ? mid : null;
  }

  // The way from tile i to the tile next to it, j: { path: [[x, z]…], edge } or null when something solid is in
  // between. `edge` is only there when the ground steps up or down: the shares of the way at which the body first
  // reaches the new tile and has wholly left the old one, so it climbs before the edge and drops after it.
  const routes = new Map();
  function route(i, j) {
    const key = i * g.length + j;
    if (!routes.has(key)) routes.set(key, findRoute(i, j));
    return routes.get(key);
  }
  // Whether there is a way at all: the quick question, for looking routes up across the whole map.
  const passable = new Map();
  function canPass(i, j) {
    const key = i * g.length + j;
    if (!passable.has(key)) passable.set(key, findPassage(i, j));
    return passable.get(key);
  }
  // Works out who can pass where for up to `ms` milliseconds, tile by tile, carrying on where it left off. The view calls
  // it every frame after arriving, so the first people to set off don't have to wait for all of it at once. Returns
  // whether that is all of it.
  let warmed = 0;
  function warm(ms) {
    const end = performance.now() + ms;
    for (; warmed < g.length && performance.now() < end; warmed++) {
      if (isBuilding(warmed) || !spot(warmed)) continue;
      for (const d of [1, -1, W, -W, W + 1, W - 1, 1 - W, -W - 1])
        if (isBeside(warmed, warmed + d) && !isBuilding(warmed + d)) canPass(warmed, warmed + d);
    }
    return warmed >= g.length;
  }
  function findPassage(i, j) {
    const [from, to] = [spot(i), spot(j)];
    const isStraight = from && to && !cutsCorner(i, j) && isClear([from, to], freeTest(i, j));
    return isStraight || Boolean(route(i, j));
  }
  function findRoute(i, j) {
    const straight = [place(i), place(j)];
    if (!spot(i)) return spot(j) && !isBuilding(j) ? withEdge(straight, i, j) : null; // out of a tile nobody could have walked onto
    const clear = clearWay(i, j);
    if (clear) return clear;
    if (isBuilding(i) || isBuilding(j))
      return leap(i, j) ?? (isShutIn(i) && spot(j) ? leap(i, j, true) : null);
    if (!isShutIn(i)) return null;
    return clearWay(i, j, true); // boxed in on every side: out through the leaves
  }
  // Up to a roof, or down from one, where walls are in the way: a leap over the top of everything there, or null when
  // something hangs over where it starts or lands.
  function leap(i, j, forced = false) {
    const over = Math.max(...tilesBetween(i, j).map((t) => roof[t]));
    const isOpenAbove = (t) => spot(t) && !touches(...spot(t), standing(t), over + BODY.tall, false, ROOMY);
    return forced || (isOpenAbove(i) && isOpenAbove(j)) ? { path: [spot(i), spot(j)], over } : null;
  }
  const tilesBetween = (i, j) => [i, j, i + (j % W) - (i % W), j + (i % W) - (j % W)]; // …and the two a diagonal passes
  // The way that touches nothing (or, with `hardOnly`, nothing but leaves and crops), or null.
  function clearWay(i, j, hardOnly = false) {
    const [from, to] = [spot(i), spot(j)];
    if (!from || !to || cutsCorner(i, j)) return null;
    const straight = [from, to];
    const beside = tilesBetween(i, j);
    if (beside.every((t) => !solid[t].length && !covers[t].length)) return withEdge(straight, i, j);
    const free = freeTest(i, j, hardOnly);
    const path =
      [straight, ...bends(i, j).map((via) => [from, via, to])].find((p) => isClear(p, free)) ??
      wayRound(from, to, beside, free);
    return path && withEdge(path, i, j);
  }
  const isBeside = (i, j) => j >= 0 && j < g.length && Math.abs((i % W) - (j % W)) <= 1;
  const isShutIn = (i) =>
    [1, -1, W, -W].every(
      (d) => !isBeside(i, i + d) || !(clearWay(i, i + d) ?? (isBuilding(i) && leap(i, i + d))),
    );
  // A diagonal step passes the corner of the two tiles beside it: no way when both stand higher (one can be passed on
  // the other's side: isFree).
  function cutsCorner(i, j) {
    const [dx, dy] = [(j % W) - (i % W), Math.floor(j / W) - Math.floor(i / W)];
    if (!dx || !dy) return false;
    const top = Math.max(standing(i), standing(j)) + STEP_UP;
    return groundOf[i + dx] > top && groundOf[i + dy * W] > top;
  }
  const isFlat = (i, j) => Math.abs(standing(i) - standing(j)) <= STEP_UP || (isRoad(i) && isRoad(j));
  // For a step from tile i to tile j: a test of whether a body at [x, z] touches nothing. Where the ground steps up or
  // down, on the lower ground it may be anywhere between the two heights: that is where it climbs or drops.
  function freeTest(i, j, hardOnly = false) {
    const [low0, high] = [Math.min(standing(i), standing(j)), Math.max(standing(i), standing(j))];
    const flat = isFlat(i, j);
    const others = tilesBetween(i, j).filter((t) => t !== i && t !== j);
    const shut = new Set(others.filter((t) => isBuilding(t) || groundOf[t] > high + STEP_UP));
    const isHigher = flat ? null : higherTest(i, j);
    return ([x, z]) => {
      if (!inside(Math.floor(x), Math.floor(z))) return false;
      if (shut.size && isOver(x, z, (t) => shut.has(t))) return false;
      const y0 = flat || !isOver(x, z, isHigher) ? low0 : high;
      return !touches(x, z, y0, (flat ? low0 : high) + BODY.tall, hardOnly, ROOMY);
    };
  }
  // Whether any part of a body at (x, z) is over a tile that passes `test`.
  function isOver(x, z, test) {
    const [x0, x1, z0, z1] = [
      Math.floor(x - ROOMY),
      Math.floor(x + ROOMY),
      Math.floor(z - ROOMY),
      Math.floor(z + ROOMY),
    ];
    return (
      test(z0 * W + x0) ||
      (x1 !== x0 && test(z0 * W + x1)) ||
      (z1 !== z0 && (test(z1 * W + x0) || (x1 !== x0 && test(z1 * W + x1))))
    );
  }
  // Whether a tile is higher ground than the lower of tiles i and j.
  function higherTest(i, j) {
    const lower = Math.min(standing(i), standing(j)) + 0.02;
    return (t) => (t === i || t === j ? standing(t) : groundOf[t]) > lower;
  }
  // `edge`: from where the body is first over higher ground, to where it last is.
  function withEdge(path, i, j) {
    if (Math.abs(standing(i) - standing(j)) < 0.02 || (isRoad(i) && isRoad(j))) return { path };
    const points = pointsAlong(path);
    const isHigher = higherTest(i, j);
    const overHigher = ([x, z]) => isOver(x, z, isHigher);
    const [reached, left] = [points.findIndex(overHigher) - 1, points.findLastIndex(overHigher) + 1];
    return { path, edge: [points[Math.max(0, reached)][2], points[Math.min(points.length - 1, left)][2]] };
  }

  // The height a flyer keeps over tile i: above everything on it and round it, rising in good time.
  const sky = flightFloor(roof, rows);

  return {
    spot,
    route,
    canPass,
    warm,
    // Whether flowers, grass or crops grow on tile i: walkable, but nicer to go round.
    isPlanted: (i) => planted[i],
    touches,
    groundOf,
    standing,
    place, // where to draw someone who is on tile i, whether or not there is room
    skyAt: (i) => sky[i],
    // Whether nothing hangs over someone standing on tile i, so they can take off and land there.
    openSky(i) {
      const at = spot(i);
      return Boolean(at) && !covers[i].some((b) => across(b, at[0], at[1], BODY.half) !== null);
    },
    // How much a kerb or the like lifts the feet at (x, z).
    kerbAt(x, z) {
      const [tx, ty] = [Math.floor(x), Math.floor(z)];
      if (!inside(tx, ty)) return 0;
      const i = ty * W + tx;
      if (isBuilding(i)) return 0; // up on the roof
      return low[i].reduce(
        (up, b) => (across(b, x, z, BODY.half) === null ? up : Math.max(up, b.y1 - groundOf[i])),
        0,
      );
    },
  };
}

const middle = (i) => [(i % W) + 0.5, Math.floor(i / W) + 0.5];
// Leaves, flowers and grass bend out of the way if they must; trunks, bushes and cacti do not.
const softPart = ({ kind }, part) =>
  WALK_THROUGH.has(kind) || (kind !== 'bush' && !HARD_PLANT_PARTS.has(part));

// How far along box b's length (x, z) lies, if a body `half` wide there overlaps it seen from above; else null.
function across(b, x, z, half) {
  const [dx, dz] = [x - b.x, z - b.z];
  const along = dx * b.cos + dz * b.sin,
    side = dz * b.cos - dx * b.sin;
  return Math.abs(along) < b.hw + half && Math.abs(side) < b.hd + half ? along : null;
}

// Whether a body `half` wide at (x, z), from height y0 to y1, touches one of `boxes`. A plain loop: getting a street ready asks
// this some millions of times.
function hits(boxes, x, z, y0, y1, hardOnly, half) {
  for (const b of boxes) {
    if (hardOnly && b.soft) continue;
    const along = across(b, x, z, half);
    if (along === null) continue;
    const rise = b.tilt * along;
    if (b.y0 + rise < y1 && b.y1 + rise > y0 + STEP_UP) return true;
  }
  return false;
}

// Places to bend a straight step at, nearest the middle of the way first: along the edge the two tiles share, or, on a
// diagonal, to either side of the corner they meet at.
function bends(i, j) {
  const [a, b] = [middle(i), middle(j)];
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const [dx, dz] = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
  return OFFSETS.toSorted((p, q) => Math.abs(p) - Math.abs(q)).map((o) => [mid[0] - dz * o, mid[1] + dx * o]);
}

// A way from one point to another through the free places of a fine grid over `tiles`, pulled as straight as `free` (a test
// of a point) allows; null when there is none.
const GRID = 0.1;
function wayRound(from, to, tiles, free) {
  const within = ([x, z]) => tiles.includes(Math.floor(z) * W + Math.floor(x));
  const key = (a, b) => a * 1000 + b;
  const seen = new Set([key(0, 0)]);
  const shut = new Set(); // places no one fits: each is looked at from all sides
  const queue = [{ a: 0, b: 0, at: from, before: null }];
  for (const node of queue) {
    if (Math.hypot(node.at[0] - to[0], node.at[1] - to[1]) <= GRID && isClear([node.at, to], free)) {
      const points = [to];
      for (let n = node; n; n = n.before) points.unshift(n.at);
      return pulledStraight(points, free);
    }
    for (let da = -1; da <= 1; da++)
      for (let db = -1; db <= 1; db++) {
        const [a, b] = [node.a + da, node.b + db];
        const id = key(a, b);
        if (seen.has(id) || shut.has(id)) continue;
        const at = [from[0] + a * GRID, from[1] + b * GRID];
        if (!within(at) || !free(at)) {
          shut.add(id);
          continue;
        }
        if (!isClear([node.at, at], free)) continue;
        seen.add(id);
        queue.push({ a, b, at, before: node });
      }
  }
  return null;
}
function pulledStraight(points, free) {
  const path = [points[0]];
  for (let n = 0; n < points.length - 1;) {
    let next = points.length - 1;
    while (next > n + 1 && !isClear([points[n], points[next]], free)) next--;
    path.push(points[next]);
    n = next;
  }
  return path;
}
// Whether every point of pointsAlong(path) is free, without listing them.
function isClear(path, free) {
  if (!free(path[0])) return false;
  for (let n = 1; n < path.length; n++) {
    const [[x0, z0], [x1, z1]] = [path[n - 1], path[n]];
    const count = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / SAMPLE));
    for (let m = 1; m <= count; m++)
      if (!free([x0 + (x1 - x0) * (m / count), z0 + (z1 - z0) * (m / count)])) return false;
  }
  return true;
}
// Points a little apart all along a path, each with its share of the way: [x, z, share].
function pointsAlong(path) {
  const lengths = path.slice(1).map((p, n) => Math.hypot(p[0] - path[n][0], p[1] - path[n][1]));
  const total = lengths.reduce((sum, d) => sum + d, 0) || 1;
  const points = [[...path[0], 0]];
  let gone = 0;
  lengths.forEach((length, n) => {
    const [[x0, z0], [x1, z1]] = [path[n], path[n + 1]];
    const count = Math.max(1, Math.ceil(length / SAMPLE));
    for (let m = 1; m <= count; m++) {
      const k = m / count;
      points.push([x0 + (x1 - x0) * k, z0 + (z1 - z0) * k, (gone + length * k) / total]);
    }
    gone += length;
  });
  return points;
}

function flightFloor(roof, rows) {
  const around = (from, drop) =>
    from.map((h, i) => {
      const x = i % W,
        y = Math.floor(i / W);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const [nx, ny] = [x + dx, y + dy];
          if (nx >= 0 && ny >= 0 && nx < W && ny < rows) h = Math.max(h, from[ny * W + nx] - drop);
        }
      return h;
    });
  let sky = around(roof, 0);
  for (let n = 0; n < Math.ceil(Math.max(...roof) / CLIMB_RATE); n++) sky = around(sky, CLIMB_RATE);
  return sky;
}
