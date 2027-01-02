// What advanced civilizations (game/civilization.js) build in space, as placements the 3D views draw.
// Star System, Type II and up: a Dyson swarm (thousands of collectors circling the sun; we draw a few hundred), a ring
// habitat, stations
// on their own orbits and ships flying between the planets; Type III and up add a partial Dyson sphere, a lattice shell
// round the sun. Galaxy, Type III and up: a ringworld round one star, stars caged in Dyson spheres (dimmed) and fleets
// crossing between stars. Universe, Type IV: star-gates on the cosmic web's junctions, ships passing between them.
// Multiverse, Type V: a lattice of links joining the bubble universes, a gate at each end. Pure data from the realm's
// key; nothing is saved.
import { hs, rng } from './world.js';

export function systemCiv(key, civ) {
  if (civ < 2) return null;
  const r = rng(hs(key + ':systemciv'));
  return {
    swarm: { count: civ >= 3 ? 320 : 160, inner: 3, outer: 4.2 },
    sphere: civ >= 3 ? { radius: 3.4, cover: 0.55 } : null, // cover: share of the shell built so far
    stations: Array.from({ length: civ - 1 }, () => ({
      radius: 6 + r() * 9,
      angle: r() * 2 * Math.PI,
      tilt: (r() - 0.5) * 0.4,
    })),
    traffic: civ * 3, // ships at a time, each flying from one planet to another
    // a ring habitat circling the sun between the swarm and the stations: a band of land on the inside of a spinning
    // ring, walls along both edges holding its air in
    habitat: { radius: 5 + r() * 0.8, width: 0.35, tilt: (r() - 0.5) * 0.3 },
  };
}

// `stars` are the galaxy's star tiles ({ x, y }); dimmed and route ends are picked from them.
export function galaxyCiv(key, civ, stars) {
  if (civ < 3 || !stars.length) return null;
  const r = rng(hs(key + ':galaxyciv'));
  const pickStar = () => stars[Math.floor(r() * stars.length)];
  const share = civ >= 4 ? 0.4 : 0.25;
  const dimmed = stars.filter((s, i) => hs(key + ':dyson:' + i) % 1000 < share * 1000);
  return {
    ringworld: { at: pickStar(), radius: 1.6, tilt: (r() - 0.5) * 0.8 },
    dimmed,
    routes: Array.from({ length: civ * 2 }, () => ({
      from: pickStar(),
      to: pickStar(),
      speed: 0.05 + r() * 0.08,
    })),
  };
}

// `nodes` are the cosmic web's junction tiles (space.js webNodes); gates sit on some of them.
export function universeCiv(key, civ, nodes) {
  if (civ < 4 || nodes.length < 2) return null;
  const r = rng(hs(key + ':universeciv'));
  const pool = nodes.slice();
  const gates = [];
  for (let k = 0; k < Math.min(8, pool.length); k++)
    gates.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
  const routes = Array.from({ length: civ * 2 }, () => {
    const a = Math.floor(r() * gates.length);
    return {
      from: a,
      to: (a + 1 + Math.floor(r() * (gates.length - 1))) % gates.length,
      speed: 0.04 + r() * 0.05,
    };
  });
  return { gates, routes };
}

// `count` bubble universes: Type V joins each to its nearest neighbours (pairs of indexes, each pair once).
export function multiverseCiv(civ, centres) {
  if (civ < 5 || centres.length < 2) return null;
  const pairs = new Set();
  centres.forEach((c, i) => {
    const near = centres
      .map((o, j) => [j, Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z)])
      .filter(([j]) => j !== i)
      .sort((a, b) => a[1] - b[1])
      .slice(0, 2);
    for (const [j] of near) pairs.add(i < j ? i + ',' + j : j + ',' + i);
  });
  return { links: [...pairs].map((p) => p.split(',').map(Number)) };
}
