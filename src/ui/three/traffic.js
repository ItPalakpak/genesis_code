// Everything that drives in 3D, from the live traffic (ui/traffic.js): the cars on the roads and
// on the highways, one fleet (fleet.js) per model for all of them; and the bulbs of the traffic lights.
// Nothing here can be clicked: no userData.pick, so clicks pass through to the road below.
import * as THREE from 'three';
import { W, H } from '../../game/world.js';
import { GROUND } from '../../game/space.js';
import { VEHICLE_PARTS, PART_COLOURS, signalAt, drawnSpot } from '../../game/traffic.js';
import { SIGNALS } from '../../game/roads.js';
import { highwaySpot } from '../../game/highwayTraffic.js';
import { roadHeightAt } from '../../game/mountainRoutes.js';
import { liveTraffic } from '../traffic.js';
import { boxesOf, fleet } from './fleet.js';

const UNLIT = new THREE.Color('#2a2a2e');
const LIT = SIGNALS.map((c) => new THREE.Color(c));
const SHOWN = { red: 0, amber: 1, green: 2 }; // which bulb (top to bottom) each signal lights

// The bulbs of `lights` (game/roads.js with { live: true }): the one a signal shows glows, the others are dark glass.
export function signalGroup(lights, rows) {
  const group = new THREE.Group();
  if (!lights.length) return group;
  group.userData.keepSolid = true; // stays solid in the underground view
  const count = lights.length * 3;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), count);
  const m = new THREE.Matrix4();
  lights.forEach((light, i) =>
    light.bulbs.forEach((b, k) => {
      m.makeScale(light.s, light.s, light.s).setPosition(b.x - W / 2, GROUND + b.y, b.z - rows / 2);
      mesh.setMatrixAt(i * 3 + k, m);
    }),
  );
  group.add(mesh);
  const shown = []; // per light: the bulb that is lit
  group.userData.tick = () => {
    const t = liveTraffic()?.t ?? 0;
    lights.forEach((light, i) => {
      const on = SHOWN[signalAt(light.offset, t)[light.axis]];
      if (shown[i] === on) return;
      shown[i] = on;
      for (let k = 0; k < 3; k++) mesh.setColorAt(i * 3 + k, k === on ? LIT[k] : UNLIT);
      mesh.instanceColor.needsUpdate = true;
    });
  };
  group.userData.tick();
  return group;
}

// One fleet per model. Who is about changes all the time, so each frame draw(list, placeOf) fills them from the list as
// it is then, colours included; a model's meshes are made the first time it turns up.
const ROOM = 512; // vehicles of one model drawn at once
export function fleets(group, boxesFor, style, glow) {
  const byType = new Map();
  const fleetOf = (type) => {
    if (!byType.has(type)) byType.set(type, fleet(group, boxesFor(type), ROOM, { own: 'body', glow, style }));
    return byType.get(type);
  };
  const counts = new Map();
  return {
    add(v, matrix) {
      const i = counts.get(v.type) ?? 0;
      if (i >= ROOM) return;
      counts.set(v.type, i + 1);
      const drawn = fleetOf(v.type);
      drawn.place(i, matrix);
      drawn.paint(i, v.colour);
    },
    done() {
      for (const [type, drawn] of byType) {
        drawn.show(counts.get(type) ?? 0);
        drawn.moved();
      }
      counts.clear();
    },
  };
}

// Returns put(live, x, up, y, yaw, pitch): the matrix of a vehicle at a spot of the live traffic's tiles, in a scene centred on
// the street's middle cell, whose corner is at `origin` on the street.
export function placer(origin) {
  const place = new THREE.Matrix4(),
    turn = new THREE.Matrix4(),
    tilt = new THREE.Matrix4(),
    at = new THREE.Matrix4();
  return (live, x, up, y, yaw, pitch = 0) => {
    place.makeTranslation(x + live.origin[0] - origin[0] - W / 2, GROUND + up, y + live.origin[1] - origin[1] - H / 2); // prettier-ignore
    at.multiplyMatrices(place, turn.makeRotationY(-yaw)); // map heading (x east, y south) → turn about the up axis
    return pitch ? at.multiply(tilt.makeRotationZ(pitch)) : at;
  };
}

// The cars on the roads (which stay solid in the underground view) and on the highways. `style`: see fleet.js.
export function vehicleGroup(origin, style) {
  const group = new THREE.Group();
  const onRoads = new THREE.Group();
  onRoads.userData.keepSolid = true;
  group.add(onRoads);
  const boxesFor = (type) => boxesOf(VEHICLE_PARTS[type] ?? [], PART_COLOURS);
  const below = fleets(onRoads, boxesFor, style);
  const above = fleets(group, boxesFor, style);
  const put = placer(origin);
  let seed = null,
    liftOf = null; // how high the road rides at a spot
  group.userData.tick = () => {
    const live = liveTraffic();
    if (!live) return;
    if (seed !== live.view.seed) [seed, liftOf] = [live.view.seed, roadHeightAt(live.view.seed)];
    for (const v of live.traffic.vehicles) {
      if (v.off) continue; // driven off the map for now
      const { x, y, yaw } = drawnSpot(live.traffic, v);
      below.add(v, put(live, x, liftOf?.(x, y) ?? 0, y, yaw));
    }
    below.done();
    for (const { tr } of live.highways.sims)
      for (const v of tr.vehicles) {
        if (v.off) continue;
        const p = highwaySpot(v);
        const [ox, oz] = v.offset ?? [0, 0]; // the cell it is on
        above.add(v, put(live, p.x + ox, p.h, p.y + oz, p.yaw, p.pitch));
      }
    above.done();
  };
  return group;
}
