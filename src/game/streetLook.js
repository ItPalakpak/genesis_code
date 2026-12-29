// A street's look comes from where it is: the planet's type (game/planetTypes.js) and the planet tile it sits on.
// An ocean tile gives a sea street (open water, a few islets, piers), a coast tile a shore town with the sea on one
// side, ice a snowy street, mountains an alpine one; a typed planet (desert, volcanic, crystal…) sets the biome and
// lends its colours: lava canals on a volcanic world, a yellow sky on a toxic one.
import {
  hs,
  noise,
  streetFrame,
  NAMES,
  W,
  H,
  roadAt,
  roadPos,
  roadStartAt,
  hasArm,
  isRoadOpen,
  roadWidthAt,
  roadFloor,
  cityBase,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  UNSAFE_LIQUIDS,
  plainBase,
  landName,
} from './world.js';
import { STUB } from './countryRoads.js';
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
export function streetLook(key, typeName = 'earthlike', tileN = null, oceanMode = null) {
  const biome = TYPE_BIOME[typeName] || tileBiome(key, tileN);
  const look = biome ? biomeLook(biome) : plainLook(key);
  look.typeName = typeName;
  look.sea = tileN === NAMES.ocean;
  look.oceanMode = oceanMode;
  look.shore = tileN === NAMES.sand ? SHORE_SIDES[hs(key + ':shore') % SHORE_SIDES.length] : null;
  look.seaLabel = 'open sea';
  look.liquid = PLANET_TYPES[typeName]?.liquid ?? 'water';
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
// `firstRow`: the row of cells the map starts at (world.js topRow).
export function seaField(planetG, wrap = W * W, firstRow = 0) {
  const h = planetG.length / W;
  const ocean = (px, py) =>
    py < 0 || py >= h ? 0 : planetG[py * W + (((px % W) + W) % W)].n === NAMES.ocean ? 1 : 0;
  const smooth = (t) => t * t * (3 - 2 * t);
  return (gx, gy) => {
    const u = ((((gx % wrap) + wrap) % wrap) + 0.5) / W - 0.5,
      v = (gy + 0.5) / H - 0.5 - firstRow;
    const i = Math.floor(u),
      j = Math.floor(v),
      a = smooth(u - i),
      b = smooth(v - j);
    const top = ocean(i, j) * (1 - a) + ocean(i + 1, j) * a;
    const bottom = ocean(i, j + 1) * (1 - a) + ocean(i + 1, j + 1) * a;
    return top * (1 - b) + bottom * b;
  };
}

export const WATER_AT = 0.28; // sea reach plus fractal coastline shift above this is open water
export const BEACH_AT = 0.19; // …and above this a sandy beach
const ISLET = 0.72; // islet noise above this keeps the land, even far out at sea

// Domain-warped multi-octave coastline offset at planet-wide (gx, gy). Every scale divides W * W = 1600 so
// coastlines wrap seamlessly across the date line and match edge-to-edge between neighbouring streets.
function coastWave(gx, gy, frame) {
  const warpX = (noise(plainBase(frame.base) + ':warpX', gx, gy, 16, frame.wrap) - 0.5) * 9;
  const warpY = (noise(plainBase(frame.base) + ':warpY', gx, gy, 16, frame.wrap) - 0.5) * 9;
  const wx = gx + warpX,
    wy = gy + warpY;
  const macro = noise(plainBase(frame.base) + ':coast0', wx, wy, 20, frame.wrap) - 0.5;
  const med = noise(plainBase(frame.base) + ':coast1', wx, wy, 8, frame.wrap) - 0.5;
  const fine = noise(plainBase(frame.base) + ':coast2', gx, gy, 4, frame.wrap) - 0.5;
  const detail = noise(plainBase(frame.base) + ':coast3', gx, gy, 2, frame.wrap) - 0.5;
  return macro * 0.34 + med * 0.24 + fine * 0.14 + detail * 0.07;
}

export function seaLevel(reach, gx, gy, frame) {
  if (reach <= 0) return 0;
  const env = Math.min(1, reach * 4.5);
  const edgePull = Math.max(0, (reach - 0.38) * 1.9);
  return reach + coastWave(gx, gy, frame) * env + edgePull;
}

// Planet-wide test for whether street tile (gx, gy) is flooded by sea water (matches seaKind across all street seams).
export function isPlanetSeaWater(sea, gx, gy, frame) {
  const reach = sea(gx, gy);
  if (reach <= 0) return false;
  if (reach > 0.62 && noise(plainBase(frame.base) + ':islets', gx, gy, 5, frame.wrap) > ISLET) return false;
  return seaLevel(reach, gx, gy, frame) > WATER_AT;
}

// The tile kind at planet-wide (gx, gy) once the sea has come in.
function seaKind(cell, reach, gx, gy, frame) {
  if (reach <= 0) return cell.n;
  if (reach > 0.62 && noise(plainBase(frame.base) + ':islets', gx, gy, 5, frame.wrap) > ISLET) return cell.n;
  const w = seaLevel(reach, gx, gy, frame);
  if (w > WATER_AT) return NAMES.water;
  if (w > BEACH_AT) return NAMES.sand;
  return cell.n;
}

// An empty ocean street: tranquil, open sea with calm waters, peaceful boats, and no terrestrial infrastructure.
export function openSeaStreet(seed, look) {
  const water = look.water;
  const label = look.seaLabel || 'open sea';
  const g = Array.from({ length: W * H }, () => ({
    n: NAMES.water,
    c: water,
    label,
  }));
  // A rare solitary rocky reef/beacon islet far at sea
  if (hs(landName(seed) + ':reef') % 4 === 0) {
    const cx = 18,
      cy = 12;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (Math.abs(dx) + Math.abs(dy) <= 1) {
          g[(cy + dy) * W + (cx + dx)] = { n: NAMES.sand, c: look.sand, label: 'reef' };
        }
      }
    }
  }
  if (UNSAFE_LIQUIDS.has(look.liquid)) addRockIslets(g, seed, look);
  return g;
}

