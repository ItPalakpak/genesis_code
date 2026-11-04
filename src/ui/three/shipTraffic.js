// Ships and tugs at the ports round a street (game/shipTraffic.js), drawn from the shared timetable on the
// street's live clock (ui/traffic.js), so every street shows the same ship in the same place. One InstancedMesh per
// model part; each vessel's parts follow its heading. Hulls sit in the water, keel below its surface.
import * as THREE from 'three';
import { W, streetFrame } from '../../game/world.js';
import { PLANET_W } from '../../game/airports.js';
import { planetPorts, hasPorts, portWaters, fromPort } from '../../game/ports.js';
import { planetShips, shipParts, SHIP_KINDS } from '../../game/shipTraffic.js';
import { liveTraffic } from '../traffic.js';

const MAX = 6; // of each kind at once (three berths, two tugs each)
const WATER = 1; // the water's surface, in blocks from the bottom of the ground (space.js CANAL)
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const REACH = 500; // tiles from the street: ports further off are not drawn
const mod = (v, n) => ((v % n) + n) % n;

export function shipTrafficGroup(seed, civ, rows) {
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
  const box = new THREE.BoxGeometry(1, 1, 1);
  const meshes = Object.fromEntries(
    SHIP_KINDS.map((kind) => [
      kind,
      shipParts(kind).map((part) => {
        const mesh = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), MAX);
        mesh.frustumCulled = false; // the instances move; the mesh's first bounds would soon be wrong
        const colour = new THREE.Color(part.c === 'hull' ? '#1a2a4a' : part.c);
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
    piece = new THREE.Matrix4(),
    size = new THREE.Vector3(),
    tint = new THREE.Color();
  const update = (t) => {
    const used = Object.fromEntries(SHIP_KINDS.map((k) => [k, 0]));
    for (const v of planetShips(frame.base, t, ports)) {
      const i = used[v.kind]++;
      if (i >= MAX) continue;
      at.makeTranslation(offsetX(v.gx) - W / 2, WATER, v.gy - frame.gy0 - rows / 2).multiply(
        turn.makeRotationY(-v.mapHeading),
      );
      for (const { mesh, part } of meshes[v.kind]) {
        piece.makeTranslation(part.x, part.y, part.z).scale(size.set(part.l, part.h, part.w));
        mesh.setMatrixAt(i, piece.premultiply(at));
        if (part.c === 'hull') mesh.setColorAt(i, tint.set(v.hull));
      }
    }
    for (const kind of SHIP_KINDS)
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
