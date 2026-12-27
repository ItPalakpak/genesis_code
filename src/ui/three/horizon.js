// The transport of the streets round the current one, out to the horizon: their elevated railways (with trains on
// the shared planet-wide timetable) and their highways and interchanges (with cars on the main lanes). Everything is
// gathered into one set of instanced meshes, each street's pieces moved out by its offset. Each interchange is drawn
// once, even when its land spans several streets; the near ring gets markings, noise barriers and signs, the far
// ring and the streets past it only the structure. The neighbours' cars, on lanes and ramps alike, come from the live traffic's network.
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
import { highwaySpot } from '../../game/highwayTraffic.js';
import { liveTraffic } from '../traffic.js';
import { boxMeshes, railTrains } from './rails.js';
import { MONORAIL, HANGING } from './elevated.js';
import { signMesh, vehicleFleets } from './highway.js';

const moved = (boxes, ox, oz) => boxes.map((b) => ({ ...b, x: b.x + ox, z: b.z + oz }));

// neighbours: [{ dx, dy, view, ring }]; drawn: crossing keys the current street already drew. Highway cars come from
// the live traffic's network (ui/traffic.js), where they drive on from street to street; `cars` false leaves them out. `style`: see
// rails.js boxMeshes. `userData.crossings`: every crossing drawn so far.
export function horizonGroup(neighbours, civ, ground, rows, drawn = new Set(), style, cars = true) {
  const group = new THREE.Group();
  const boxes = [];
  const lines = [];
  const done = new Set(drawn);
  for (const n of [...neighbours].sort((a, b) => a.ring - b.ring)) {
    const ox = n.dx * W,
      oz = n.dy * H;
    const { g, seed } = n.view;
    const rail = elevatedLines(g, seed, civ);
    const movedWithoutTile = (list) => list.map((b) => ({ ...b, tile: undefined, x: b.x + ox, z: b.z + oz }));
    boxes.push(...moved(elevatedBoxes(rail, ground), ox, oz));
    boxes.push(...movedWithoutTile(stationBuildingBoxes(rail, ground)));
    boxes.push(...moved(cableCarBoxes(seed, civ, ground, rows), ox, oz)); // its cabins: ./cableCar.js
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
  }
  if (boxes.length) boxMeshes(group, boxes, rows, style);

  const base = (line) => ground + LEVELS[line.kind].floor;
  const trains = [
    railTrains(
      group,
      lines.filter((l) => l.kind === 'monorail'),
      { spec: ELEVATED_TRAIN, parts: MONORAIL, base },
      rows,
      style,
    ),
    railTrains(
      group,
      lines.filter((l) => l.kind === 'hanging'),
      { spec: ELEVATED_TRAIN, parts: HANGING, base },
      rows,
      style,
    ),
  ];
  // the neighbours' highway cars (the current street's own are drawn by ./highway.js); each keeps its offset up to date
  const draw = cars ? vehicleFleets(group, style) : null;
  const place = new THREE.Matrix4(),
    turn = new THREE.Matrix4(),
    tilt = new THREE.Matrix4(),
    at = new THREE.Matrix4();
  const update = () => {
    const live = liveTraffic(); // street time (moves the shared traffic on): stops when the tempo is 0
    for (const placeTrains of trains) placeTrains(live?.t ?? 0);
    if (!draw) return;
    const vehicles = (live?.highways.sims ?? []).filter((s) => s.dx || s.dy).flatMap((s) => s.tr.vehicles);
    draw(vehicles, (v) => {
      const p = highwaySpot(v);
      place.makeTranslation(p.x + v.offset[0] - W / 2, ground + p.h, p.y + v.offset[1] - rows / 2);
      turn.makeRotationY(-p.yaw);
      tilt.makeRotationZ(p.pitch);
      return at.multiplyMatrices(place, turn).multiply(tilt);
    });
  };
  update();
  if (cars || lines.length) group.userData.tick = update;
  group.userData.crossings = done;
  return group;
}
