// Planes and their service vehicles at the airports round a street (game/airTraffic.js), drawn from the shared
// timetable on the street's live clock (ui/traffic.js), so every street shows the same plane in the same place.
// Each model is one fleet (fleet.js); a plane follows its heading and pitch. Planes far out on the
// approach or climb-out are drawn too: they are what you see coming in over the city.
import * as THREE from 'three';
import { W, streetFrame } from '../../game/world.js';
import { GROUND } from '../../game/space.js';
import { planetAirports, hasAirports, PLANET_W, FLIGHT } from '../../game/airports.js';
import { airportTraffic, vehicleParts, VEHICLE_KINDS, LIVERIES } from '../../game/airTraffic.js';
import { liveTraffic } from '../traffic.js';
import { fleet } from './fleet.js';

const MAX = 16; // of each kind at once
const REACH = 600; // tiles from the street: airports further off are not drawn
const mod = (v, n) => ((v % n) + n) % n;

// `style`: see fleet.js.
export function airTrafficGroup(seed, civ, rows, style) {
  const group = new THREE.Group();
  const frame = streetFrame(seed);
  if (!hasAirports(civ) || !frame.wrap) return group;
  const offsetX = (gx) => mod(gx - frame.gx0 + PLANET_W / 2, PLANET_W) - PLANET_W / 2; // street tiles east
  const airports = planetAirports(frame.base).filter((a) => {
    const x0 = offsetX(a.gx) - FLIGHT.visible,
      x1 = offsetX(a.gx) + a.w + FLIGHT.visible;
    const z0 = a.gy - frame.gy0;
    return x1 > -REACH && x0 < W + REACH && z0 + a.h > -REACH && z0 < rows + REACH;
  });
  if (!airports.length) return group;
  const fleets = Object.fromEntries(
    VEHICLE_KINDS.map((kind) => [kind, fleet(group, vehicleParts(kind), MAX, { own: 'livery', style })]),
  );
  const at = new THREE.Matrix4(),
    turn = new THREE.Matrix4(),
    tilt = new THREE.Matrix4();
  const update = (t) => {
    const used = Object.fromEntries(VEHICLE_KINDS.map((k) => [k, 0]));
    for (const a of airports)
      for (const p of airportTraffic(a, frame.base, t)) {
        const i = used[p.kind]++;
        if (i >= MAX) continue;
        const x = offsetX(a.gx + p.u) - W / 2,
          z = a.gy + p.v - frame.gy0 - rows / 2;
        at.makeTranslation(x, GROUND + p.y, z)
          .multiply(turn.makeRotationY(-p.heading))
          .multiply(tilt.makeRotationZ(p.pitch));
        fleets[p.kind].place(i, at);
        fleets[p.kind].paint(i, LIVERIES[p.livery ?? 0]);
      }
    for (const kind of VEHICLE_KINDS) {
      for (let i = used[kind]; i < MAX; i++) fleets[kind].place(i, null);
      fleets[kind].moved();
    }
  };
  update(liveTraffic()?.t ?? 0);
  group.userData.tick = () => update(liveTraffic()?.t ?? 0);
  return group;
}
