// What a planet's civilization (Kardashev level, game/civilization.js) has built, as placements the 3D planet draws.
// From Type I a habitat wheel in high orbit too: two rings spinning round a long hub, homes on their insides.
// On the ground, on fitting land: military bases (walls, hangars, radar) on hills and forest, spaceports (pad and
// rocket) on coasts and open land. In the sky: satellites from Type I, orbital stations, an orbital ring with space
// elevators and hovering cities from Type II, and from Type III a warship as long as the planet is wide, holding
// station nearby, with escorts at Types IV and V. Pure data from the planet's key; nothing is saved.
import { hs, rng, NAMES, W } from './world.js';

const BASE_GROUND = new Set([NAMES.hills, NAMES.forest]);
const PORT_GROUND = new Set([NAMES.sand, NAMES.forest, NAMES.hills]);

// Free tiles of the right ground for `count` sites, spread round the planet, never on a city.
function pickSites(g, key, kind, ground, count, taken) {
  const r = rng(hs(key + ':' + kind));
  const open = [];
  g.forEach((cell, i) => ground.has(cell.n) && !taken.has(i) && open.push(i));
  const sites = [];
  for (let k = 0; k < count && open.length; k++) {
    const i = open.splice(Math.floor(r() * open.length), 1)[0];
    taken.add(i);
    sites.push({ x: i % W, y: Math.floor(i / W) });
  }
  return sites;
}

// Bases and spaceports: none before Type I; more the more advanced.
export function civSites(g, key, civ, cityTiles = []) {
  const taken = new Set(cityTiles.map((t) => t.y * W + t.x));
  const bases = civ >= 1 ? pickSites(g, key, 'bases', BASE_GROUND, 1 + civ, taken) : [];
  const ports = civ >= 1 ? pickSites(g, key, 'ports', PORT_GROUND, civ, taken) : [];
  return { bases, ports };
}

// Things in orbit, in globe radii from the planet's centre: satellites and stations, each on its own tilted orbit.
export function civOrbiters(key, civ) {
  const r = rng(hs(key + ':orbit'));
  const out = [];
  const add = (kind, count, near, far) => {
    for (let k = 0; k < count; k++)
      out.push({
        kind,
        radius: near + r() * (far - near),
        tilt: (r() - 0.5) * 1.6,
        node: r() * 2 * Math.PI,
        phase: r() * 2 * Math.PI,
        speed: (0.15 + r() * 0.25) * (r() < 0.5 ? -1 : 1),
      });
  };
  if (civ >= 1) add('satellite', 4 + civ * 4, 1.35, 1.6);
  if (civ >= 2) add('station', civ - 1, 1.75, 1.95);
  if (civ >= 1) add('habitat', 1, 2.05, 2.2); // a spinning wheel where people live, its spin their gravity
  return out;
}

// Type II and up: an equatorial ring joined to the ground by space elevators (longitudes, radians).
export function orbitalRing(key, civ) {
  if (civ < 2) return null;
  const r = rng(hs(key + ':ring'));
  const start = r() * 2 * Math.PI;
  const count = civ >= 3 ? 6 : 4;
  return {
    radius: 1.45,
    elevators: Array.from({ length: count }, (_, k) => start + (k * 2 * Math.PI) / count),
  };
}

// Type II and up: cities on platforms floating above the clouds.
export function hoverCities(key, civ) {
  if (civ < 2) return [];
  const r = rng(hs(key + ':hover'));
  return Array.from({ length: civ }, (_, k) => ({
    seed: key + ':hover' + k,
    lat: (r() - 0.5) * Math.PI * 0.6,
    lon: r() * 2 * Math.PI,
    towers: 4 + Math.floor(r() * 5),
  }));
}

// Type III and up: a warship as long as the planet is wide, holding station beside it; escorts from Type IV.
export function warships(key, civ) {
  if (civ < 3) return [];
  const r = rng(hs(key + ':ships'));
  // well inside the default camera distance (about 3.6 radii out), clear of the clouds and the ring
  const flagship = { length: 2, distance: 2.3, angle: r() * 2 * Math.PI, lift: (r() - 0.5) * 0.6 };
  const escorts = Array.from({ length: (civ - 3) * 3 }, () => ({
    length: 0.35 + r() * 0.25,
    distance: 1.9 + r() * 0.8,
    angle: r() * 2 * Math.PI,
    lift: (r() - 0.5) * 1.4,
  }));
  return [flagship, ...escorts];
}
