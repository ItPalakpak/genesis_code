// A street's buildings in the smooth style: their cubes merged into big straight-edged boxes (game/mergeCubes.js) with
// clean strips of windows, one row per storey, that light up one by one after dark.
import * as THREE from 'three';
import { NAMES } from '../../game/world.js';
import { mergeCubes } from '../../game/mergeCubes.js';
import { STREET_LINE } from './smoothNature.js';
import { toonBoxes } from './smoothBuilt.js';
import { tileUnder } from './joinedBoxes.js';

// Walls have a strip of windows on each storey (a block is one); glass towers are nearly all window. Drawn with their
// detail (smoothBuilt.js): sills, glass with a streak, brick, a cornice; a box on the ground has shops in its ground floor.
const WINDOWS = {
  [NAMES.bld]: { storey: 1, lit: true, pane: 0.5, tall: 0.46, detail: true },
  glass: { storey: 1, lit: true, pane: 1, tall: 0.86, detail: true },
};
const SHOPS = Object.fromEntries(Object.entries(WINDOWS).map(([name, w]) => [name, { ...w, shops: true }]));
// Plain walls (detail.js wallMaterial): plaster and stone, and roof tiles in rows.
const WALLS = { plaster: { wall: true }, stone: { wall: true }, rooftile: { wall: true, tiles: true } };
const ON_GROUND = ' on the ground'; // added to a box's name: it stands on its lot
const lookOf = (name) =>
  name.endsWith(ON_GROUND)
    ? (SHOPS[name.slice(0, -ON_GROUND.length)] ?? null)
    : (WINDOWS[name] ?? WALLS[name] ?? null);
// Parts made of small cubes stand a little proud of the walls they run round, or both would be drawn in one place.
const PROUD = { 0.5: 0.008, 0.25: 0.016 }; // by cube size, blocks
export const proudBy = (size) => 2 * (PROUD[size] ?? 0); // what it adds to a part's width

export const windowsOf = (name) => WINDOWS[name] ?? null;
const streetBoxes = (outlines) => toonBoxes({ windows: lookOf, outlines, line: STREET_LINE / 2, lit: true });

// `buildings`: { cubes, x, y, z } each, x, y, z being where their street's corner and ground are.
export function buildingGroup(buildings, { outlines = true } = {}) {
  const boxes = streetBoxes(outlines);
  const m = new THREE.Matrix4();
  for (const { cubes, x, y, z } of buildings)
    for (const b of mergeCubes(cubes)) {
      const out = proudBy(b.s);
      m.makeScale(b.w + out, b.h, b.d + out).setPosition(x + b.x, y + b.y + b.h / 2, z + b.z);
      boxes.add(b.y < 0.01 && SHOPS[b.mat] ? b.mat + ON_GROUND : b.mat, b.c, 0, m, tileUnder);
    }
  return boxes.build();
}
