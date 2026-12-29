// What stands in the way on a street besides buildings: trees, bushes and cacti (game/space.js streetPlants), and
// fountains, tents, campfires and crates (structures.js parkFeatures), and the thick of a ruin (ruins.js). People walk round them; flyers go over. Flowers,
// grasses, ferns, reeds, lamps, benches and logs are small enough to step past. A trunk wider than its tile (a big or giant tree's `foot`)
// blocks the tiles round it too. The same plants and features as the 3D street draws (both use the map's own seed).
import { W, H, NAMES, liquidOf, UNSAFE_LIQUIDS } from './world.js';
import { streetPlants, WALK_THROUGH } from './space.js';
import { parkFeatures } from './structures.js';
import { streetRuins, fullTiles } from './ruins.js';
import { groundOf } from './ground.js';

const SOLID_FEATURES = new Set(['fountain', 'tent', 'campfire', 'crate']);
const LOW = new Set(['bush', 'cactus']); // fill their tile at people's height, right to its edges
const cache = new WeakMap(); // per street map: { all, low } sets of blocked tile indices
const NONE = { all: new Set(), low: new Set() };

// Tiles nobody walks onto (trees, bushes, cacti, fountains, lava and acid, and the private premises of airports and
// ports: game/airports.js, game/ports.js).
export const obstacles = (view) => solidOf(view).all;
// The ones that reach a tile's edges at people's height (bushes, cacti, fountains): passers-by on the sidewalk strip
// at a tile's edge keep clear of these, while a tree's trunk stands in the middle under a high canopy.
export const lowObstacles = (view) => solidOf(view).low;

function solidOf(view) {
  // only dressed streets (buildView gives them a look) have plants; a bare map (plain mk(), tests) is open
  if (view.L !== 0 || !view.look) return NONE;
  if (cache.has(view.g)) return cache.get(view.g);
  const plants = streetPlants(view.g, view.seed, view.look);
  const planted = new Set(plants.map((p) => p.y * W + p.x));
  const all = new Set();
  const low = new Set();
  for (const p of plants) {
    if (WALK_THROUGH.has(p.kind)) continue;
    const foot = p.foot ?? 0;
    for (let dy = -foot; dy <= foot; dy++)
      for (let dx = -foot; dx <= foot; dx++) {
        const x = p.x + dx,
          y = p.y + dy;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        all.add(y * W + x);
        if (foot || LOW.has(p.kind)) low.add(y * W + x); // a wide trunk reaches its tile's edges
      }
  }
  for (const f of parkFeatures(view.g, view.seed, planted))
    if (SOLID_FEATURES.has(f.kind)) for (const set of [all, low]) set.add(f.y * W + f.x);
  for (const { cubes } of streetRuins(view.g, view.seed))
    for (const i of fullTiles(cubes)) for (const set of [all, low]) set.add(i);
  for (const set of [all, low]) for (const i of set) if (view.g[i].n !== NAMES.grass) set.delete(i); // park only
  view.g.forEach((cell, i) => UNSAFE_LIQUIDS.has(liquidOf(cell)) && all.add(i)); // nobody wades into lava or acid
  // airside and port premises: authorized personnel only; where a highway's ramp comes down; and the road inside a wide street corner
  view.g.forEach(
    (cell, i) => (cell.private || cell.rampArm || cell.rampWay || cell.corner?.isMiddle) && all.add(i),
  );
  const sets = { all, low };
  cache.set(view.g, sets);
  return sets;
}

// (x, y) if nothing stands there, else the nearest tile beside it that is clear (rooftops count: the hero may stand
// on a building). For arriving somewhere and for people who would otherwise start inside a tree. `taken` (tile
// indices, optional): where others already stand.
export function clearSpot(view, x, y, taken = new Set()) {
  const ground = groundOf(view);
  const { w, h } = ground;
  const blocked = (nx, ny) => taken.has(ny * w + nx) || ground.isBlocked(nx, ny);
  if (!blocked(x, y)) return { x, y };
  for (let ring = 1; ring < W; ring++)
    // far out on a lava sea the nearest islet may be a long way off
    for (let dy = -ring; dy <= ring; dy++)
      for (let dx = -ring; dx <= ring; dx++) {
        const nx = x + dx,
          ny = y + dy;
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (!blocked(nx, ny)) return { x: nx, y: ny };
      }
  return { x, y };
}

// The tiles these characters stand on, numbered over the whole ground of `view` (a map W wide without one).
export const standingAt = (people, view = null) => {
  const w = view ? groundOf(view).w : W;
  return new Set(people.map((c) => c.y * w + c.x));
};

// Puts a street's characters off the private premises of airports and ports: anyone standing there moves to the
// nearest free tile, and where the whole street is closed to them (a runway, a harbour basin) they are `away`:
// kept, so saves still match them, but not drawn and not moving until the street opens to them again.
export function settle(view) {
  const closed = (c) => view.g[c.y * W + c.x]?.private;
  const taken = standingAt(view.npcs.filter((c) => !closed(c)));
  for (const c of view.npcs) {
    if (closed(c)) Object.assign(c, clearSpot(view, c.x, c.y, taken));
    c.away = Boolean(closed(c));
    if (!c.away) taken.add(c.y * W + c.x);
  }
}
