// Hidden realms, cosmic anomalies and megastructures on the maps of the realms in space (Star System to Multiverse).
// They only ever take empty tiles (deep space, nebulae, cosmic voids, membranes), and only past `INNER` tiles from the
// map's middle, so every realm and the starting path stay where they were. Seeded per realm, the same on every visit.
//
// - Hidden realms (`secret`): a world, star, cluster or universe tucked away in the dark; it is entered like any other.
// - Anomalies (`closed`): black holes, a white hole, magnetars, cosmic strings, a great attractor, tears between
//   universes… to be seen and searched for, with nothing inside to enter.
// - Dyson spheres (Galaxy): a star caged in a shell; its system has the whole shell round its sun.
// - Megastructures (Star System): cylinder habitats, spinning hollow worlds from station size to tens of times bigger,
//   and band worlds: a ring of land round the sun as wide as a planet's orbit, or one round a planet. Built by no one
//   the map knows of; a civilization may well live on them.
import { hs, rng, W, H } from './world.js';

const INNER = 9.5; // tiles from the middle that oddities keep clear of
const ROWS = { 2: 1 / 0.7, 3: 1.5, 4: 1, 5: 1.2 };

export const ODD = {
  hiddenWorld: 'hidden world',
  hiddenStar: 'hidden star',
  hiddenCluster: 'hidden cluster',
  hiddenUniverse: 'hidden universe',
  dyson: 'dyson sphere',
  habitat: 'cylinder habitat',
  band: 'band world',
};
const EMPTY = {
  2: ['deep space', 'orbit lane'],
  3: ['deep space', 'nebula'],
  4: ['cosmic void'],
  5: ['membrane'],
};
const HIDDEN = { 2: ODD.hiddenWorld, 3: ODD.hiddenStar, 4: ODD.hiddenCluster, 5: ODD.hiddenUniverse };
const ANOMALIES = {
  2: ['wormhole', 'derelict ark', 'time rift'],
  3: ['black hole', 'magnetar', 'white hole', 'rogue black hole'],
  4: ['great attractor', 'cosmic string', 'false vacuum bubble', 'dark flow'],
  5: ['tear between universes', 'bleeding membrane'],
};
const SECRET_CHANCE = { 2: 0.2, 3: 0.3, 4: 0.3, 5: 0.35 };
const ANOMALY_CHANCE = { 2: 0.25, 3: 0.6, 4: 0.6, 5: 0.4 };

const far = (L, x, y) => Math.hypot(x + 0.5 - W / 2, (y + 0.5 - H / 2) * ROWS[L]) > INNER;

// The map `g` of layer L with seed key `seed`, with its oddities.
export function addOddities(g, L, seed) {
  if (!EMPTY[L]) return g;
  const r = rng(hs(seed + ':odd'));
  const open = [];
  g.forEach((cell, i) => {
    if (EMPTY[L].includes(cell.n) && far(L, i % W, Math.floor(i / W))) open.push(i);
  });
  const take = () => (open.length ? open.splice(Math.floor(r() * open.length), 1)[0] : -1);
  const put = (i, cell) => i >= 0 && (g[i] = cell);
  if (r() < SECRET_CHANCE[L]) put(take(), { c: '#e8d8ff', n: HIDDEN[L], secret: true, kind: 'secret' });
  if (r() < ANOMALY_CHANCE[L])
    for (let k = 0, count = 1 + Math.floor(r() * 2); k < count; k++)
      put(take(), {
        c: '#ff4fd8',
        n: ANOMALIES[L][Math.floor(r() * ANOMALIES[L].length)],
        kind: 'anomaly',
        closed: true,
      });
  if (L === 3 && r() < 0.35)
    for (let k = 0, count = 1 + Math.floor(r() * 3); k < count; k++)
      put(take(), { c: '#e0b060', n: ODD.dyson, kind: 'dyson' });
  if (L === 2) addMegastructures(g, seed, r, take, put);
  return g;
}

// A cylinder habitat's look, from its tile: how big (station, colony or giant), how long for its width, its spin,
// mirrors, rings of windows and colours.
export function habitatOf(seed, x, y) {
  const r = rng(hs(`${seed}:habitat:${x},${y}`));
  const scale = r() < 0.5 ? 'station' : r() < 0.7 ? 'colony' : 'giant';
  const radius = { station: 0.25, colony: 0.45, giant: 0.8 }[scale] * (0.8 + r() * 0.4);
  return {
    scale,
    radius,
    length: radius * (3 + r() * 5),
    spin: 0.3 + r() * 1.2,
    mirrors: r() < 0.5 ? 3 : 0, // long mirrors folded out along the sides, as in O'Neill's design
    rings: 1 + Math.floor(r() * 4), // windows round the hull
    tilt: (r() - 0.5) * 1.2,
    hue: Math.floor(r() * 360),
    twin: r() < 0.3, // a second cylinder turning the other way beside it
  };
}

// The band world round a system's sun, or null: a ring of land as far out as an orbit ('orbit', the size of a planet's
// orbit round its star) or close in ('inner'), so many tiles wide, with walls along both rims, seas and land in bands,
// and squares of shade that make its night. Its tiles on the map are `band world` (closed).
export function bandWorldOf(seed) {
  const r = rng(hs(seed + ':band'));
  if (r() >= 0.22) return null;
  const inner = r() < 0.3;
  return {
    kind: inner ? 'inner' : 'orbit',
    r: inner ? 3.4 + r() * 0.6 : 16.2 + r() * 0.8,
    width: inner ? 0.25 + r() * 0.25 : 0.6 + r() * 1.6,
    tilt: (r() - 0.5) * 0.3,
    shades: [0, 5, 8, 20][Math.floor(r() * 4)],
    walls: r() < 0.7,
    sea: 0.2 + r() * 0.5, // share of it that is sea
    hue: 80 + Math.floor(r() * 80), // the green to blue of its land
    spin: 0.01 + r() * 0.03,
  };
}

// Whether the planet on tile (x, y) wears a band world round its middle instead of rings, and its look.
export function planetBandOf(seed, x, y) {
  const r = rng(hs(`${seed}:planetband:${x},${y}`));
  if (r() >= 0.18) return null;
  return {
    width: 0.15 + r() * 0.35,
    reach: 1.5 + r() * 0.9,
    tilt: (r() - 0.5) * 0.8,
    hue: 80 + Math.floor(r() * 90),
  };
}

function addMegastructures(g, seed, r, take, put) {
  if (r() < 0.4)
    for (let k = 0, count = 1 + Math.floor(r() * 3); k < count; k++)
      put(take(), { c: '#c0c8d0', n: ODD.habitat, kind: 'habitat', closed: true });
  const band = bandWorldOf(seed);
  if (!band) return;
  g.forEach((cell, i) => {
    const [x, y] = [i % W, Math.floor(i / W)];
    const d = Math.hypot(x - 20, (y - 13) / 0.7);
    if (
      Math.abs(d - band.r) < Math.max(0.45, band.width / 2) &&
      (cell.n === 'deep space' || cell.n === 'orbit lane')
    )
      g[i] = { c: '#5a8a6a', n: ODD.band, kind: 'band', closed: true };
  });
}

export const isOdd = (cell) => Boolean(cell.kind);
export const MEGASTRUCTURES = [ODD.habitat, ODD.band, ODD.dyson];
