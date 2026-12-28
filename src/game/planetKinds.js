// Which type each planet is, and which of its tiles the type drowns. Kept apart from planetTypes.js (colours, air,
// labels) because the road layout in world.js needs the flooded map too: cities are built on dry land only.
import { hs, NAMES, plainBase } from './world.js';

// How common each type is; earthlike planets are the most common.
const WEIGHTS = {
  earthlike: 3,
  desert: 1,
  ice: 1,
  jungle: 1,
  volcanic: 1,
  toxic: 1,
  ocean: 1,
  crystal: 1,
};
const BAG = Object.entries(WEIGHTS).flatMap(([name, weight]) => Array(weight).fill(name));

export const planetType = (key) => BAG[hs(plainBase(key) + ':atmosphere') % BAG.length];
// The type of the planet with seed key `base`: its realm key is the seed key without the '@gen' marks.
export const planetTypeOfSeed = (base) => planetType(base.replace(/@[^/:]+/g, ''));

// The tile kind left once the type's seas have risen. An ocean world keeps its mountains and hills as islands;
// coasts and forests go under the sea.
export function floodedKind(typeName, n) {
  if (typeName !== 'ocean') return n;
  if (n === NAMES.sand || n === NAMES.forest) return NAMES.ocean;
  return n === NAMES.hills ? NAMES.sand : n;
}
