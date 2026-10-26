// The street's live traffic, shared by the 2D map and the 3D view: one traffic state per street view, run on real
// time (paused when the tempo is 0). Both draw loops call liveTraffic() every frame; it only moves time on once.
import { state, characters } from '../game/state.js';
import { civLevel } from '../game/civilization.js';
import { makeTraffic, stepTraffic, vehicleSpot } from '../game/traffic.js';
import { stepPosition } from '../game/motion.js';
import { tempo } from './controls.js';
import { worldTime } from './clock.js';

const MAX_DT = 1; // seconds: after a hidden tab, traffic carries on instead of jumping (run in short steps)
const TURN_RATE = 5; // radians a second a vehicle's drawn heading swings round to its new direction

let live = null;

// People on the map as the drivers see them: tile centres, part-way along their steps; flyers don't block roads.
const people = () =>
  characters()
    .filter((c) => c.act?.kind !== 'fly')
    .map((c) => {
      const at = stepPosition(c, worldTime());
      return { x: at.x + 0.5, y: at.y + 0.5 };
    });

// Ease each vehicle's drawn heading toward the way it drives, so turns swing round instead of snapping.
function easeHeadings(traffic, dt) {
  for (const v of traffic.vehicles) {
    if (v.off) {
      v.face = undefined; // it comes back facing its new lane, not swinging round from where it left
      continue;
    }
    const { dir } = vehicleSpot(traffic, v);
    const target = Math.atan2(dir[1], dir[0]);
    if (v.face === undefined) v.face = target;
    const diff = Math.atan2(Math.sin(target - v.face), Math.cos(target - v.face));
    v.face += Math.sign(diff) * Math.min(Math.abs(diff), TURN_RATE * dt);
  }
}

// { traffic, t } for the current street (t = seconds of traffic time, for the lights), or null off the street.
export function liveTraffic() {
  const view = state.view;
  if (view.L !== 0) return null;
  const now = performance.now();
  if (live?.view !== view) {
    const traffic = makeTraffic(view.g, view.seed, civLevel(state.root, state.path));
    live = { view, traffic, t: 0, last: now };
    easeHeadings(traffic, 0);
  }
  const dt = Math.min(MAX_DT, (now - live.last) / 1000);
  live.last = now;
  if (dt > 0 && tempo() > 0) {
    stepTraffic(live.traffic, live.t, dt, people());
    live.t += dt;
    easeHeadings(live.traffic, dt);
  }
  return live;
}
