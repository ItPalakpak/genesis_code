// Floating islands: lumps of land hanging in the air, flat or hilly on top and narrowing to a rocky point below,
// some spilling a waterfall. Shapes are cubes in island units (the builder picks the cube size); y = 0 is the top
// layer (hills rise above it) and goes down. Planets carry a few above their surface. The much wider islands in a
// street's sky are game/skyIslands.js. They are scenery: never part of the map, so clicking them picks nothing.
import { hs, rng, noise } from './world.js';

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

// The same island as a smooth outline: `reach` = how far its top layer goes out from the middle in OUTLINE_STEPS
// directions (the first is +x, turning toward +z), `depth` in layers, `fall` = whether water spills over its +x edge.
const OUTLINE_STEPS = 32;
export function islandOutline(seed, radius) {
  const cubes = islandVoxels(seed, radius);
  const top = new Set(cubes.filter((c) => c.y === 0 && c.part !== 'water').map((c) => c.x + ',' + c.z));
  const raw = Array.from({ length: OUTLINE_STEPS }, (_, k) => {
    const a = (k / OUTLINE_STEPS) * 2 * Math.PI;
    let far = radius * 2.5;
    while (far > 0.5 && !top.has(Math.round(Math.cos(a) * far) + ',' + Math.round(Math.sin(a) * far)))
      far -= 0.1;
    return far;
  });
  // the cubes' corners rounded off
  const reach = raw.map((r, k) => {
    const at = (step) => raw[(k + step + OUTLINE_STEPS) % OUTLINE_STEPS];
    return (at(-2) + 2 * at(-1) + 3 * r + 2 * at(1) + at(2)) / 9;
  });
  return { reach, depth: islandDepth(seed, radius), fall: cubes.some((c) => c.part === 'water') };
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
