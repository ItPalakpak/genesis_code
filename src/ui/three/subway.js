// The subway in 3D: tunnels, stations, stairs and skylights (game/subway.js boxes, one InstancedMesh per look) and
// the trains, moved each frame from the planet-wide timetable on the street's live clock (ui/traffic.js).
// The group is marked `keepSolid`, so it stays solid in the underground view while the street turns see-through.
import * as THREE from 'three';
import { W } from '../../game/world.js';
import { subwayBoxes, trainsAt, trackAt, TRAIN, TUNNEL } from '../../game/subway.js';
import { liveTraffic } from '../traffic.js';

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const MAX_TRAINS = 3; // per track: a track holds one train every two stations, so at most three reach into a street
// A car's parts: [up from the rails, height, length share, width share, look]; `stripe` takes the line's colour.
const CAR_PARTS = [
  [0.05, 0.85, 1, 1, '#e9e6df'],
  [0.3, 0.14, 1.005, 1.02, 'stripe'],
  [0.5, 0.24, 0.85, 1.03, '#2a3644'],
  [TRAIN.height - 0.08, 0.08, 0.95, 0.9, '#9a9ea6'],
];

// Static pieces: one InstancedMesh per kind and colour. Skylight glass is see-through and picks its tile.
function staticMeshes(group, boxes, rows) {
  const byLook = new Map();
  for (const b of boxes) {
    const key = `${b.kind}|${b.c}`;
    if (!byLook.has(key)) byLook.set(key, []);
    byLook.get(key).push(b);
  }
  const m = new THREE.Matrix4();
  for (const list of byLook.values()) {
    const { kind, c } = list[0];
    const material =
      kind === 'light'
        ? new THREE.MeshBasicMaterial({ color: c })
        : new THREE.MeshLambertMaterial({
            color: c,
            transparent: kind === 'glass',
            opacity: kind === 'glass' ? 0.35 : 1,
          });
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, list.length);
    list.forEach((b, i) => {
      m.makeScale(b.w, b.h, b.d).setPosition(b.x - W / 2, b.y + b.h / 2, b.z - rows / 2);
      mesh.setMatrixAt(i, m);
    });
    if (kind === 'roof') mesh.userData.roof = true;
    if (list.some((b) => b.tile)) mesh.userData.pick = (hit) => list[hit.instanceId].tile ?? null; // see tileAt()
    group.add(mesh);
  }
}

// One InstancedMesh per car part for every train slot of every track; unused slots are hidden.
function trainMeshes(group, lines) {
  const slots = lines.flatMap((line) =>
    [1, -1].flatMap((dir) => Array.from({ length: MAX_TRAINS }, () => ({ line, dir }))),
  );
  const count = slots.length * TRAIN.cars;
  if (!count) return null;
  const parts = CAR_PARTS.map(([up, h, len, width, look]) => {
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshLambertMaterial(),
      count,
    );
    mesh.frustumCulled = false; // the instances move; the mesh's first bounds would soon be wrong
    slots.forEach(({ line }, s) => {
      for (let car = 0; car < TRAIN.cars; car++)
        mesh.setColorAt(s * TRAIN.cars + car, new THREE.Color(look === 'stripe' ? line.colour : look));
    });
    group.add(mesh);
    return { mesh, up, h, len: len * TRAIN.carLen, width: width * TRAIN.width };
  });
  return { slots, parts };
}

export function subwayGroup(subway, rows, ground) {
  const group = new THREE.Group();
  group.userData.keepSolid = true;
  if (!subway.lines.length) return group;
  staticMeshes(group, subwayBoxes(subway, ground), rows);
  const trains = trainMeshes(group, subway.lines);
  const m = new THREE.Matrix4();

  const update = () => {
    const t = liveTraffic()?.t ?? 0;
    let slot = 0;
    for (const line of subway.lines) {
      const ns = line.axis === 'ns';
      const rails = line.floor + TUNNEL.slab;
      for (const dir of [1, -1]) {
        const running = trainsAt(line, t).filter((tr) => tr.dir === dir);
        const across = trackAt(line, dir);
        for (let k = 0; k < MAX_TRAINS; k++, slot++)
          for (let car = 0; car < TRAIN.cars; car++) {
            const i = slot * TRAIN.cars + car;
            const train = running[k];
            for (const p of trains.parts) {
              if (!train) {
                p.mesh.setMatrixAt(i, HIDDEN);
                continue;
              }
              const along = train.centre + (car - (TRAIN.cars - 1) / 2) * (TRAIN.carLen + TRAIN.gap);
              const [x, z] = ns ? [across, along] : [along, across];
              const [w, d] = ns ? [p.width, p.len] : [p.len, p.width];
              m.makeScale(w, p.h, d).setPosition(x - W / 2, rails + p.up + p.h / 2, z - rows / 2);
              p.mesh.setMatrixAt(i, m);
            }
          }
      }
    }
    for (const p of trains.parts) p.mesh.instanceMatrix.needsUpdate = true;
  };
  update();
  group.userData.tick = update;
  // the underground view looks in from above: take the roofs off
  group.userData.underground = (on) => group.traverse((o) => o.userData.roof && (o.visible = !on));
  return group;
}