// Islets of cooled rock out on a lava or acid sea, where the people of an open-sea street stand (nobody can row or
// swim there). Each is a diamond 2–3 tiles across from its middle.
const ROCK_ISLETS = 6;
function addRockIslets(g, seed, look) {
  const rows = g.length / W;
  for (let k = 0; k < ROCK_ISLETS; k++) {
    const r = 2 + (hs(`${landName(seed)}:islet${k}`) % 2);
    const cx = r + (hs(`${landName(seed)}:isletX${k}`) % (W - 2 * r)),
      cy = r + (hs(`${landName(seed)}:isletY${k}`) % (rows - 2 * r));
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++)
        if (Math.abs(dx) + Math.abs(dy) <= r)
          g[(cy + dy) * W + cx + dx] = { n: NAMES.sand, c: look.sand, label: 'rock islet' };
  }
}

// A floating city street: marine city arcology on floating landmass platforms, connected via bridges across the sea.
export function floatingOceanStreet(seed, look) {
  const water = look.water;
  const label = look.seaLabel || 'open sea';
  const g = Array.from({ length: W * H }, () => ({
    n: NAMES.water,
    c: water,
    label,
  }));

  // Two floating modular landmass platforms: West (12, 12) and East (28, 12)
  const platforms = [
    { cx: 12, cy: 12, rx: 6, ry: 5 },
    { cx: 28, cy: 12, rx: 6, ry: 5 },
  ];

  platforms.forEach(({ cx, cy, rx, ry }) => {
    for (let y = cy - ry; y <= cy + ry; y++) {
      for (let x = cx - rx; x <= cx + rx; x++) {
        if (x < 1 || x >= W - 1 || y < 1 || y >= H - 1) continue;
        const norm = ((x - cx) * (x - cx)) / (rx * rx) + ((y - cy) * (y - cy)) / (ry * ry);
        if (norm > 1) continue;
        const idx = y * W + x;
        if (norm > 0.65) {
          // Perimeter promenade/dock
          g[idx] = { n: NAMES.sand, c: look.sand, label: 'promenade' };
        } else if (y === cy || y === cy - 1) {
          // Central platform spine walkway
          g[idx] = { n: NAMES.road, c: '#5a6270', label: 'walkway' };
        } else if (Math.abs(x - cx) >= 2 && Math.abs(y - cy) >= 2) {
          // Modular building lots on the floating platform
          g[idx] = { n: NAMES.bld, c: '#c8ccd2', label: 'floating arcology' };
        } else {
          // Floating green garden/park
          const parkC = look.park?.[idx % look.park.length] || '#4d8c58';
          g[idx] = { n: NAMES.grass, c: parkC, label: 'floating garden' };
        }
      }
    }
  });

  // Connecting bridge between the two floating platforms: spanning x: 18..22 at y: 11..12
  for (let x = 18; x <= 22; x++) {
    for (const y of [11, 12]) {
      g[y * W + x] = { n: NAMES.road, c: '#5a6270', label: 'bridge' };
    }
  }

  return g;
}

