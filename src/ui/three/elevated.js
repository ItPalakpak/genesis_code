// Elevated railways in 3D: pylons, beams and covered stations (game/elevated.js boxes), with monorail cars riding on
// the beams and suspended cars hanging under theirs, both on the street's live clock (ui/traffic.js).
// Above the street, so the underground view turns them see-through like the buildings.
import * as THREE from 'three';
import { elevatedBoxes, stationBuildingBoxes, ELEVATED_TRAIN, LEVELS } from '../../game/elevated.js';
import { liveTraffic } from '../traffic.js';
import { boxMeshes, railTrains } from './rails.js';

const BODY = '#e9e6df';
const GLASS = '#2a3644';
const DARK = '#3a3f48';
// [up from the car's floor, height, length share, width share, look]; `stripe` takes the line's colour.
export const MONORAIL = [
  [-0.3, 0.32, 0.92, 0.75, '#6b6f78'], // the skirt that wraps round the top of the beam
  [0.02, 0.8, 1, 1, BODY],
  [0.22, 0.12, 1.005, 1.02, 'stripe'],
  [0.42, 0.24, 0.86, 1.03, GLASS],
  [0.82, 0.1, 0.9, 0.85, '#c9c6be'],
];
const HANG = LEVELS.hanging.beam - LEVELS.hanging.floor - ELEVATED_TRAIN.height; // from roof to beam
export const HANGING = [
  [0, 0.82, 1, 1, BODY],
  [0.1, 0.12, 1.005, 1.02, 'stripe'],
  [0.4, 0.24, 0.86, 1.03, GLASS],
  [0.82, 0.08, 0.92, 0.85, DARK],
  [ELEVATED_TRAIN.height, HANG, 0.25, 0.18, DARK], // the hanger up to the bogie on the beam
];

// `style`: see rails.js boxMeshes.
export function elevatedGroup(lines, rows, ground, style) {
  const group = new THREE.Group();
  if (!lines.length) return group;
  boxMeshes(group, [...elevatedBoxes(lines, ground), ...stationBuildingBoxes(lines, ground)], rows, style);
  const base = (line) => ground + LEVELS[line.kind].floor;
  const runs = [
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
  const update = () => {
    const t = liveTraffic()?.t ?? 0;
    for (const place of runs) place(t);
  };
  update();
  group.userData.tick = update;
  return group;
}
