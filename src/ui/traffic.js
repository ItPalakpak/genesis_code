// The street's live traffic (roads, highways and sky lanes) and crowd, shared by the 2D map and the 3D view: one state per street view, run on real
// time (paused when the tempo is 0). Both draw loops call liveTraffic() every frame; it only moves time on once.
// Road traffic runs over the street and its 8 neighbours (game/traffic.js regionOf), so cars drive on into the
// streets round it; walking into a neighbour carries the cars both areas share over (carryOver).
import { W, H, SPAN } from '../game/world.js';
import { originOf } from '../game/ground.js';
import { state, characters, gaze, isUp } from '../game/state.js';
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
import { joinCrowds, makeCrowd, stepCrowd, spotOf, crowdSpots } from '../game/crowd.js';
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
import { runSteps } from '../game/steps.js';
import { tempo } from './controls.js';
import { worldTime } from './clock.js';

const MAX_DT = 1; // seconds: after a hidden tab, traffic carries on instead of jumping (run in short steps)
const STEP_RATE = 9; // radians a second a passer-by turns: people turn on the spot, quicker than cars

let live = null;

// The frame's own time, the same whenever it is asked for in one frame. A dozen drawings ask for the traffic in each, and a busy
// street's step takes 5 ms, so one step serves them all.
const frameTime = () => document.timeline.currentTime ?? performance.now();

// The story characters round here, on their feet, in the tiles of `view` (tile centres, part-way along their steps).
function spotsOf(view, isCounted) {
  const [ox, oy] = originOf(view);
  return characters()
    .filter((c) => isCounted(c) && isUp(c))
    .map((c) => {
      const at = stepPosition(c, worldTime());
      return { x: at.x + 0.5 - ox, y: at.y + 0.5 - oy };
    });
}
// People as the drivers see them, passers-by too; flyers don't block roads.
const people = () =>
  spotsOf(live.view, (c) => c.act?.kind !== 'fly').concat(
    [...live.folk.values()].flatMap(({ view, crowd }) => {
      const [dx, dy] = shiftTo(view);
      return moved(crowdSpots(crowd), [-dx, -dy]);
    }),
  );
// …and as passers-by and animals see them: only those on their own cell, or a step from it.
const characterSpots = (view) =>
  spotsOf(view, (c) => !(c.act?.kind === 'fly' && c.act.phase === 'cruise')).filter(
    ({ x, y }) => x >= -1 && y >= -1 && x < W + 1 && y < H + 1,
  );

