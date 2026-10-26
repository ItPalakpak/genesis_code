// Civilization level on the Kardashev scale, for every realm. Types 0–III are Kardashev's (with 0 for "not yet
// planetary", as we are); IV (universal) and V (multiversal) are the usual extensions. Each realm rolls its own
// level, the level it is the natural home of (a planet can host a Type I civilization, a galaxy a Type III), and is
// at least as advanced as the realm around it: a galactic civilization fills its galaxy, down to the streets.
// Rolled from realm keys, so the same world always has the same civilizations and nothing is saved.
import { hs } from './world.js';
import { realmKey } from './realms.js';

export const KARDASHEV = [
  { type: 'Type 0', reach: 'pre-planetary' },
  { type: 'Type I', reach: 'planetary' },
  { type: 'Type II', reach: 'stellar' },
  { type: 'Type III', reach: 'galactic' },
  { type: 'Type IV', reach: 'universal' },
  { type: 'Type V', reach: 'multiversal' },
];

// By layer (5 Multiverse … 1 Planet): the level a realm of that layer can reach on its own, and how often it does.
// The Street layer (0) has no roll of its own: a street belongs to its planet's civilization.
const OWN = {
  5: { level: 5, chance: 0.03 },
  4: { level: 4, chance: 0.06 },
  3: { level: 3, chance: 0.1 },
  2: { level: 2, chance: 0.15 },
  1: { level: 1, chance: 0.4 },
};
const TOP = 5;

function ownLevel(root, path) {
  const own = OWN[TOP - path.length];
  if (!own) return 0;
  const roll = (hs(realmKey(root, path) + ':civ') % 10000) / 10000;
  return roll < own.chance ? own.level : 0;
}

// The civilization level of the realm at `path` in multiverse `root`: 0 (Type 0) to 5 (Type V).
export function civLevel(root, path) {
  let level = 0;
  for (let depth = 0; depth <= path.length; depth++)
    level = Math.max(level, ownLevel(root, path.slice(0, depth)));
  return level;
}

export const civLabel = (level) => `${KARDASHEV[level].type} · ${KARDASHEV[level].reach} civilization`;
