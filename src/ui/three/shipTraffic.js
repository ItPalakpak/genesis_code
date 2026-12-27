// Ships and tugs at the ports round a street (game/shipTraffic.js), drawn from the shared timetable on the
// street's live clock (ui/traffic.js), so every street shows the same ship in the same place. One fleet
// (fleet.js) per model; each vessel follows its heading. Hulls sit in the water, keel below its surface.
import * as THREE from 'three';
import { W, streetFrame } from '../../game/world.js';
import { PLANET_W } from '../../game/airports.js';
import { planetPorts, hasPorts, portWaters, fromPort } from '../../game/ports.js';
import { planetShips, shipParts, SHIP_KINDS } from '../../game/shipTraffic.js';
import { liveTraffic } from '../traffic.js';
import { fleet } from './fleet.js';

const MAX = 6; // of each kind at once (three berths, two tugs each)
const WATER = 1; // the water's surface, in blocks from the bottom of the ground (space.js CANAL)
const REACH = 500; // tiles from the street: ports further off are not drawn
const mod = (v, n) => ((v % n) + n) % n;

// `style`: see fleet.js.
export function shipTrafficGroup(seed, civ, rows, style) {
  const group = new THREE.Group();
  const frame = streetFrame(seed);
  if (!hasPorts(civ) || !frame.wrap) return group;
  const offsetX = (gx) => mod(gx - frame.gx0 + PLANET_W / 2, PLANET_W) - PLANET_W / 2; // street tiles east
  const ports = planetPorts(frame.base).filter((p) => {
    const w = portWaters(p);
    const corners = [fromPort(p, w.a0, -30), fromPort(p, w.a1, w.d1)];
    const xs = corners.map((c) => offsetX(c.gx)),
      zs = corners.map((c) => c.gy - frame.gy0);
    return (
      Math.max(...xs) > -REACH &&
      Math.min(...xs) < W + REACH &&
      Math.max(...zs) > -REACH &&
      Math.min(...zs) < rows + REACH
    );
  });
  if (!ports.length) return group;
  const fleets = Object.fromEntries(
    SHIP_KINDS.map((kind) => [kind, fleet(group, shipParts(kind), MAX, { own: 'hull', style })]),
  );
  const at = new THREE.Matrix4(),
    turn = new THREE.Matrix4();
  const update = (t) => {
    const used = Object.fromEntries(SHIP_KINDS.map((k) => [k, 0]));
    for (const v of planetShips(frame.base, t, ports)) {
      const i = used[v.kind]++;
      if (i >= MAX) continue;
      at.makeTranslation(offsetX(v.gx) - W / 2, WATER, v.gy - frame.gy0 - rows / 2).multiply(
        turn.makeRotationY(-v.mapHeading),
      );
      fleets[v.kind].place(i, at);
      fleets[v.kind].paint(i, v.hull);
    }
    for (const kind of SHIP_KINDS) {
      for (let i = used[kind]; i < MAX; i++) fleets[kind].place(i, null);
      fleets[kind].moved();
    }
  };
  update(liveTraffic()?.t ?? 0);
  group.userData.tick = () => update(liveTraffic()?.t ?? 0);
  return group;
}