// Ease each drawn heading (`face`, a map angle) toward the way its owner moves, so turns swing round instead of
// snapping.
function easeHeadings(list, spot, rate, dt) {
  for (const o of list) {
    const { dir } = spot(o);
    const target = Math.atan2(dir[1], dir[0]);
    if (o.face === undefined) o.face = target;
    const diff = Math.atan2(Math.sin(target - o.face), Math.cos(target - o.face));
    o.face += Math.sign(diff) * Math.min(Math.abs(diff), rate * dt);
  }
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

// The highways of the street (with its ramps) and of every neighbour in the area (main lanes), as one network, so
// cars drive on from street to street. In steps (game/steps.js).
function* highwayNetwork(view, civ, near) {
  const sims = [{ dx: 0, dy: 0, tr: makeHighwayTraffic(streetHighways(view.g, view.seed, civ), view.seed) }];
  for (const [k, n] of near.entries()) {
    if (k % 6 === 5) yield;
    const hw = streetHighways(n.view.g, n.view.seed, civ);
    if (!hw.lanes.length) continue;
    // a copy of its lanes and ramps: the ramps' traffic runs over the whole area (linkHighways picks who runs each)
    sims.push({ dx: n.dx, dy: n.dy, tr: makeHighwayTraffic(mainLanesOf(hw), n.view.seed) });
  }
  yield;
  return linkHighways(sims);
}

// While the 3D view is still on its way to a street, that street's traffic waits: starting it makes all the streets
// round it at once, which the 3D view does bit by bit. `fn` says whether it is under way.
let waiting = () => false;
export const holdTraffic = (fn) => (waiting = fn);

// Who is out on one cell of the street besides its people: the passers-by, or on a natural planet its herds and birds, in
// the cell's own tiles.
function folkOf(view) {
  const folk = {
    view,
    crowd: makeCrowd(view.g, view.seed, view.civ, lowObstacles(view)),
    wildlife: null,
    birds: null,
  };
  if (view.civ !== null || !view.look) return folk;
  const solids = solidsOf(view);
  return Object.assign(folk, {
    wildlife: makeWildlife(view, solids, obstacles(view)),
    birds: makeBirds(view, solids),
  });
}
// They are out on the cell the player is on and those round it, until they are BEHIND tiles away: too small to see go. Those left behind stay
// as they were (`resting`), so whoever comes back finds the same people.
const BEHIND = 90;
// Those more than CLOSE tiles away move on every FAR_STEP seconds instead of every frame, not all in the same one.
const CLOSE = 14;
const FAR_STEP = 0.1;
const resting = new WeakMap(); // cell's view → its folk
// Tiles from the player to a cell, 0 on it.
function away([ox, oy]) {
  const c = gaze();
  return Math.max(ox - c.x, c.x - (ox + W - 1), oy - c.y, c.y - (oy + H - 1), 0);
}
function keepFolk() {
  const { street, origin } = state.view;
  for (const [id, folk] of live.folk)
    if (folk.view.street !== street || away(folk.view.origin ?? [0, 0]) > BEHIND) {
      resting.set(folk.view, folk);
      live.folk.delete(id);
      joinFolk();
    }
  if (!live.folk.has(keyOfCell(state.view))) return comeOut(state.view);
  if (!street) return;
  const [i, j] = [origin[0] / W, origin[1] / H];
  for (let dj = -1; dj <= 1; dj++)
    for (let di = -1; di <= 1; di++) {
      const [ox, oy] = [(i + di) * W, (j + dj) * H];
      if (!street.ground.isReady(ox, oy)) continue;
      const view = street.cellAt(i + di, j + dj);
      if (!live.folk.has(keyOfCell(view))) return comeOut(view); // one a frame: each takes some ms
    }
}
function comeOut(view) {
  const folk = resting.get(view) ?? folkOf(view);
  folk.owed = (FAR_STEP * (live.folk.size % 5)) / 5; // seconds they have not lived through yet
  live.folk.set(keyOfCell(view), folk);
  joinFolk();
}
// Passers-by walk on from cell to cell where both have people out.
const joinFolk = () =>
  joinCrowds([...live.folk.values()].map(({ view, crowd }) => ({ crowd, origin: originOf(view) })));
const keyOfCell = ({ seed }) => seed;

// From the tiles of the cell the traffic goes by to those of `view`.
const shiftTo = (view) => {
  const [a, b] = [originOf(live.view), originOf(view)];
  return [a[0] - b[0], a[1] - b[1]];
};
const moved = (list, [dx, dy]) => (dx || dy ? list.map((o) => ({ ...o, x: o.x + dx, y: o.y + dy })) : list);

function stepFolk({ view, crowd, wildlife, birds }, dt, boxes) {
  const people = characterSpots(view);
  stepCrowd(crowd, live.t, dt, people, moved(boxes, shiftTo(view))); // people keep apart, and off cars
  easeHeadings(crowd.people, (p) => spotOf(crowd, p), STEP_RATE, dt);
  if (!wildlife) return;
  stepWildlife(wildlife, dt, people);
  const tiles = new Set(animalTiles(wildlife));
  for (const p of people) tiles.add(Math.floor(p.y) * W + Math.floor(p.x));
  stepBirds(birds, dt, people, wildlife.animals.map(animalSpot), tiles);
}

// The live traffic of a cell and the two rings round it, a part at a time (game/steps.js), carrying on what `before` had.
function* areaSteps(view, path, before) {
  const civ = civLevel(state.root, path, state.realms);
  const near = [1, 2].flatMap((ring) => neighbourStreets(state, state.root, path, ring));
  yield;
  const area = regionOf(view, near, 2);
  yield;
  const fresh = makeTraffic(view.g, view.seed, civ, area);
  yield;
  const highways = yield* highwayNetwork(view, civ, near);
  yield;
  const sky = makeSkyTraffic(view.g, view.seed, civ, area);
  yield;
  // last, in one go: the cars of now go over into it
  const isNext = before && nextDoor(before.path, path);
  const net = isNext ? carryHighways(before.highways, highways, shiftOf(before.path, path)) : highways;
  const made = {
    view,
    path,
    origin: originOf(view), // where its tiles begin on the street
    traffic: isNext ? carryOver(before.traffic, fresh) : fresh,
    highways: net,
    highway: net.sims[0].tr, // the cell's own (with its ramps)
    sky,
    folk: isNext ? before.folk : new Map(),
    t: before?.t ?? 0, // the lights carry on too, so cars carried over meet the same signals
    last: before?.last ?? frameTime(),
  };
  easeDrawn(made.traffic, 0);
  return made;
}
let coming = null; // the traffic of the cell the player has just walked onto: { view, steps }

// { view, origin, traffic, highways, highway, sky, folk (Map of { view, crowd, wildlife, birds } by cell), t } for the street on
// screen (t = seconds of street time, for the lights), or null off the street and on the way to one. The traffic goes by the tiles of
// `view`, for a moment still the cell the player came from: the next one's is made meanwhile.
export function liveTraffic() {
  const { view } = state;
  if (view.L !== 0 || (live?.view !== view && waiting())) return null;
  if (live?.view !== view) {
    const path = () => state.path.map((step) => ({ ...step }));
    const isOnward =
      live && view.street && live.view.street === view.street && nextDoor(live.path, state.path);
    if (!isOnward) {
      coming = null;
      live = runSteps(areaSteps(view, path(), live)).value;
    } else if (coming?.view !== view) coming = { view, steps: areaSteps(view, path(), live) };
  } else coming = null;
  const now = frameTime();
  if (now <= live.last) return live;
  if (coming) {
    const { done, value } = runSteps(coming.steps, 0); // a part a frame
    if (done) [live, coming] = [value, null];
  }
  const dt = Math.min(MAX_DT, (now - live.last) / 1000);
  live.last = now;
  keepFolk();
  if (dt > 0 && tempo() > 0) {
    const boxes = vehicleBoxes(live.traffic);
    for (const folk of live.folk.values()) {
      folk.owed += dt;
      if (folk.owed < FAR_STEP && away(originOf(folk.view)) > CLOSE) continue;
      stepFolk(folk, folk.owed, boxes);
      folk.owed = 0;
    }
    stepTraffic(live.traffic, live.t, dt, people());
    stepHighways(live.highways, dt, live.traffic); // street to street; helix ramps hand vehicles to the roads below
    stepSky(live.sky, dt);
    live.t += dt;
    easeDrawn(live.traffic, dt);
    markBusy();
  }
  return live;
}

// The tiles of the cell in sight under a vehicle, a passer-by or an animal: characters keep off these.
function markBusy() {
  const own = live.folk.get(keyOfCell(state.view));
  if (!own) return;
  const spots = crowdSpots(own.crowd);
  state.busy =
    live.view === state.view
      ? busyTiles(live.traffic, spots, H)
      : new Set(spots.map(({ x, y }) => Math.floor(y) * W + Math.floor(x)));
  if (own.wildlife) for (const i of animalTiles(own.wildlife)) state.busy.add(i);
}
