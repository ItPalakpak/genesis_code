// What advanced civilizations (game/civilization.js) build in space, as placements the 3D views draw.
// Star System, Type II and up: a Dyson swarm (thousands of collectors circling the sun; we draw a few hundred), stations
// on their own orbits and ships flying between the planets; Type III and up add a partial Dyson sphere, a lattice shell
// round the sun. Galaxy, Type III and up: a ringworld round one star, stars caged in Dyson spheres (dimmed) and fleets
// crossing between stars. Pure data from the realm's key; nothing is saved.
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