// An underwater city street: subaquatic biodomes on the seabed, connected via submerged conduits.
export function underwaterOceanStreet(seed, look) {
  const water = look.water;
  const g = Array.from({ length: W * H }, () => ({
    n: NAMES.water,
    c: water,
    label: 'seabed',
  }));

  // Two subaquatic biodome sites on the seabed
  const domes = [
    { cx: 12, cy: 12, r: 5.5 },
    { cx: 28, cy: 12, r: 5.5 },
  ];

  domes.forEach(({ cx, cy, r }) => {
    const ir = Math.ceil(r);
    for (let y = cy - ir; y <= cy + ir; y++) {
      for (let x = cx - ir; x <= cx + ir; x++) {
        if (x < 1 || x >= W - 1 || y < 1 || y >= H - 1) continue;
        const d = Math.hypot(x - cx, y - cy);
        if (d > r) continue;
        const idx = y * W + x;
        if (d > r - 1.2) {
          // Dome base airlock & perimeter ring
          g[idx] = { n: NAMES.sand, c: look.sand, label: 'airlock ring' };
        } else if (y === cy || y === cy - 1) {
          // Interior corridor
          g[idx] = { n: NAMES.road, c: '#485460', label: 'conduit' };
        } else if (Math.abs(x - cx) >= 2 && Math.abs(y - cy) >= 2) {
          // Subaquatic habitat & research quarters
          g[idx] = { n: NAMES.bld, c: '#b0bec5', label: 'subsea habitat' };
        } else {
          // Hydroponic bioluminescent garden
          const parkC = look.park?.[idx % look.park.length] || '#26a69a';
          g[idx] = { n: NAMES.grass, c: parkC, label: 'hydroponic dome' };
        }
      }
    }
  });

  // Subsea pressurized transit conduit connecting the two biodomes
  for (let x = 17; x <= 23; x++) {
    for (const y of [11, 12]) {
      g[y * W + x] = { n: NAMES.road, c: '#485460', label: 'subsea conduit' };
    }
  }

  return g;
}

const SEA_STREETS = {
  open: openSeaStreet,
  abyss: openSeaStreet,
  floating: floatingOceanStreet,
  underwater: underwaterOceanStreet,
};

