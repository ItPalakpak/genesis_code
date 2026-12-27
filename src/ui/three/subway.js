// The subway in 3D: tunnels, stations, stairs and skylights (game/subway.js boxes) and the trains, moved each frame
// from the planet-wide timetable on the street's live clock (ui/traffic.js). Drawing is shared with the elevated
// railways (rails.js). The group is marked `keepSolid`, so it stays solid in the underground view while the street
// turns see-through.
import * as THREE from 'three';
import { subwayBoxes, TRAIN, TUNNEL } from '../../game/subway.js';
import { liveTraffic } from '../traffic.js';
import { boxMeshes, railTrains } from './rails.js';

// A car's parts: [up from the rails, height, length share, width share, look]; `stripe` takes the line's colour.
const CAR_PARTS = [
  [0.05, 0.85, 1, 1, '#e9e6df'],
  [0.3, 0.14, 1.005, 1.02, 'stripe'],
  [0.5, 0.24, 0.85, 1.03, '#2a3644'],
  [TRAIN.height - 0.08, 0.08, 0.95, 0.9, '#9a9ea6'],
];

// `style`: see rails.js boxMeshes.
export function subwayGroup(subway, rows, ground, style) {
  const group = new THREE.Group();
  group.userData.keepSolid = true;
  if (!subway.lines.length) return group;
  boxMeshes(group, subwayBoxes(subway, ground), rows, style);
  const place = railTrains(
    group,
    subway.lines,
    { spec: TRAIN, parts: CAR_PARTS, base: (line) => line.floor + TUNNEL.slab },
    rows,
    style,
  );
  const update = () => place(liveTraffic()?.t ?? 0);
  update();
  group.userData.tick = update;
  // the underground view looks in from above: take the roofs off
  group.userData.underground = (on) => group.traverse((o) => o.userData.roof && (o.visible = !on));
  return group;
}
