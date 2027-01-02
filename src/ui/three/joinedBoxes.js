// What a street is built of besides its buildings (roads, kerbs, bridges, railways, ports, airports) in the smooth
// style: boxes in flat colours, joined end to end (game/mergeCubes.js joinBoxes). Can stand in for blocks.js blockSet.
import * as THREE from 'three';
import { NAMES, P, W, H } from '../../game/world.js';
import { joinBoxes } from '../../game/mergeCubes.js';
import { SOIL } from '../../game/pixelPatterns.js';
import { STREET_LINE } from './smoothNature.js';
import { toonBoxes } from './smoothBuilt.js';
import { streetSurface } from './detail.js';

const SOIL_BROWN = '#8a6a48';
const CLEAR = { glass: 0.35, noise: 0.55 }; // see-through panes of railways and highways: skylights, noise barriers
const GROUND_KINDS = new Set([NAMES.road, SOIL, 'plaza', 'asphalt', 'platform']); // a line round these would cross the street

// Which tile a click on something built means: the one just behind the face, like clicking a block there.
export const tileUnder = ({ point, face }) => {
  const x = point.x - face.normal.x * 0.01 + W / 2,
    y = point.z - face.normal.z * 0.01 + H / 2;
  const [dx, dy] = [Math.floor(x / W), Math.floor(y / H)];
  return {
    x: Math.floor(x) - dx * W,
    y: Math.floor(y) - dy * H,
    ...(dx || dy ? { street: { dx, dy } } : {}),
  };
};

const isTurned = ({ elements: e }) =>
  [e[1], e[2], e[4], e[6], e[8], e[9]].some((v) => Math.abs(v) > 1e-6) || e[0] < 0 || e[10] < 0;

// Only things with some body get a line: on paint, posts and rails it would be as thick as they are, and on the short
// pieces of a curve it would draw every joint.
const isLined = (name, matrix, size) => {
  const [thin, middle] = [size.x, size.y, size.z].sort((a, b) => a - b);
  return thin > 0.08 && middle > 0.2 && !GROUND_KINDS.has(name) && !isTurned(matrix);
};

// `windows`, as in toonBoxes. `clear`: glass is see-through (railways), not a lamp or a wall.
export function joinedBoxes({ outlines = true, clear = false, windows = () => null } = {}) {
  const straight = [];
  const drawn = toonBoxes({
    windows,
    outlines: outlines && isLined,
    line: STREET_LINE / 2,
    lit: true,
    clear: clear ? CLEAR : {},
    surface: streetSurface,
  });
  return {
    add(name, colour, _variant, matrix, tile) {
      // blocks vary their road greys tile by tile; one grey makes one clean road
      const c = name === SOIL ? SOIL_BROWN : P.road.includes(colour) ? P.road[0] : colour;
      if (isTurned(matrix)) {
        drawn.add(name, c, 0, matrix, tile && tileUnder);
        return;
      }
      const e = matrix.elements;
      const [w, h, d] = [e[0], e[5], e[10]];
      const look = `${name}|${c}|${tile ? 1 : ''}`;
      straight.push({ x: e[12] - w / 2, y: e[13] - h / 2, z: e[14] - d / 2, w, h, d, look });
    },
    build() {
      const m = new THREE.Matrix4();
      for (const { x, y, z, w, h, d, look } of joinBoxes(straight)) {
        const [name, colour, picks] = look.split('|');
        m.makeScale(w, h, d).setPosition(x + w / 2, y + h / 2, z + d / 2);
        drawn.add(name, colour, 0, m, picks ? tileUnder : null);
      }
      return drawn.build();
    },
  };
}
