// 3D layout of a view: where each grid tile sits in the 3D scene and how tall it stands. No DOM, no Three.js.
import { W, H, NAMES, hs } from './world.js';

// Street column heights in blocks. Ground is 2 high so canals (1) sit visibly lower.
const GROUND = 2;
const CANAL = 1;
const FLOORS_MIN = 3;
const FLOORS_RANGE = 6; // buildings get 3–8 floors on top of the ground

// Grid tile (x, y) → centre of that tile on the 3D floor. The map is centred on the origin, y on the grid is z in 3D.
export const tileToWorld = (x, y) => ({ x: x - W / 2 + 0.5, z: y - H / 2 + 0.5 });

// 3D floor point → grid tile, or null outside the map. Inverse of tileToWorld.
export function worldToTile(x, z) {
  const tx = Math.floor(x + W / 2);
  const ty = Math.floor(z + H / 2);
  return tx >= 0 && tx < W && ty >= 0 && ty < H ? { x: tx, y: ty } : null;
}

// Height in blocks of the Street tile `cell` at (x, y). The seed keeps a building's height the same on every visit.
export function streetHeight(cell, x, y, seed) {
  if (cell.n === NAMES.water) return CANAL;
  if (cell.n === NAMES.bld) return GROUND + FLOORS_MIN + (hs(seed + ':floors:' + x + ',' + y) % FLOORS_RANGE);
  return GROUND;
}

// One column per tile: grid position, block count and the tile's colour.
export function streetColumns(g, seed) {
  const cols = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const cell = g[y * W + x];
      cols.push({ x, y, h: streetHeight(cell, x, y, seed), c: cell.c, n: cell.n });
    }
  return cols;
}
