// The transport of the streets round the current one, out to the horizon: their elevated railways (with trains on
// the shared planet-wide timetable) and their highways and interchanges (with cars on the main lanes). Everything is
// gathered into one set of instanced meshes, each street's pieces moved out by its offset. Each interchange is drawn
// once, even when its land spans several streets; the near ring gets markings, noise barriers and signs, the far
// ring only the structure. Neighbouring cars drive straight through: ramp traffic runs on the current street only.
import * as THREE from 'three';
import { W, H } from '../../game/world.js';
import {
  elevatedLines,
  elevatedBoxes,
  stationBuildingBoxes,
  ELEVATED_TRAIN,
  LEVELS,
} from '../../game/elevated.js';
import { streetHighways, highwayBoxes, crossingKey } from '../../game/highways.js';
import { makeHighwayTraffic, stepHighway, highwaySpot } from '../../game/highwayTraffic.js';
import { liveTraffic } from '../traffic.js';
import { boxMeshes, railTrains } from './rails.js';
import { MONORAIL, HANGING } from './elevated.js';
import { signMesh, vehicleMeshes } from './highway.js';

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const moved = (boxes, ox, oz) => boxes.map((b) => ({ ...b, x: b.x + ox, z: b.z + oz }));

// neighbours: [{ dx, dy, view, ring }]; drawn: crossing keys the current street already drew.
export function horizonGroup(neighbours, civ, ground, rows, drawn = new Set()) {
  const group = new THREE.Group();
  const boxes = [];
  const lines = [];
  const sims = [];
  const done = new Set(drawn);
  for (const n of [...neighbours].sort((a, b) => a.ring - b.ring)) {
    const ox = n.dx * W,
      oz = n.dy * H;
    const { g, seed } = n.view;
    const rail = elevatedLines(g, seed, civ);
    const movedWithoutTile = (list) => list.map((b) => ({ ...b, tile: undefined, x: b.x + ox, z: b.z + oz }));
    boxes.push(...moved(elevatedBoxes(rail, ground), ox, oz));
    boxes.push(...movedWithoutTile(stationBuildingBoxes(rail, ground)));
    lines.push(...rail.map((l) => ({ ...l, offset: [ox, oz] })));

    const hw = streetHighways(g, seed, civ);
    const near = n.ring === 1;
    const { boxes: hwBoxes, signs } = highwayBoxes(hw, g, seed, ground, {
      past: 0,
      detail: near,
      skip: done,
    });
    boxes.push(...moved(hwBoxes, ox, oz));
    for (const sign of signs) group.add(signMesh({ ...sign, x: sign.x + ox, z: sign.z + oz }, rows));
    for (const c of [...hw.crossings, ...(hw.coastalNodes ?? [])]) done.add(crossingKey(seed, c));
    if (near && hw.lanes.length) {
      // straight through on the main lanes: no ramps, so no vehicle leaves this street's own simulation
      const lanes = hw.lanes.map((l) => ({ ...l, diverges: [] }));
      const sim = makeHighwayTraffic({ ...hw, lanes, ramps: [] }, seed);
      for (const v of sim.vehicles) v.offset = [ox, oz];
      sims.push(sim);
    }
  }
  if (boxes.length) boxMeshes(group, boxes, rows);

  const base = (line) => ground + LEVELS[line.kind].floor;
  const trains = [
    railTrains(
      group,
      lines.filter((l) => l.kind === 'monorail'),
      { spec: ELEVATED_TRAIN, parts: MONORAIL, base },
      rows,
    ),
    railTrains(
      group,
      lines.filter((l) => l.kind === 'hanging'),
      { spec: ELEVATED_TRAIN, parts: HANGING, base },
      rows,
    ),
  ];
  const vehicles = sims.flatMap((sim) => sim.vehicles);
  const meshes = vehicleMeshes(group, vehicles);
  const place = new THREE.Matrix4(),
    turn = new THREE.Matrix4(),
    tilt = new THREE.Matrix4(),
    m = new THREE.Matrix4();
  let last = liveTraffic()?.t ?? 0;
  const update = () => {
    const t = liveTraffic()?.t ?? last; // street time: stops when the tempo is 0
    const dt = Math.max(0, Math.min(1, t - last));
    last = t;
    for (const sim of sims) stepHighway(sim, dt);
    for (const placeTrains of trains) placeTrains(t);
    for (const { mesh, vehicles: mine, part } of meshes) {
      mine.forEach((v, i) => {
        if (v.off) return mesh.setMatrixAt(i, HIDDEN);
        const p = highwaySpot(v);
        place.makeTranslation(p.x + v.offset[0] - W / 2, ground + p.h, p.y + v.offset[1] - rows / 2);
        turn.makeRotationY(-p.yaw);
        tilt.makeRotationZ(p.pitch);
        mesh.setMatrixAt(i, m.multiplyMatrices(place, turn).multiply(tilt).multiply(part));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  update();
  group.userData.tick = update;
  return group;
}
