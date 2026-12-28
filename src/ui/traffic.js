// The street's live traffic (roads, highways and sky lanes) and crowd, shared by the 2D map and the 3D view: one state per street view, run on real
// time (paused when the tempo is 0). Both draw loops call liveTraffic() every frame; it only moves time on once.
// Road traffic runs over the street and its 8 neighbours (game/traffic.js regionOf), so cars drive on into the
// streets round it; walking into a neighbour carries the cars both areas share over (carryOver).
import { W, H, SPAN } from '../game/world.js';
import { originOf } from '../game/ground.js';
import { state, characters } from '../game/state.js';
import { cellOf, neighbourStreets } from '../game/realms.js';
import { civLevel } from '../game/civilization.js';
import {
  makeTraffic,
  stepTraffic,
  easeDrawn,
  regionOf,
  carryOver,
  busyTiles,
  vehicleBoxes,
} from '../game/traffic.js';
import { makeCrowd, stepCrowd, spotOf, crowdSpots } from '../game/crowd.js';
import { lowObstacles, obstacles } from '../game/obstacles.js';
import { solidsOf } from '../game/solids.js';
import { makeWildlife, stepWildlife, animalTiles, animalSpot } from '../game/wildlife.js';
import { makeBirds, stepBirds } from '../game/birds.js';
import { streetHighways } from '../game/highways.js';
import {
  makeHighwayTraffic,
  mainLanesOf,
  linkHighways,
  stepHighways,
  carryHighways,
} from '../game/highwayTraffic.js';
import { makeSkyTraffic, stepSky } from '../game/skyTraffic.js';
import { stepPosition } from '../game/motion.js';
import { tempo } from './controls.js';
import { worldTime } from './clock.js';

const MAX_DT = 1; // seconds: after a hidden tab, traffic carries on instead of jumping (run in short steps)
const MIN_STEP = 8; // ms: a dozen drawings ask in the same frame, and a busy street's step takes 5 ms, so one step serves them all
const STEP_RATE = 9; // radians a second a passer-by turns: people turn on the spot, quicker than cars

let live = null;

// The story characters round here, on their feet, in the tiles of the cell in sight (tile centres, part-way along
// their steps).
function spotsOf(isCounted) {
  const [ox, oy] = originOf(state.view);
  return characters()
    .filter((c) => isCounted(c) && (!state.view.street || c.hero || c.awake))
    .map((c) => {
      const at = stepPosition(c, worldTime());
      return { x: at.x + 0.5 - ox, y: at.y + 0.5 - oy };
    });
}
// People as the drivers see them, passers-by too; flyers don't block roads.
const people = (crowd) => spotsOf((c) => c.act?.kind !== 'fly').concat(crowdSpots(crowd));
// …and as passers-by and animals see them: only those in the cell in sight, where they are themselves.
const characterSpots = () =>
  spotsOf((c) => !(c.act?.kind === 'fly' && c.act.phase === 'cruise')).filter(
    ({ x, y }) => x >= 0 && y >= 0 && x < W && y < H,
  );

// Ease each drawn heading (`face`, a map angle) toward the way its owner moves, so turns swing round instead of
// snapping. Someone off the street comes back facing their new way, not swinging round from where they left.
function easeHeadings(list, spot, rate, dt) {
  for (const o of list) {
    if (o.off) {
      o.face = undefined;
      continue;
    }
    const { dir } = spot(o);
    const target = Math.atan2(dir[1], dir[0]);
    if (o.face === undefined) o.face = target;
    const diff = Math.atan2(Math.sin(target - o.face), Math.cos(target - o.face));
    o.face += Math.sign(diff) * Math.min(Math.abs(diff), rate * dt);
  }
}

function ease(dt) {
  const { traffic, crowd } = live;
  easeDrawn(traffic, dt);
  easeHeadings(crowd.people, (p) => spotOf(crowd, p), STEP_RATE, dt);
}

// Whether `path` is a cell of land next to (or the same as) `before`'s, on the same planet: the globe wraps east-west.
function nextDoor(before, path) {
  if (!before || before.length !== path.length) return false;
  if (path.slice(0, -1).some((s, i) => s.x !== before[i].x || s.y !== before[i].y)) return false;
  return shiftOf(before, path).every((d) => Math.abs(d) <= 1);
}

// How many cells of land the one at `path` lies east and south of the one at `before` (the globe wraps east-west).
function shiftOf(before, path) {
  const [a, b] = [before, path].map((p) => cellOf(p.at(-1)));
  const round = W * SPAN;
  return [((b.col - a.col + round * 1.5) % round) - round / 2, b.row - a.row];
}

