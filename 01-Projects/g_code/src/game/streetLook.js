// A street's look comes from where it is: the planet's type (game/planetTypes.js) and the planet tile it sits on.
// An ocean tile gives a sea street (open water, a few islets, piers), a coast tile a shore town with the sea on one
// side, ice a snowy street, mountains an alpine one; a typed planet (desert, volcanic, crystal…) sets the biome and
// lends its colours: lava canals on a volcanic world, a yellow sky on a toxic one.
import { hs, noise, streetFrame, NAMES, W, H } from './world.js';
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

// How much the sea reaches planet-wide street tile (gx, gy): 1 well inside ocean tiles, 0 far inland, blended
// between neighbouring planet tiles, so a coastline runs on unbroken from one street into the next.
export function seaField(planetG, wrap = W * W) {
  const h = planetG.length / W;
  const ocean = (px, py) =>
    py < 0 || py >= h ? 0 : planetG[py * W + (((px % W) + W) % W)].n === NAMES.ocean ? 1 : 0;
  const smooth = (t) => t * t * (3 - 2 * t);
  return (gx, gy) => {
    const u = ((((gx % wrap) + wrap) % wrap) + 0.5) / W - 0.5,
      v = (gy + 0.5) / H - 0.5;
    const i = Math.floor(u),
      j = Math.floor(v),
      a = smooth(u - i),
      b = smooth(v - j);
    const top = ocean(i, j) * (1 - a) + ocean(i + 1, j) * a;
    const bottom = ocean(i, j + 1) * (1 - a) + ocean(i + 1, j + 1) * a;
    return top * (1 - b) + bottom * b;
  };
}

const WATER_AT = 0.55; // sea reach plus wobble above this is water
const BEACH_AT = 0.45; // …and above this a beach
const PIERS_UNDER = 0.8; // roads in shallower water than this run on as piers
const WOBBLE = 0.7; // how far the coast noise moves the shoreline
const ISLET = 0.72; // islet noise above this keeps the land, even far out at sea

// The tile kind at planet-wide (gx, gy) once the sea has come in.
function seaKind(cell, reach, gx, gy, frame) {
  if (reach <= 0) return cell.n;
  const coast = noise(frame.base + ':coast', gx, gy, 5, frame.wrap);
  const w = reach + (coast - 0.5) * WOBBLE;
  if (noise(frame.base + ':islets', gx, gy, 5, frame.wrap) > ISLET) return cell.n;
  if (w > WATER_AT) return cell.n === NAMES.road && w < PIERS_UNDER ? cell.n : NAMES.water;
  if (w > BEACH_AT && cell.n !== NAMES.road) return NAMES.sand;
  return cell.n;
}

// A generated street map dressed for its look: the sea brought in, parks tinted, canals and beaches recoloured.
// `sea` is seaField() of the street's planet; without one (a street with a layout of its own) the street is all
// sea or all land by its tile. Sea water is labelled ('open sea', 'lava sea'…); canals stay canals, in the planet's
// liquid if it has one.
export function dressStreet(g, seed, look, sea = () => (look.sea ? 1 : 0)) {
  const frame = streetFrame(seed);
  const parked = tintParks(g, look.park);
  return parked.map((cell, i) => {
    const x = i % W,
      y = (i - x) / W;
    const gx = frame.gx0 + x,
      gy = frame.gy0 + y;
    const n = seaKind(cell, sea(gx, gy), gx, gy, frame);
    if (n === NAMES.water && cell.n !== NAMES.water) return { n, c: look.water, label: look.seaLabel };
    if (n === NAMES.water) return look.canals ? { ...cell, c: look.canals } : cell;
    if (n === NAMES.sand) return { n, c: look.sand, label: 'beach' };
    return cell;
  });
}

// A street on a planet with no civilization: no city. Building lots grow back to wild land in the street's own park
// colours, and roads are dirt trails (still on the same lines, so they meet the next street's trails).
export const TRAIL = { c: '#8a7350', label: 'trail' };
export function wildStreet(g, look) {
  return g.map((cell, i) => {
    if (cell.n === NAMES.bld) return { n: NAMES.grass, c: look.park[i % look.park.length], label: 'wilds' };
    if (cell.n === NAMES.road) return { n: NAMES.road, ...TRAIL };
    return cell;
  });
}

// Boats out on a street's open sea: scenery, a few per street.
export function streetBoats(g, key, look) {
  const boats = [];
  g.forEach((cell, i) => {
    if (cell.label === look.seaLabel && hs(key + ':boat:' + i) % 45 === 0)
      boats.push({ x: i % W, y: Math.floor(i / W), turn: (hs(key + ':heading:' + i) % 4) * (Math.PI / 2) });
  });
  return boats;
}
