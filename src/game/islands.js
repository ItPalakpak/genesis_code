// Floating islands: lumps of land hanging in the air, flat or hilly on top and narrowing to a rocky point below,
// some spilling a waterfall. Shapes are cubes in island units (the builder picks the cube size); y = 0 is the top
// layer (hills rise above it) and goes down. Planets carry a few above their surface; streets on those planets see
// big ones in the sky, dressed to fit the street's biome and planet. They are scenery: never part of the map, so
// clicking them picks nothing.
import { hs, rng, noise, NAMES } from './world.js';
import { SOIL } from './pixelPatterns.js';

// How many float above a planet of each type; lush and strange worlds have the most.
const ISLANDS_BY_TYPE = {
  earthlike: 3,
  desert: 1,
  ice: 2,
  jungle: 6,
  volcanic: 1,
  toxic: 2,
  ocean: 5,
  crystal: 7,
};
export const islandCount = (typeName) => ISLANDS_BY_TYPE[typeName] ?? 2;

// How many layers an island hangs below its top. The first draw of the island's random, so placement can ask.
const depthOf = (radius, roll) => Math.max(2, Math.round(radius * (0.9 + roll * 1.3)));
export const islandDepth = (seed, radius) => depthOf(radius, rng(hs(seed + ':island'))());

// Cubes of one island: { x, y, z, part } with part 'top', 'earth', 'rock' or 'water' (the waterfall). Each shape is
// its own: stretched one way, a lumpy outline from up to three overlapping lobes, shallow or deep, and big islands
// get rolling hills. Cubes buried on every side are left out, since nobody can see them.
export function islandVoxels(seed, radius) {
  const r = rng(hs(seed + ':island'));
  const depth = depthOf(radius, r());
  const sx = 0.75 + r() * 0.55,
    sz = 0.75 + r() * 0.55;
  const lobes = [{ x: 0, z: 0, s: 1 }];
  for (let i = Math.floor(r() * 3); i > 0; i--) {
    const a = r() * 2 * Math.PI;
    lobes.push({ x: Math.cos(a) * radius * 0.55, z: Math.sin(a) * radius * 0.55, s: 0.45 + r() * 0.35 });
  }
  const hills = radius >= 6 ? Math.round(radius * (0.05 + r() * 0.2)) : 0;
  const wobble = Math.max(3, radius / 2); // outline noise scale: a few bays and capes round the edge
  const top = new Map(); // column 'x,z' -> its highest y
  const ragged = new Map(); // column 'x,z' -> how far its edge pushes out or in (the same on every layer)
  const cubes = new Map();
  // Is column (x, z) inside the island on layer d? Lobes reach in toward the middle lower down, so it ends in one point.
  const inside = (x, z, d, edge) => {
    const shrink = Math.pow(1 - d / (depth + 1), 0.8); // narrower the lower it hangs
    let gap = Infinity;
    for (const l of lobes)
      gap = Math.min(
        gap,
        Math.hypot((x - l.x * shrink) / sx, (z - l.z * shrink) / sz) - radius * l.s * shrink,
      );
    const slack = gap - edge * shrink;
    if (Math.abs(slack) > 0.4 * shrink) return slack < 0; // only cubes right at the edge need the jitter
    const jitter = (hs(`${seed}:${x},${d},${z}`) % 100) / 100 - 0.5; // uneven edges
    return slack <= jitter * 0.8 * shrink;
  };
  const reach = Math.ceil(radius * 1.9);
  for (let z = -reach; z <= reach; z++)
    for (let x = -reach; x <= reach; x++) {
      const edge = (noise(seed + ':edge', x, z, wobble) - 0.5) * radius * 0.4;
      if (!inside(x, z, 0, edge)) continue;
      const key = x + ',' + z;
      // hills: highest inland, never at the cliff edge
      const inland = Math.max(0, 1 - Math.hypot(x / sx, z / sz) / radius);
      const h = hills ? Math.round(noise(seed + ':hill', x, z, wobble) * hills * inland * 1.6) : 0;
      for (let y = h; y > 0; y--) cubes.set(`${x},${y},${z}`, { x, y, z });
      cubes.set(`${x},0,${z}`, { x, y: 0, z });
      top.set(key, h);
      ragged.set(key, edge);
    }
  // lower layers only under the top, so nothing juts out from under the island
  for (const [key, edge] of ragged) {
    const [x, z] = key.split(',').map(Number);
    for (let d = 1; d <= depth && inside(x, z, d, edge); d++) cubes.set(`${x},${-d},${z}`, { x, y: -d, z });
  }
  const list = [];
  const has = (x, y, z) => cubes.has(`${x},${y},${z}`);
  for (const c of cubes.values()) {
    const buried =
      has(c.x + 1, c.y, c.z) &&
      has(c.x - 1, c.y, c.z) &&
      has(c.x, c.y + 1, c.z) &&
      has(c.x, c.y - 1, c.z) &&
      has(c.x, c.y, c.z + 1) &&
      has(c.x, c.y, c.z - 1);
    if (buried) continue;
    const part = c.y === top.get(c.x + ',' + c.z) ? 'top' : c.y >= -1 ? 'earth' : 'rock';
    list.push({ ...c, part });
  }
  if (r() < 0.45) {
    const edge = Math.max(...list.filter((c) => c.z === 0).map((c) => c.x));
    const bottom = Math.min(...list.map((c) => c.y));
    for (let y = top.get(edge + ',0'); y > bottom - 5; y--)
      list.push({ x: edge + 1, y, z: 0, part: 'water' });
  }
  return list;
}