// The street and two rings of neighbours: road, highway and flying traffic all come and go only at its edge, in the
// haze. Returns the neighbours too, for the highways.
function areaOf(view) {
  const near = [1, 2].flatMap((ring) => neighbourStreets(state, state.root, state.path, ring));
  return { area: regionOf(view, near, 2), near };
}

// The highways of the street (with its ramps) and of every neighbour in the area (main lanes), as one network, so
// cars drive on from street to street; the cars of the area just left carry on where they are.
function highwayNetwork(view, civ, near, before) {
  const sims = [{ dx: 0, dy: 0, tr: makeHighwayTraffic(streetHighways(view.g, view.seed, civ), view.seed) }];
  for (const n of near) {
    const hw = streetHighways(n.view.g, n.view.seed, civ);
    if (!hw.lanes.length) continue;
    // a copy of its lanes and ramps: the ramps' traffic runs over the whole area (linkHighways picks who runs each)
    sims.push({ dx: n.dx, dy: n.dy, tr: makeHighwayTraffic(mainLanesOf(hw), n.view.seed) });
  }
  const net = linkHighways(sims);
  return before && nextDoor(before.path, state.path)
    ? carryHighways(before.highways, net, shiftOf(before.path, state.path))
    : net;
}

function areaTraffic(view, civ, area, before) {
  const traffic = makeTraffic(view.g, view.seed, civ, area);
  return before && nextDoor(before.path, state.path) ? carryOver(before.traffic, traffic) : traffic;
}

// While the 3D view is still on its way to a street, that street's traffic waits: starting it makes all the streets
// round it at once, which the 3D view does bit by bit. `fn` says whether it is under way.
let waiting = () => false;
export const holdTraffic = (fn) => (waiting = fn);

// The herds and birds of a natural street; null for both where there is a civilization.
function natureOf(view, civ) {
  if (civ !== null || !view.look) return { wildlife: null, birds: null };
  const solids = solidsOf(view);
  return { wildlife: makeWildlife(view, solids, obstacles(view)), birds: makeBirds(view, solids) };
}
function stepNature({ wildlife, birds }, dt) {
  const people = characterSpots();
  stepWildlife(wildlife, dt, people);
  const tiles = new Set(animalTiles(wildlife));
  for (const p of people) tiles.add(Math.floor(p.y) * W + Math.floor(p.x));
  stepBirds(birds, dt, people, wildlife.animals.map(animalSpot), tiles);
}

// { traffic, crowd, highway, sky, wildlife, birds, t } for the current street (t = seconds of street time, for the lights), or null off the street and on the way to one.
export function liveTraffic() {
  const view = state.view;
  if (view.L !== 0 || (live?.view !== view && waiting())) return null;
  const now = performance.now();
  if (live?.view !== view) {
    const civ = civLevel(state.root, state.path, state.realms);
    const { area, near } = areaOf(view);
    const highways = highwayNetwork(view, civ, near, live);
    live = {
      view,
      path: state.path.map((step) => ({ ...step })),
      traffic: areaTraffic(view, civ, area, live),
      crowd: makeCrowd(view.g, view.seed, civ, lowObstacles(view)),
      highways,
      highway: highways.sims[0].tr, // the current street's own (with its ramps)
      sky: makeSkyTraffic(view.g, view.seed, civ, area),
      ...natureOf(view, civ),
      t: live?.t ?? 0, // the lights carry on too, so cars carried over meet the same signals
      last: now,
    };
    ease(0);
  }
  if (now - live.last < MIN_STEP) return live;
  const dt = Math.min(MAX_DT, (now - live.last) / 1000);
  live.last = now;
  if (dt > 0 && tempo() > 0) {
    stepCrowd(live.crowd, live.t, dt, characterSpots(), vehicleBoxes(live.traffic)); // people keep apart, and off cars
    stepTraffic(live.traffic, live.t, dt, people(live.crowd));
    stepHighways(live.highways, dt, live.traffic); // street to street; helix ramps hand vehicles to the roads below
    stepSky(live.sky, dt);
    if (live.wildlife) stepNature(live, dt);
    live.t += dt;
    ease(dt);
    state.busy = busyTiles(live.traffic, crowdSpots(live.crowd), view.g.length / W); // characters keep off these
    if (live.wildlife) for (const i of animalTiles(live.wildlife)) state.busy.add(i);
  }
  return live;
}