// A sea street's own strip of coast: where the planet-wide coastline of the land next door reaches over the seam
// (seaKind, the rule the land streets follow), its water gives way to beach. Past COAST_REACH it is clear open sea.
const COAST_REACH = 0.8; // more sea than any point on a land tile has, so both sides of a seam agree
function addCoast(out, seed, look, sea) {
  if (!sea) return out;
  const frame = streetFrame(seed);
  return out.map((cell, i) => {
    if (cell.n !== NAMES.water) return cell;
    const x = i % W,
      gx = frame.gx0 + x,
      gy = frame.gy0 + (i - x) / W;
    const reach = sea(gx, gy);
    if (reach > COAST_REACH || seaKind({ n: NAMES.sand }, reach, gx, gy, frame) === NAMES.water) return cell;
    return { n: NAMES.sand, c: look.sand, label: 'beach' };
  });
}

// A generated street map dressed for its look: the sea brought in, parks tinted, canals and beaches recoloured.
// `sea` is seaField() of the street's planet; without one (a street with a layout of its own) the street is all
// sea or all land by its tile. Sea water is labelled ('open sea', 'lava sea'…); canals stay canals, in the planet's
// liquid if it has one.
export function dressStreet(g, seed, look, sea = null) {
  const seaStreet = SEA_STREETS[look.oceanMode];
  if (seaStreet) return addCoast(seaStreet(seed, look), seed, look, sea);
  const frame = streetFrame(seed);
  const rows = g.length / W;
  if (!sea) {
    if (look.sea) sea = () => 1;
    else if (look.shore) {
      sea = (gx, gy) => {
        const lx = gx - frame.gx0,
          ly = gy - frame.gy0;
        const t =
          look.shore === 'w'
            ? (14 - lx) / 28
            : look.shore === 'e'
              ? (lx - (W - 15)) / 28
              : look.shore === 'n'
                ? (10 - ly) / 20
                : (ly - (rows - 11)) / 20;
        return Math.max(0, Math.min(1, t));
      };
    } else sea = () => 0;
  }
  const parked = tintParks(g, look.park);
  const seaG = parked.map((cell, i) => {
    const x = i % W,
      y = (i - x) / W;
    const gx = frame.gx0 + x,
      gy = frame.gy0 + y;
    const n = seaKind(cell, sea(gx, gy), gx, gy, frame);
    // a pond the sea has reached is sea too, not a patch of canal in it
    if (n === NAMES.water && (cell.n !== NAMES.water || isPlanetSeaWater(sea, gx, gy, frame)))
      return { n, c: look.water, label: look.seaLabel };
    if (n === NAMES.water) return look.canals ? { ...cell, c: look.canals } : cell;
    if (n === NAMES.sand) return { n, c: look.sand, label: 'beach' };
    return cell;
  });

  const hasSea = Boolean(!look.sea && seaG.some((c) => c.label === look.seaLabel || c.label === 'beach'));
  const waterCount = seaG.filter((c) => c.n === NAMES.water).length;
  // On coastal shore streets, trim dead-end seaward road stubs past the outermost intact dry cross-road so
  // waterfront streets terminate in clean real-life T-intersections and corner curves behind the sandy beach.
  if (hasSea && waterCount < seaG.length * 0.95) {
    const isSeaWaterAt = (gx, gy) => {
      const lx = gx - frame.gx0,
        ly = gy - frame.gy0;
      if (lx >= 0 && lx < W && ly >= 0 && ly < rows) return seaG[ly * W + lx].label === look.seaLabel;
      return isPlanetSeaWater(sea, gx, gy, frame);
    };
    const isDryRoadTile = (gx, gy) => {
      const lx = gx - frame.gx0,
        ly = gy - frame.gy0;
      if (lx >= 0 && lx < W && ly >= 0 && ly < rows) {
        if (parked[ly * W + lx].n !== NAMES.road) return false;
      }
      return (
        !isSeaWaterAt(gx, gy) &&
        !isSeaWaterAt(gx + 1, gy) &&
        !isSeaWaterAt(gx - 1, gy) &&
        !isSeaWaterAt(gx, gy + 1) &&
        !isSeaWaterAt(gx, gy - 1)
      );
    };

    const rxMin = roadFloor(frame.gx0 - 3, ROAD_EVERY_X) - 2;
    const rxMax = roadFloor(frame.gx0 + W, ROAD_EVERY_X) + 3;
    const ryMin = roadFloor(frame.gy0 - 3, ROAD_EVERY_Y) - 2;
    const ryMax = roadFloor(frame.gy0 + rows, ROAD_EVERY_Y) + 3;
    const jKey = (rx, ry) => `${rx},${ry}`;
    const intact = new Map();
    // roads as wide as they are at u (city roads are wider on some stretches, world.js roadWidthAt)
    const city = cityBase(frame);
    const roadStart = (i, axis, u) => roadStartAt(i, axis, u, city);
    const roadWidth = (i, axis, u) => roadWidthAt(i, axis, u, city);
    const mid = (i, axis) => roadPos(i, axis) + 1; // a road's centre line
    const between = (i, axis) => (mid(i, axis) + mid(i + 1, axis)) / 2;

    for (let ry = ryMin; ry <= ryMax; ry++) {
      for (let rx = rxMin; rx <= rxMax; rx++) {
        const y0 = roadStart(ry, ROAD_EVERY_Y, mid(rx, ROAD_EVERY_X)),
          rh = roadWidth(ry, ROAD_EVERY_Y, mid(rx, ROAD_EVERY_X));
        const x0 = roadStart(rx, ROAD_EVERY_X, mid(ry, ROAD_EVERY_Y)),
          rw = roadWidth(rx, ROAD_EVERY_X, mid(ry, ROAD_EVERY_Y));
        let ok = true;
        for (let gy = y0; gy < y0 + rh && ok; gy++)
          for (let gx = x0; gx < x0 + rw && ok; gx++) if (!isDryRoadTile(gx, gy)) ok = false;
        intact.set(jKey(rx, ry), ok);
      }
    }

    const dryH = new Map();
    const dryV = new Map();
    for (let ry = ryMin; ry <= ryMax; ry++) {
      for (let rx = rxMin; rx < rxMax; rx++) {
        const y0 = roadStart(ry, ROAD_EVERY_Y, between(rx, ROAD_EVERY_X)),
          rh = roadWidth(ry, ROAD_EVERY_Y, between(rx, ROAD_EVERY_X));
        const u = mid(ry, ROAD_EVERY_Y);
        const xFrom = roadStart(rx, ROAD_EVERY_X, u) + roadWidth(rx, ROAD_EVERY_X, u);
        const xTo = roadStart(rx + 1, ROAD_EVERY_X, u);
        let ok = rh > 0; // no road where it has a gap
        for (let gy = y0; gy < y0 + rh && ok; gy++)
          for (let gx = xFrom; gx < xTo && ok; gx++) if (!isDryRoadTile(gx, gy)) ok = false;
        dryH.set(jKey(rx, ry), ok);
      }
    }
    for (let ry = ryMin; ry < ryMax; ry++) {
      for (let rx = rxMin; rx <= rxMax; rx++) {
        const u = mid(rx, ROAD_EVERY_X);
        const yFrom = roadStart(ry, ROAD_EVERY_Y, u) + roadWidth(ry, ROAD_EVERY_Y, u);
        const yTo = roadStart(ry + 1, ROAD_EVERY_Y, u);
        const x0 = roadStart(rx, ROAD_EVERY_X, between(ry, ROAD_EVERY_Y)),
          rw = roadWidth(rx, ROAD_EVERY_X, between(ry, ROAD_EVERY_Y));
        let ok = rw > 0;
        for (let gy = yFrom; gy < yTo && ok; gy++)
          for (let gx = x0; gx < x0 + rw && ok; gx++) if (!isDryRoadTile(gx, gy)) ok = false;
        dryV.set(jKey(rx, ry), ok);
      }
    }

    const hasH = (rx, ry) =>
      Boolean(dryH.get(jKey(rx, ry)) && intact.get(jKey(rx, ry)) && intact.get(jKey(rx + 1, ry)));
    const hasV = (rx, ry) =>
      Boolean(dryV.get(jKey(rx, ry)) && intact.get(jKey(rx, ry)) && intact.get(jKey(rx, ry + 1)));

    // the straight starts of winding roads (countryRoads.js) at a junction: each goes on somewhere dry
    const stubsAt = (rx, ry) =>
      [-1, 1].flatMap((way) => [
        hasArm(city, ROAD_EVERY_X, rx, ry, way) && !isRoadOpen(city, ROAD_EVERY_X, rx, way > 0 ? ry : ry - 1),
        hasArm(city, ROAD_EVERY_Y, ry, rx, way) && !isRoadOpen(city, ROAD_EVERY_Y, ry, way > 0 ? rx : rx - 1),
      ]);
    // the crossing road whose junction such a start leads from, at place v past crossing road m: of road `index` (axis)
    const leadsFrom = (axis, index, m, v, other) =>
      hasArm(city, axis, index, m, 1) && v < mid(m, other) + STUB ? m : m + 1;

    for (let pass = 0; pass < 2; pass++) {
      const drop = [];
      for (let ry = ryMin + 1; ry < ryMax; ry++) {
        for (let rx = rxMin + 1; rx < rxMax; rx++) {
          if (!intact.get(jKey(rx, ry))) continue;
          const arms = [hasH(rx - 1, ry), hasH(rx, ry), hasV(rx, ry - 1), hasV(rx, ry), ...stubsAt(rx, ry)];
          if (arms.filter(Boolean).length < 2) drop.push(jKey(rx, ry));
        }
      }
      for (const k of drop) intact.set(k, false);
    }

    // asked of the coast as the sea left it: a trimmed road's own new beach must not carry on along the road inland
    const coast = seaG.slice();
    const nearBeachOrSea = (x, y, gx, gy) => {
      if (seaLevel(sea(gx, gy), gx, gy, frame) > BEACH_AT - 0.05) return true;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx,
            ny = y + dy;
          if (nx < 0 || nx >= W || ny < 0 || ny >= rows) continue;
          const lbl = coast[ny * W + nx].label;
          if (lbl === 'beach' || lbl === look.seaLabel) return true;
        }
      return false;
    };

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        if (parked[idx].n !== NAMES.road || parked[idx].winding) continue; // winding roads keep well off the sea
        const gx = frame.gx0 + x,
          gy = frame.gy0 + y;
        const rxInfo = roadAt(gx, ROAD_EVERY_X, gy, city),
          ryInfo = roadAt(gy, ROAD_EVERY_Y, gx, city);
        let keep = false;
        if (rxInfo && ryInfo) {
          keep = Boolean(intact.get(jKey(rxInfo.index, ryInfo.index)));
        } else if (rxInfo) {
          const m = roadFloor(gy, ROAD_EVERY_Y);
          keep = isRoadOpen(city, ROAD_EVERY_X, rxInfo.index, m)
            ? hasV(rxInfo.index, m)
            : Boolean(
                intact.get(jKey(rxInfo.index, leadsFrom(ROAD_EVERY_X, rxInfo.index, m, gy, ROAD_EVERY_Y))),
              );
        } else if (ryInfo) {
          const m = roadFloor(gx, ROAD_EVERY_X);
          keep = isRoadOpen(city, ROAD_EVERY_Y, ryInfo.index, m)
            ? hasH(m, ryInfo.index)
            : Boolean(
                intact.get(jKey(leadsFrom(ROAD_EVERY_Y, ryInfo.index, m, gx, ROAD_EVERY_X), ryInfo.index)),
              );
        }
        if (keep) {
          seaG[idx] = parked[idx];
        } else if (seaG[idx].n === NAMES.road) {
          seaG[idx] = nearBeachOrSea(x, y, gx, gy)
            ? { n: NAMES.sand, c: look.sand, label: 'beach' }
            : { n: NAMES.grass, c: look.park[idx % look.park.length], label: 'park' };
        }
      }
    }
  }

  return seaG;
}

