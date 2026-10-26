// A street's look comes from where it is: the planet's type (game/planetTypes.js) and the planet tile it sits on.
// An ocean tile gives a sea street (open water, a few islets, piers), a coast tile a shore town with the sea on one
// side, ice a snowy street, mountains an alpine one; a typed planet (desert, volcanic, crystal…) sets the biome and
// lends its colours: lava canals on a volcanic world, a yellow sky on a toxic one.
import { hs, noise, NAMES, W } from './world.js';
import { biomeLook, plainLook, tintParks } from './space.js';
import { PLANET_TYPES } from './planetTypes.js';

// Planet types whose streets all share one biome; earthlike and ocean worlds follow the tile instead.
const TYPE_BIOME = {
  desert: 'desert',
  ice: 'snowy',
  jungle: 'tropical',
  volcanic: 'volcanic',
  toxic: 'toxic',
  crystal: 'crystal',
};
const SHORE_SIDES = ['w', 'e', 'n', 's'];

function tileBiome(key, tileN) {
  if (tileN === NAMES.ocean || tileN === NAMES.sand) return 'beach';
  if (tileN === NAMES.ice) return 'snowy';
  if (tileN === NAMES.mtn) return 'alpine';
  if (tileN === NAMES.forest) return hs(key + ':wood') % 2 ? 'tropical' : 'temperate';
  if (tileN === NAMES.hills) return 'temperate';
  return null;
}

// The look of the street with realm key `key` on a planet of type `typeName`, entered from a tile of kind `tileN`.
export function streetLook(key, typeName = 'earthlike', tileN = null) {
  const biome = TYPE_BIOME[typeName] || tileBiome(key, tileN);
  const look = biome ? biomeLook(biome) : plainLook(key);
  look.typeName = typeName;
  look.sea = tileN === NAMES.ocean;
  look.shore = tileN === NAMES.sand ? SHORE_SIDES[hs(key + ':shore') % SHORE_SIDES.length] : null;
  look.seaLabel = 'open sea';
  const type = PLANET_TYPES[typeName];
  if (type && typeName !== 'earthlike') {
    look.sky = parseInt(type.sky.slice(1), 16);
    look.water = look.canals = type.colours[NAMES.ocean][0];
    look.sand = type.colours[NAMES.sand][0];
    look.rock = type.colours[NAMES.mtn][0];
    look.peakColour = type.colours[NAMES.ice][0];
    look.groundColour = type.colours[look.ground]?.[0] ?? look.groundColour;
    look.seaLabel = type.labels[NAMES.ocean] || look.seaLabel;
  }
  return look;
}

// How far (0 at the sea's edge of the map, 1 at the far side) a tile is from a shore street's sea.
const FROM_SEA = {
  w: (x) => x / W,
  e: (x) => 1 - (x + 1) / W,
  n: (x, y, h) => y / h,
  s: (x, y, h) => 1 - (y + 1) / h,
};
const ISLET = 0.66; // sea streets: noise above this stays land
const BEACH = 0.6;
const PIER = 0.45; // roads above this run out over the water as piers
const SHORE_SEA = 0.22;
const SHORE_SAND = 0.3;

// The tile kind at (x, y) once the sea (if any) has come in.
function seaKind(cell, x, y, key, look, h) {
  if (!look.sea && !look.shore) return cell.n;
  const v = noise(key + ':sea', x, y, 6);
  if (look.sea) {
    if (v > ISLET) return cell.n;
    if (v > BEACH) return NAMES.sand;
    return cell.n === NAMES.road && v > PIER ? cell.n : NAMES.water;
  }
  const d = FROM_SEA[look.shore](x, y, h) + (v - 0.5) * 0.25;
  if (d < SHORE_SEA) return cell.n === NAMES.road && v > PIER ? cell.n : NAMES.water;
  if (d < SHORE_SAND && cell.n !== NAMES.road) return NAMES.sand;
  return cell.n;
}

// A generated street map dressed for its look: the sea brought in, parks tinted, canals and beaches recoloured.
// Water that was sea is labelled ('open sea', 'lava sea'…); canals stay canals, in the planet's liquid if it has one.
export function dressStreet(g, key, look) {
  const h = g.length / W;
  const parked = tintParks(g, look.park);
  return parked.map((cell, i) => {
    const x = i % W,
      y = (i - x) / W;
    const n = seaKind(cell, x, y, key, look, h);
    if (n === NAMES.water && cell.n !== NAMES.water) return { n, c: look.water, label: look.seaLabel };
    if (n === NAMES.water) return look.canals ? { ...cell, c: look.canals } : cell;
    if (n === NAMES.sand) return { n, c: look.sand, label: 'beach' };
    return cell;
  });
}

// Boats out on a sea or shore street's water: scenery, a few per street.
export function streetBoats(g, key, look) {
  if (!look.sea && !look.shore) return [];
  const boats = [];
  g.forEach((cell, i) => {
    if (cell.label === look.seaLabel && hs(key + ':boat:' + i) % 45 === 0)
      boats.push({ x: i % W, y: Math.floor(i / W), turn: (hs(key + ':heading:' + i) % 4) * (Math.PI / 2) });
  });
  return boats;
}
