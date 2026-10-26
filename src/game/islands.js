// Floating islands: lumps of land hanging in the air, flat and green on top and narrowing to a rocky point below,
// some spilling a waterfall. Shapes are cubes in island units (the builder picks the cube size); y = 0 is the top
// layer and goes down. Planets carry a few above their surface; streets on those planets see some in the sky.
// They are scenery: never part of the map, so clicking them picks nothing.
import { hs, rng } from './world.js';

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

// Cubes of one island: { x, y, z, part } with part 'top', 'earth', 'rock' or 'water' (the waterfall).
export function islandVoxels(seed, radius) {
  const r = rng(hs(seed + ':island'));
  const depth = Math.max(2, Math.round(radius * (1.2 + r())));
  const cubes = [];
  for (let d = 0; d <= depth; d++) {
    const layer = radius * Math.pow(1 - d / (depth + 1), 0.8);
    const reach = Math.ceil(layer);
    for (let z = -reach; z <= reach; z++)
      for (let x = -reach; x <= reach; x++) {
        const ragged = (hs(`${seed}:${x},${d},${z}`) % 100) / 100 - 0.5; // uneven edges
        if (Math.hypot(x, z) > layer + ragged * 0.8) continue;
        cubes.push({ x, y: -d, z, part: d === 0 ? 'top' : d === 1 ? 'earth' : 'rock' });
      }
  }
  if (r() < 0.45) {
    const edge = Math.max(...cubes.filter((c) => c.y === 0 && c.z === 0).map((c) => c.x));
    for (let y = 0; y > -(depth + 5); y--) cubes.push({ x: edge + 1, y, z: 0, part: 'water' });
  }
  return cubes;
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

// Islands in a street's sky: a ring well outside the city, high up. Positions are in street blocks from the centre.
export function skyIslands(key, typeName) {
  const r = rng(hs(key + ':skyislands'));
  return Array.from({ length: Math.ceil(islandCount(typeName) / 2) + 1 }, (_, i) => {
    const angle = r() * 2 * Math.PI,
      distance = 34 + r() * 22;
    return {
      seed: key + ':sky' + i,
      x: Math.cos(angle) * distance,
      z: Math.sin(angle) * distance,
      y: 16 + r() * 16,
      radius: 3 + Math.floor(r() * 4),
    };
  });
}
