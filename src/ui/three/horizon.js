// The fixed transport of some cells of a street: their elevated railways (with trains on the shared planet-wide timetable),
// cable cars, and highways with their interchanges, gathered into one set of meshes, each cell's pieces moved out by its
// offset. An interchange spans several cells: the one its middle is on draws it. The vehicles: traffic.js; the cabins: cableCar.js.
import * as THREE from 'three';
import { W, H } from '../../game/world.js';
import {
  elevatedLines,
  elevatedBoxes,
  stationBuildingBoxes,
  ELEVATED_TRAIN,
  LEVELS,
} from '../../game/elevated.js';
import { cableCarBoxes } from '../../game/cableCar.js';
import { streetHighways, highwayBoxes, crossingKey } from '../../game/highways.js';
import { drawsCrossing } from '../../game/viewRange.js';
import { liveTraffic } from '../traffic.js';
import { boxMeshes, railTrains } from './rails.js';
import { MONORAIL, HANGING } from './elevated.js';
import { signMesh } from './highway.js';

const moved = (boxes, ox, oz) => boxes.map((b) => ({ ...b, x: b.x + ox, z: b.z + oz }));

// `cells`: [{ dx, dy, view, at }], `at` = the cell's offset from the middle of the street when that is not dx, dy;
// `detail`: with markings, noise barriers and signs, and stations that take clicks (off for cells far away). `style`: see rails.js boxMeshes.
// In steps (game/steps.js).
export function* transportGroup(cells, civ, ground, rows, { style, detail }) {
  const group = new THREE.Group();
  const boxes = [];
  const lines = [];
  for (const cell of cells) {
    const [ox, oz] = [cell.dx * W, cell.dy * H];
    const { g, seed } = cell.view;
    const rail = elevatedLines(g, seed, civ);
    const stations = stationBuildingBoxes(rail, ground);
    boxes.push(...moved(elevatedBoxes(rail, ground), ox, oz));
    boxes.push(...moved(detail ? stations : stations.map((b) => ({ ...b, tile: undefined })), ox, oz));
    boxes.push(...moved(cableCarBoxes(seed, civ, ground, rows), ox, oz));
    lines.push(...rail.map((l) => ({ ...l, offset: [ox, oz] })));

    const hw = streetHighways(g, seed, civ);
    const others = [...hw.crossings, ...(hw.coastalNodes ?? [])].filter(
      (c) => !drawsCrossing(cell.at ?? cell, c),
    );
    const skip = new Set(others.map((c) => crossingKey(seed, c)));
    const { boxes: decks, signs } = highwayBoxes(hw, g, seed, ground, { past: 0, detail, skip });
    boxes.push(...moved(decks, ox, oz));
    for (const sign of signs) group.add(signMesh({ ...sign, x: sign.x + ox, z: sign.z + oz }, rows));
    yield;
  }
  if (boxes.length) boxMeshes(group, boxes, rows, style);
  if (!lines.length) return group;
  yield;

  const base = (line) => ground + LEVELS[line.kind].floor;
  const trainsOn = (kind, parts) =>
    railTrains(group, lines.filter((l) => l.kind === kind), { spec: ELEVATED_TRAIN, parts, base }, rows, style); // prettier-ignore
  const trains = [trainsOn('monorail', MONORAIL), trainsOn('hanging', HANGING)];
  group.userData.tick = () => {
    const t = liveTraffic()?.t ?? 0; // street time: stops when the tempo is 0
    for (const placeTrains of trains) placeTrains(t);
  };
  group.userData.tick();
  return group;
}
