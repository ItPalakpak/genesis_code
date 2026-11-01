// The street's live traffic (roads, highways and sky lanes) and crowd, shared by the 2D map and the 3D view: one state per street view, run on real
// time (paused when the tempo is 0). Both draw loops call liveTraffic() every frame; it only moves time on once.
// Road traffic runs over the street and its 8 neighbours (game/traffic.js regionOf), so cars drive on into the
// streets round it; walking into a neighbour carries the cars both areas share over (carryOver).
import { W } from '../game/world.js';
import { state, characters } from '../game/state.js';
import { neighbourStreets } from '../game/realms.js';
import { civLevel } from '../game/civilization.js';
import {
  makeTraffic,
  stepTraffic,
  vehicleSpot,
  regionOf,
  carryOver,
  busyTiles,
  vehicleBoxes,
} from '../game/traffic.js';
import { makeCrowd, stepCrowd, spotOf, crowdSpots } from '../game/crowd.js';
import { lowObstacles } from '../game/obstacles.js';
import { streetHighways } from '../game/highways.js';
import { makeHighwayTraffic, stepHighway } from '../game/highwayTraffic.js';
import { makeSkyTraffic, stepSky } from '../game/skyTraffic.js';
import { stepPosition } from '../game/motion.js';
import { tempo } from './controls.js';
import { worldTime } from './clock.js';

const MAX_DT = 1; // seconds: after a hidden tab, traffic carries on instead of jumping (run in short steps)
const TURN_RATE = 5; // radians a second a vehicle's drawn heading swings round to its new direction
const STEP_RATE = 9; // radians a second a passer-by turns: people turn on the spot, quicker than cars

let live = null;

// People on the map as the drivers see them: tile centres, part-way along their steps; flyers don't block roads.
// Passers-by count too.
const people = (crowd) =>
  characters()
    .filter((c) => c.act?.kind !== 'fly')
    .map((c) => {
      const at = stepPosition(c, worldTime());
      return { x: at.x + 0.5, y: at.y + 0.5 };
    })
    .concat(crowdSpots(crowd));

// Where the story characters are now, as passers-by see them (tile centres, part-way along their steps).
const characterSpots = () =>
  characters()
    .filter((c) => !(c.act?.kind === 'fly' && c.act.phase === 'cruise'))
    .map((c) => {
      const at = stepPosition(c, worldTime());
      return { x: at.x + 0.5, y: at.y + 0.5 };
    });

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
  easeHeadings(traffic.vehicles, (v) => vehicleSpot(traffic, v), TURN_RATE, dt);
  easeHeadings(crowd.people, (p) => spotOf(crowd, p), STEP_RATE, dt);
}

// Whether `path` is a street next to (or the same as) `before`'s, on the same planet: the globe wraps east-west.
function nextDoor(before, path) {
  if (!before || before.length !== path.length) return false;
  if (path.slice(0, -1).some((s, i) => s.x !== before[i].x || s.y !== before[i].y)) return false;
  const [a, b] = [before.at(-1), path.at(-1)];
  const dx = Math.abs(a.x - b.x);
  return Math.min(dx, W - dx) <= 1 && Math.abs(a.y - b.y) <= 1;
}

// The road traffic over the street and its neighbours; the cars of the area just left carry on where they are.
// The street and two rings of neighbours: road and flying traffic both come and go only at its edge, in the haze.
function areaOf(view) {
  const near = [1, 2].flatMap((ring) => neighbourStreets(state, state.root, state.path, ring));
  return regionOf(view, near, 2);
}

function areaTraffic(view, civ, area, before) {
  const traffic = makeTraffic(view.g, view.seed, civ, area);
  return before && nextDoor(before.path, state.path) ? carryOver(before.traffic, traffic) : traffic;
}

// { traffic, crowd, highway, sky, t } for the current street (t = seconds of street time, for the lights), or null off the street.
export function liveTraffic() {
  const view = state.view;
  if (view.L !== 0) return null;
  const now = performance.now();
  if (live?.view !== view) {
    const civ = civLevel(state.root, state.path);
    let area;
    live = {
      view,
      path: state.path.map(({ x, y }) => ({ x, y })),
      traffic: areaTraffic(view, civ, (area = areaOf(view)), live),
      crowd: makeCrowd(view.g, view.seed, civ, lowObstacles(view)),
      highway: makeHighwayTraffic(streetHighways(view.g, view.seed, civ), view.seed),
      sky: makeSkyTraffic(view.g, view.seed, civ, area),
      t: live?.t ?? 0, // the lights carry on too, so cars carried over meet the same signals
      last: now,
    };
    ease(0);
  }
  const dt = Math.min(MAX_DT, (now - live.last) / 1000);
  live.last = now;
  if (dt > 0 && tempo() > 0) {
    stepCrowd(live.crowd, live.t, dt, characterSpots(), vehicleBoxes(live.traffic)); // people keep apart, and off cars
    stepTraffic(live.traffic, live.t, dt, people(live.crowd));
    stepHighway(live.highway, dt, live.traffic); // helix ramps hand vehicles to the roads below
    stepSky(live.sky, dt);
    live.t += dt;
    ease(dt);
    state.busy = busyTiles(live.traffic, crowdSpots(live.crowd), view.g.length / W); // characters keep off these
  }
  return live;
}