// Islands round a planet: where (lat, lon), how high above the ground (0 = just over the mountains, 1 = at the
// clouds) and how big.
export function planetIslands(key, typeName) {
  const r = rng(hs(key + ':islands'));
  return Array.from({ length: islandCount(typeName) }, (_, i) => ({
    seed: key + ':isle' + i,
    lat: (r() - 0.5) * Math.PI * 0.7,
    lon: r() * 2 * Math.PI,
    lift: r(),
    radius: 2 + Math.floor(r() * 3),
  }));
}

// Islands in a street's sky: spread round a ring well outside the city, high up, each its own size and height.
// Positions are in street blocks from the centre; y is the island's top. Even the deepest keeps its point well
// clear of the rooftops.
export function skyIslands(key, typeName) {
  const r = rng(hs(key + ':skyislands'));
  const count = Math.min(5, Math.ceil(islandCount(typeName) / 2) + Math.floor(r() * 3));
  const turn = r() * 2 * Math.PI;
  return Array.from({ length: count }, (_, i) => {
    const seed = key + ':sky' + i;
    const radius = 15 + Math.floor(r() * 16);
    const angle = turn + ((i + r() * 0.6) * 2 * Math.PI) / count;
    const distance = 50 + radius + r() * 45;
    return {
      seed,
      x: Math.cos(angle) * distance,
      z: Math.sin(angle) * distance,
      y: Math.max(48 + r() * 48, islandDepth(seed, radius) + 24),
      radius,
    };
  });
}

