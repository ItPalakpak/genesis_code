// Ships and tugs at the ports round a street (game/shipTraffic.js) and the work on the quays (game/portWork.js), drawn from the shared timetable on the
// street's live clock (ui/traffic.js), so every street shows the same ship in the same place. One fleet
// (fleet.js) per model; each vessel follows its heading. Hulls sit in the water, keel below its surface, and rise and tilt with it.
import * as THREE from 'three';
import { W, streetFrame } from '../../game/world.js';
import { PLANET_W } from '../../game/airports.js';
import { planetPorts, hasPorts, portWaters, fromPort } from '../../game/ports.js';
import { GROUND } from '../../game/space.js';
import { SHIPS } from '../../game/berths.js';
import { rideOn } from '../../game/waves.js';
import { onPlanet, planetShips, shipParts, SHIP_KINDS } from '../../game/shipTraffic.js';
import { portWork, workParts, SEA, TRUCK_PAINT, WORK_KINDS } from '../../game/portWork.js';
import { liveTraffic } from '../traffic.js';
import { fleet } from './fleet.js';
import { deckUp } from './waves.js';

const SHIP_ROOM = 8; // of each kind at once: two full ports' tugs
const WORK_ROOM = 128; // … and of each thing at work, the boxes on two ships' decks and more
const REACH = 500; // tiles from the street: ports further off are not drawn
const SLACK = 3; // tiles off its berth from which a ship moves with the waves as it likes; its lines hold it at the quay
const UP = new THREE.Vector3(0, 1, 0);
const mod = (v, n) => ((v % n) + n) % n;

// `style`: see fleet.js; `sea`: { tide(): blocks over the middle level, waveAt(x, y) in the middle cell's tiles }, or null for a still one.
export function shipTrafficGroup(seed, civ, rows, style, sea) {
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
  const fleets = new Map([
    ...SHIP_KINDS.map((k) => [
      k,
      { drawn: fleet(group, shipParts(k), SHIP_ROOM, { own: 'hull', style }), room: SHIP_ROOM },
    ]),
    ...WORK_KINDS.map((k) => [
      k,
      { drawn: fleet(group, workParts(k), WORK_ROOM, { own: 'own', style }), room: WORK_ROOM },
    ]),
  ]);
  const at = new THREE.Matrix4(),
    turn = new THREE.Matrix4(),
    tilt = new THREE.Matrix4(),
    tall = new THREE.Vector3(1, 1, 1);
  // How the waves move a vessel: a turn about its middle at the waterline and a way up, for it and all it carries.
  const there = new THREE.Vector3(),
    lean = new THREE.Quaternion();
  function swayOf(v, tide) {
    if (!sea) return null;
    const free = v.visit ? Math.min(1, Math.abs(v.d - v.visit.moor) / SLACK) : 1; // tugs have no berth
    if (!free) return null;
    const { len, beam } = SHIPS[v.kind];
    const [x, y] = [offsetX(v.gx), v.gy - frame.gy0];
    const { rise, east, south } = rideOn(sea.waveAt, { x, y, heading: v.mapHeading, len, beam });
    if (!rise && !east && !south) return null;
    there.set(x - W / 2, GROUND + SEA + tide, y - rows / 2);
    lean.setFromUnitVectors(UP, deckUp({ east: east * free, south: south * free }));
    const sway = new THREE.Matrix4().makeTranslation(there.x, there.y + rise * free, there.z);
    return sway
      .multiply(turn.makeRotationFromQuaternion(lean))
      .multiply(tilt.makeTranslation(there.negate()));
  }
  // `y`: blocks up from the quay; `sway`: of the ship it is or is aboard.
  const put = (v, y, colour, sway) => {
    const f = fleets.get(v.kind);
    if (f.used >= f.room) return;
    at.makeTranslation(offsetX(v.gx) - W / 2, GROUND + y, v.gy - frame.gy0 - rows / 2);
    at.multiply(turn.makeRotationY(-v.mapHeading));
    if (v.pitch) at.multiply(tilt.makeRotationZ(v.pitch));
    if (v.stretch !== undefined) at.scale(tall.setY(v.stretch));
    if (sway) at.premultiply(sway);
    f.drawn.place(f.used, at);
    f.drawn.paint(f.used++, colour);
  };
  const update = (t) => {
    for (const f of fleets.values()) f.used = 0;
    const tide = sea?.tide() ?? 0;
    for (const p of ports) {
      const sways = new Map(); // berth → its ship's
      for (const v of planetShips(frame.base, t, [p])) {
        const sway = swayOf(v, tide);
        if (v.visit) sways.set(v.berth, sway);
        put(v, SEA + tide, v.hull, sway);
      }
      for (const g of portWork(p, frame.base, t, tide)) put(onPlanet(p, g), g.y, g.c ?? TRUCK_PAINT, sways.get(g.berth)); // prettier-ignore
    }
    for (const { drawn, used } of fleets.values()) {
      drawn.show(used);
      drawn.moved();
    }
  };
  update(liveTraffic()?.t ?? 0);
  group.userData.tick = () => update(liveTraffic()?.t ?? 0);
  return group;
}