// The land's colours mixed across the seams between streets of different biomes: near an edge, tiles take the look of
// the street next door along a wandering planet-wide border, so woods, snow and hills reach into each other instead
// of meeting along a straight line. `lookBeside(dx, dy)`: the look of a street round this one, or null (none there).
const BORDER = 9; // tiles the border wanders to either side of the seam
export function blendBiomes(g, seed, look, lookBeside) {
  const frame = streetFrame(seed);
  if (!frame.wrap) return g;
  const beside = new Map(); // the neighbours whose land has other colours
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const other = dx || dy ? lookBeside(dx, dy) : null;
      if (other && (other.sand !== look.sand || other.park.some((c, i) => c !== look.park[i])))
        beside.set(dx + ',' + dy, other);
    }
  if (!beside.size) return g;
  const wander = (axis, gx, gy) =>
    (noise(plainBase(frame.base) + axis, gx, gy, 10, frame.wrap) +
      noise(plainBase(frame.base) + axis, gx, gy, 4, frame.wrap) -
      1) *
    BORDER;
  return g.map((cell, i) => {
    if (cell.tex || (cell.n !== NAMES.grass && cell.n !== NAMES.sand)) return cell;
    const x = i % W,
      y = (i - x) / W;
    if (Math.min(x, y, W - 1 - x, H - 1 - y) >= BORDER) return cell; // too far in for the border to reach
    const gx = frame.gx0 + x,
      gy = frame.gy0 + y;
    const dx = Math.floor((x + wander(':borderX', gx, gy)) / W),
      dy = Math.floor((y + wander(':borderY', gx, gy)) / H);
    const other = beside.get(dx + ',' + dy);
    if (!other) return cell;
    if (cell.c === look.sand) return { ...cell, c: other.sand };
    const shade = look.park.indexOf(cell.c);
    return shade < 0 ? cell : { ...cell, c: other.park[shade % other.park.length] };
  });
}

