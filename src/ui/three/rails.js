// Pieces shared by the subway and the elevated railways in 3D: their fixed boxes as one InstancedMesh per look, and
// their trains as one fleet (fleet.js), placed each frame from the timetable (game/subway.js trainsAt).
import * as THREE from 'three';
import { W } from '../../game/world.js';
import { trainsAt, trackAt } from '../../game/subway.js';
import { fleet } from './fleet.js';
import { joinedBoxes } from './joinedBoxes.js';
import { lampLight } from './windows.js';
import { elevatedTrackPose, STATION_HALF } from '../../game/elevated.js';

const SEE_THROUGH = { glass: 0.35, noise: 0.55 }; // skylights; highway noise barrier panels
const MAX_TRAINS = 3; // per track: a track holds one train every two stations, so at most three reach into a street

const turn = new THREE.Matrix4(),
  tilt = new THREE.Matrix4(),
  scale = new THREE.Vector3();
// A box with a yaw is turned to that map heading (its w along it) and tipped up by its pitch.
function placeBox(m, b, rows) {
  m.makeTranslation(b.x - W / 2, b.y + b.h / 2, b.z - rows / 2);
  if (b.yaw !== undefined) m.multiply(turn.makeRotationY(-b.yaw)).multiply(tilt.makeRotationZ(b.pitch ?? 0));
  return m.scale(scale.set(b.w, b.h, b.d));
}

function smoothBoxMeshes(group, boxes, rows, outlines) {
  const m = new THREE.Matrix4();
  for (const isRoof of [false, true]) {
    const set = joinedBoxes({ outlines, clear: true });
    for (const b of boxes)
      if ((b.kind === 'roof') === isRoof) set.add(b.kind, b.c, 0, placeBox(m, b, rows), b.tile);
    const drawn = set.build();
    if (isRoof) drawn.children.forEach((mesh) => (mesh.userData.roof = true));
    group.add(drawn);
  }
}

// Boxes { x, y, z, w, h, d, kind, c, tile?, yaw?, pitch? } (y = bottom, from the bottom of the ground). `light` glows, `lamp` after dark, `glass` is
// see-through, `roof` meshes are marked so the underground view can lift them, and boxes with a tile pick it.
// `style`: { smooth, outlines } for the smooth style, where they are joined and drawn by joinedBoxes.js.
export function boxMeshes(group, boxes, rows, { smooth = false, outlines = false } = {}) {
  if (smooth) return smoothBoxMeshes(group, boxes, rows, outlines);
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
            transparent: SEE_THROUGH[kind] !== undefined,
            opacity: SEE_THROUGH[kind] ?? 1,
          });
    if (kind === 'lamp') lampLight(material);
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, list.length);
    list.forEach((b, i) => {
      mesh.setMatrixAt(i, placeBox(m, b, rows));
    });
    if (kind === 'roof') mesh.userData.roof = true;
    if (list.some((b) => b.tile)) mesh.userData.pick = (hit) => list[hit.instanceId].tile ?? null; // see tileAt()
    group.add(mesh);
  }
}

// Trains for `lines` that share one car design: `spec` { cars, carLen, gap, width }, `parts` as
// [up from the car's bottom, height, length share, width share, look] (`stripe` = the line's colour) and
// `base(line)`, the height of a car's bottom. A line may carry `offset` [x, z] in tiles: it belongs to a neighbouring
// street drawn that far away. `style`: see fleet.js. Returns update(t), which places every train for street time t.
export function railTrains(group, lines, { spec, parts, base }, rows, style) {
  const slots = lines.flatMap((line) =>
    [1, -1].flatMap((dir) => Array.from({ length: MAX_TRAINS }, () => ({ line, dir }))),
  );
  const count = slots.length * spec.cars;
  if (!count) return () => {};
  // cars along x, as fleet.js boxes; `up`, height and shares of the car's size as in `parts`
  const boxes = parts.map(([up, h, len, width, look]) => ({
    x: 0,
    y: up + h / 2,
    z: 0,
    l: len * spec.carLen,
    h,
    w: width * spec.width,
    c: look,
    shape: 'coach',
  }));
  const cars = fleet(group, boxes, count, { own: 'stripe', style });
  slots.forEach(({ line }, s) => {
    for (let car = 0; car < spec.cars; car++) cars.paint(s * spec.cars + car, line.colour);
  });
  const m = new THREE.Matrix4();
  return (t) => {
    let slot = 0;
    for (const line of lines) {
      const ns = line.axis === 'ns';
      const bottom = base(line);
      const [ox, oz] = line.offset ?? [0, 0];
      const hasSwitch = Boolean(line.startCrossover || line.endCrossover);
      const minAlong = line.planetStations?.length
        ? line.planetStations[0] - (line.stationHalf ?? STATION_HALF) - 0.35 - line.first
        : line.startK !== undefined && line.terminatesStart
          ? line.startK + 0.4
          : -Infinity;
      const maxAlong = line.planetStations?.length
        ? line.planetStations.at(-1) + (line.stationHalf ?? STATION_HALF) + 0.35 - line.first
        : line.endK !== undefined && line.terminatesEnd
          ? line.endK - 0.4
          : Infinity;
      for (const dir of [1, -1]) {
        const running = trainsAt(line, t).filter((tr) => tr.dir === dir);
        const baseAcross = trackAt(line, dir);
        for (let k = 0; k < MAX_TRAINS; k++, slot++)
          for (let car = 0; car < spec.cars; car++) {
            const i = slot * spec.cars + car;
            const train = running[k];
            const along = train ? train.centre + (car - (spec.cars - 1) / 2) * (spec.carLen + spec.gap) : 0;
            const outOfBounds = !train || along < minAlong || along > maxAlong;
            const pose = !outOfBounds && hasSwitch ? elevatedTrackPose(line, dir, along) : null;
            const across = pose ? pose.across : baseAcross;
            const rotY = pose ? pose.rotY : 0;
            if (outOfBounds) {
              cars.place(i, null);
              continue;
            }
            const [x, z] = ns ? [across, along] : [along, across];
            m.makeRotationY(rotY + (ns ? Math.PI / 2 : 0)).setPosition(
              x + ox - W / 2,
              bottom,
              z + oz - rows / 2,
            );
            cars.place(i, m);
          }
      }
    }
    cars.moved();
  };
}
