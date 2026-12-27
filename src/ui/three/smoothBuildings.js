// A street's buildings in the smooth style: their cubes merged into big straight-edged boxes (game/mergeCubes.js) with
// clean strips of windows, one row per storey, that light up one by one after dark.
import * as THREE from 'three';
import { NAMES } from '../../game/world.js';
import { mergeCubes } from '../../game/mergeCubes.js';
import { STREET_LINE } from './smoothNature.js';
import { toonBoxes } from './smoothBuilt.js';
import { joinedBoxes, tileUnder } from './joinedBoxes.js';

// Walls have a strip of windows on each storey (a block is one); glass towers are nearly all window.
const WINDOWS = {
  [NAMES.bld]: { storey: 1, lit: true, pane: 0.5, tall: 0.46 },
  glass: { storey: 1, lit: true, pane: 1, tall: 0.86 },
};
// Parts made of small cubes stand a little proud of the walls they run round, or both would be drawn in one place.
const PROUD = { 0.5: 0.008, 0.25: 0.016 }; // by cube size, blocks
export const proudBy = (size) => 2 * (PROUD[size] ?? 0); // what it adds to a part's width

export const windowsOf = (name) => WINDOWS[name] ?? null;
const streetBoxes = (outlines) =>
  toonBoxes({ windows: windowsOf, outlines, line: STREET_LINE / 2, lit: true });

// The buildings of streets further off, a plain tower on each tile: takes boxes like blocks.js blockSet.
export const farTowers = () => joinedBoxes({ outlines: false, windows: windowsOf });

// `buildings`: { cubes, x, y, z } each, x, y, z being where their street's corner and ground are.
export function buildingGroup(buildings, { outlines = true } = {}) {
  const boxes = streetBoxes(outlines);
  const m = new THREE.Matrix4();
  for (const { cubes, x, y, z } of buildings)
    for (const b of mergeCubes(cubes)) {
      const out = proudBy(b.s);
      m.makeScale(b.w + out, b.h, b.d + out).setPosition(x + b.x, y + b.y + b.h / 2, z + b.z);
      boxes.add(b.mat, b.c, 0, m, tileUnder);
    }
  return boxes.build();
}
