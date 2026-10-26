// The street's live traffic (roads, highways and sky lanes) and crowd, shared by the 2D map and the 3D view: one state per street view, run on real
// time (paused when the tempo is 0). Both draw loops call liveTraffic() every frame; it only moves time on once.
import { state, characters } from '../game/state.js';
import { civLevel } from '../game/civilization.js';
import { makeTraffic, stepTraffic, vehicleSpot } from '../game/traffic.js';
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

// { traffic, crowd, highway, sky, t } for the current street (t = seconds of street time, for the lights), or null off the street.
export function liveTraffic() {
  const view = state.view;
  if (view.L !== 0) return null;
  const now = performance.now();
  if (live?.view !== view) {
    const civ = civLevel(state.root, state.path);
    live = {
      view,
      traffic: makeTraffic(view.g, view.seed, civ),
      crowd: makeCrowd(view.g, view.seed, civ, lowObstacles(view)),
      highway: makeHighwayTraffic(streetHighways(view.g, view.seed, civ), view.seed),
      sky: makeSkyTraffic(view.g, view.seed, civ),
      t: 0,
      last: now,
    };
    ease(0);
  }
  const dt = Math.min(MAX_DT, (now - live.last) / 1000);
  live.last = now;
  if (dt > 0 && tempo() > 0) {
    stepCrowd(live.crowd, live.t, dt);
    stepTraffic(live.traffic, live.t, dt, people(live.crowd));
    stepHighway(live.highway, dt, live.traffic); // helix ramps hand vehicles to the roads below
    stepSky(live.sky, dt);
    live.t += dt;
    ease(dt);
  }
  return live;
}