// A street on a planet with no civilization: no city. Building lots grow back to wild land in the street's own park
// colours, and roads are dirt trails (still on the same lines, so they meet the next street's trails).
export const TRAIL = { c: '#8a7350', label: 'trail' };
export function wildStreet(g, look) {
  return g.map((cell, i) => {
    if (cell.n === NAMES.bld)
      return { n: NAMES.grass, c: look.park[i % look.park.length], label: 'wilds', noFeature: true };
    if (cell.n === NAMES.grass) return { ...cell, noFeature: true }; // nobody put up lamps, benches or fountains
    if (cell.n === NAMES.road) return { n: NAMES.road, ...TRAIL };
    return cell;
  });
}

// Every canal and sea tile of a street tagged with its planet's liquid when that is not water (lava, acid, ice). A
// frozen sea takes the planet's ice colour.
export function tagLiquid(g, look) {
  if (look.liquid === 'water') return g;
  const c = look.liquid === 'ice' ? look.peakColour : null;
  return g.map((cell) => (cell.n === NAMES.water ? { ...cell, liquid: look.liquid, ...(c && { c }) } : cell));
}

// Boats out on a street's open sea: scenery, a few per street. None on lava, acid or ice.
export function streetBoats(g, key, look) {
  const boats = [];
  if (look.liquid && look.liquid !== 'water') return boats;
  g.forEach((cell, i) => {
    if (cell.label === look.seaLabel && hs(landName(key) + ':boat:' + i) % 45 === 0)
      boats.push({
        x: i % W,
        y: Math.floor(i / W),
        turn: (hs(landName(key) + ':heading:' + i) % 4) * (Math.PI / 2),
      });
  });
  return boats;
}