// What a sky island wears, so it fits the street under it and the planet it is on (`look`, game/streetLook.js):
// the street's ground and park colours on top, its rock colour below, the planet's liquid in ponds and the
// waterfall (lava on a volcanic world, none in a desert), a sandy rim by the sea, snow on alpine hilltops, and the
// street's own trees, bushes and flowers scattered over it. Returns cubes { x, y, z, name, colour, variant } and
// plants { kind, seed, x, y, z } standing on the cube at (x, y, z).
const TOP_KIND = { [NAMES.sand]: NAMES.sand, [NAMES.ice]: NAMES.ice, [NAMES.mtn]: NAMES.mtn };
const PLANT_DENSITY = {
  tropical: 0.16,
  toxic: 0.12,
  temperate: 0.1,
  crystal: 0.09,
  alpine: 0.08,
  snowy: 0.06,
  beach: 0.05,
  desert: 0.03,
  volcanic: 0,
};
export function dressIsland(seed, voxels, look) {
  const r = rng(hs(seed + ':dress'));
  const biome = look.biome || 'temperate';
  const wet = look.lakes || biome === 'volcanic';
  const sandy = look.sea || look.shore || look.oceanMode || biome === 'beach';
  const park = look.park?.length ? look.park : [look.groundColour];
  const topKind = TOP_KIND[look.ground] || NAMES.grass;
  const pick = (x, z, list) => list[hs(`${seed}:c${x},${z}`) % list.length];
  const tops = voxels.filter((c) => c.part === 'top');
  const at = new Set(voxels.map((c) => `${c.x},${c.y},${c.z}`));
  const isEdge = (c) =>
    !at.has(`${c.x + 1},${c.y},${c.z}`) ||
    !at.has(`${c.x - 1},${c.y},${c.z}`) ||
    !at.has(`${c.x},${c.y},${c.z + 1}`) ||
    !at.has(`${c.x},${c.y},${c.z - 1}`);
  const peak = Math.max(0, ...tops.map((c) => c.y));
  // ponds: a couple of round hollows on the flat, inland
  const flat = tops.filter((c) => c.y === 0 && !isEdge(c));
  const ponds =
    wet && flat.length > 60
      ? Array.from({ length: Math.floor(r() * 3) }, () => ({
          c: flat[Math.floor(r() * flat.length)],
          s: 1.5 + r() * 3,
        }))
      : [];
  const inPond = (c) => c.y === 0 && ponds.some((p) => Math.hypot(c.x - p.c.x, c.z - p.c.z) <= p.s);
  const cubes = [];
  const plants = [];
  const density = PLANT_DENSITY[biome] ?? 0.08;
  for (const c of voxels) {
    const variant = hs(`${seed}:v${c.x},${c.y},${c.z}`) % 3;
    let name, colour;
    if (c.part === 'water') {
      if (!wet) continue; // a dry world's islands have no waterfall
      [name, colour] = [NAMES.water, look.water];
    } else if (c.part === 'rock') [name, colour] = [NAMES.mtn, look.rock];
    else if (c.part === 'earth')
      [name, colour] = topKind === NAMES.sand ? [NAMES.sand, look.sand] : [SOIL, ''];
    else if (inPond(c)) [name, colour] = [NAMES.water, look.water];
    else if (sandy && isEdge(c)) [name, colour] = [NAMES.sand, look.sand];
    else if (biome === 'alpine' && peak >= 3 && c.y >= peak - 1)
      [name, colour] = [NAMES.ice, look.peakColour];
    else {
      [name, colour] = [topKind, pick(c.x, c.z, park)];
      const roll = (hs(`${seed}:p${c.x},${c.z}`) % 1000) / 1000;
      if (!isEdge(c) && roll < density && look.trees.length)
        plants.push({
          kind: pick(c.x, c.z, look.trees),
          seed: `${seed}:t${c.x},${c.z}`,
          x: c.x,
          y: c.y,
          z: c.z,
        });
      else if (!isEdge(c) && look.flowers && roll < density * 1.6)
        plants.push({
          kind: roll < density * 1.3 ? 'bush' : 'flowers',
          seed: `${seed}:t${c.x},${c.z}`,
          ...c,
        });
    }
    cubes.push({ x: c.x, y: c.y, z: c.z, name, colour, variant });
  }
  return { cubes, plants };
}

// A line for the island viewer: "Sky island 2 of 4: a huge tropical island with hills, a waterfall and 140 trees".
const SIZE_WORDS = [
  [20, 'large'],
  [26, 'huge'],
  [Infinity, 'giant'],
];
export function describeIsland(index, count, isle, voxels, dressed, look) {
  const size = SIZE_WORDS.find(([below]) => isle.radius < below)[1];
  const liquid = look.biome === 'volcanic' ? 'lava' : 'water';
  const trees = dressed.plants.filter((p) => p.kind !== 'bush' && p.kind !== 'flowers').length;
  const fall = dressed.cubes.some((c) => c.name === NAMES.water && c.y < -1);
  const pools = dressed.cubes.some((c) => c.name === NAMES.water && c.y === 0);
  const parts = [
    voxels.some((c) => c.y > 0) && 'hills',
    fall && (liquid === 'lava' ? 'a lavafall' : 'a waterfall'),
    pools && (liquid === 'lava' ? 'lava pools' : 'ponds'),
    trees > 0 && `${trees} ${trees === 1 ? 'tree' : 'trees'}`,
  ].filter(Boolean);
  const tail = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts.at(-1) : parts[0];
  const what = `a ${size} ${look.biome || 'grassy'} island`;
  return `Sky island ${index + 1} of ${count}: ${tail ? what + ' with ' + tail : 'a bare ' + what.slice(2)}`;
}
