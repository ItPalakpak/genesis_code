// Planes and their service vehicles at the airports round a street (game/airTraffic.js), drawn from the shared
// timetable on the street's live clock (ui/traffic.js), so every street shows the same plane in the same place.
// Each model part is one InstancedMesh; a plane's parts follow its heading and pitch. Planes far out on the
// approach or climb-out are drawn too: they are what you see coming in over the city.
import * as THREE from 'three';
import { W, streetFrame } from '../../game/world.js';
import { GROUND } from '../../game/space.js';
import { planetAirports, hasAirports, PLANET_W, FLIGHT } from '../../game/airports.js';
import { airportTraffic, vehicleParts, VEHICLE_KINDS, LIVERIES } from '../../game/airTraffic.js';
import { liveTraffic } from '../traffic.js';

const MAX = 16; // of each kind at once
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const REACH = 600; // tiles from the street: airports further off are not drawn
const mod = (v, n) => ((v % n) + n) % n;

export function airTrafficGroup(seed, civ, rows) {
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
  const box = new THREE.BoxGeometry(1, 1, 1);
  const meshes = Object.fromEntries(
    VEHICLE_KINDS.map((kind) => [
      kind,
      vehicleParts(kind).map((part) => {
        const mesh = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), MAX);
        mesh.frustumCulled = false; // the instances move; the mesh's first bounds would soon be wrong
        const colour = new THREE.Color(part.c === 'livery' ? LIVERIES[0] : part.c);
        for (let i = 0; i < MAX; i++) {
          mesh.setColorAt(i, colour);
          mesh.setMatrixAt(i, HIDDEN);
        }
        group.add(mesh);
        return { mesh, part };
      }),
    ]),
  );
  const at = new THREE.Matrix4(),
    turn = new THREE.Matrix4(),
    tilt = new THREE.Matrix4(),
    piece = new THREE.Matrix4(),
    size = new THREE.Vector3(),
    tint = new THREE.Color();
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
        for (const { mesh, part } of meshes[p.kind]) {
          piece.makeTranslation(part.x, part.y, part.z).scale(size.set(part.l, part.h, part.w));
          mesh.setMatrixAt(i, piece.premultiply(at));
          if (part.c === 'livery') mesh.setColorAt(i, tint.set(LIVERIES[p.livery ?? 0]));
        }
      }
    for (const kind of VEHICLE_KINDS)
      for (const { mesh } of meshes[kind]) {
        for (let i = used[kind]; i < MAX; i++) mesh.setMatrixAt(i, HIDDEN);
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
  };
  update(liveTraffic()?.t ?? 0);
  group.userData.tick = () => update(liveTraffic()?.t ?? 0);
  return group;
}
