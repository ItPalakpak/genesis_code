// Civilization on the Kardashev scale, for the realms that have one. Many have none: wild planets, quiet systems,
// empty galaxies are simply natural and get no rating at all. Types 0–III are Kardashev's (with 0 for "not yet
// planetary", as we are); IV (universal) and V (multiversal) are the usual extensions. A realm can be the home of
// the level it is big enough for (a planet Type 0 or I, a galaxy Type III…), and everything inside a civilized realm
// is civilized at least that far: a galactic civilization fills its galaxy, down to the streets.
// Rolled from realm keys, so the same world always has the same civilizations and nothing is saved, unless the
// player set a realm's civilization (its record's `civ`: a level 0–5 or 'natural'): that realm is then exactly that,
// whatever surrounds it, and the realms inside it build on it as usual.
import { hs } from './world.js';
import { realmKey } from './realms.js';

export const KARDASHEV = [
  {
    type: 'Type 0',
    reach: 'pre-planetary',
    about:
      'Still powered by what it can dig up and burn. Towns and roads, but no control of its planet yet; it has not left its world.',
  },
  {
    type: 'Type I',
    reach: 'planetary',
    about:
      'Uses all the energy reaching its planet. Megacities, military bases and spaceports cover the land, satellites ring the sky.',
  },
  {
    type: 'Type II',
    reach: 'stellar',
    about:
      'Harvests its whole star. A Dyson swarm circles the sun, an orbital ring and space elevators girdle its worlds, cities hover above the clouds.',
  },
  {
    type: 'Type III',
    reach: 'galactic',
    about:
      'Commands the power of a galaxy. Stars are caged in Dyson spheres, a ringworld turns round one, warships as long as planets keep watch.',
  },
  {
    type: 'Type IV',
    reach: 'universal',
    about: 'Reaches across a whole universe. Star-gates on the cosmic web carry its fleets between galaxies.',
  },
  {
    type: 'Type V',
    reach: 'multiversal',
    about: 'Spans many universes. A lattice of links joins the bubble universes of its multiverse.',
  },
];
export const NATURAL = {
  label: 'No civilization · natural',
  about: 'Untouched by any civilization: whatever lives here has built nothing that reaches beyond itself.',
};

// By layer (5 Multiverse … 1 Planet): which levels a realm of that layer can be home to, and how often.
// A planet is often wild, sometimes a young Type 0 world, sometimes Type I. The Street layer (0) has no roll of its
// own: a street belongs to its planet's civilization.
const OWN = {
  5: [{ level: 5, chance: 0.03 }],
  4: [{ level: 4, chance: 0.06 }],
  3: [{ level: 3, chance: 0.1 }],
  2: [{ level: 2, chance: 0.15 }],
  1: [
    { level: 1, chance: 0.3 },
    { level: 0, chance: 0.3 },
  ],
};
const TOP = 5;

// The civilization this realm is home to itself, or null.
function ownLevel(root, path) {
  const options = OWN[TOP - path.length];
  if (!options) return null;
  let roll = (hs(realmKey(root, path) + ':civ') % 10000) / 10000;
  for (const { level, chance } of options) {
    if (roll < chance) return level;
    roll -= chance;
  }
  return null;
}

// What the player may set a realm's civilization to: a level, or none at all. Without a setting it is rolled.
export const CIV_NATURAL = 'natural';
export const isCivSetting = (civ) => civ === CIV_NATURAL || (Number.isInteger(civ) && civ >= 0 && civ <= TOP);

// The civilization level at `path` in multiverse `root`: 0 (Type 0) to 5 (Type V), or null for a natural realm
// (no civilization in it or round it). `realms` holds the player's realm records (state.realms): a realm with a
// `civ` set replaces whatever comes from above it ('natural' clears it), then rolls below it add on as usual.
export function civLevel(root, path, realms = {}) {
  let level = null;
  for (let depth = 0; depth <= path.length; depth++) {
    const at = path.slice(0, depth);
    const set = realms[realmKey(root, at)]?.civ;
    if (set !== undefined) {
      level = set === CIV_NATURAL ? null : set;
      continue;
    }
    const own = ownLevel(root, at);
    if (own !== null) level = Math.max(level ?? own, own);
  }
  return level;
}

export const civLabel = (level) =>
  level === null ? NATURAL.label : `${KARDASHEV[level].type} · ${KARDASHEV[level].reach} civilization`;
export const civAbout = (level) => (level === null ? NATURAL.about : KARDASHEV[level].about);
