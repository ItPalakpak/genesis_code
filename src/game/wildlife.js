// The animals on a natural street: small herds that graze, wander about their patch and run from people. Like the crowd
// (crowd.js) they are scenery that lives in real seconds: nobody can click or fight them, and nothing is saved. They go
// from tile to tile, only where the whole length of them has room to walk and to turn (solids.js), so none ever sticks
// into a tree or a wall. No DOM.
import { W, NAMES, hs, rng } from './world.js';
import { ANIMALS, faunaOf } from './animals.js';

const ROOM = 0.03; // tiles kept clear beside an animal
const HERD_LAND = 25; // tiles joined together that a herd needs
const PATCH = 3; // tiles from the middle of its patch an animal strays
const MOVE_ON = [20, 45]; // seconds a herd stays on a patch
const GRAZE = [2, 9]; // seconds between two steps
const CALM = 2.5; // seconds an animal keeps running after the last fright
const TURN = { walk: 3, run: 11 }; // radians a second
const FACING = 0.3; // radians off its way at which it sets off, still turning
const ON_THE_WAY = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]; // of a step, where a body must fit too
const LOOK = 5; // steps ahead it looks for a way out
const STEPS = [1, -1, W, -W, W + 1, W - 1, 1 - W, -W - 1];
const between = (r, [lo, hi]) => lo + r() * (hi - lo);
const some = (r, [lo, hi]) => lo + Math.floor(r() * (hi - lo + 1));

// Where animals of `kind` can stand and go: { at(i): their place on tile i or null, ways(i): the tiles next to it }.
function landFor(kind, g, solids, blocked) {
  const { reach, half, tall } = ANIMALS[kind];
  const rows = g.length / W;
  const isLand = (i) => {
    const cell = g[i];
    const isOpen = cell.n === NAMES.grass || cell.n === NAMES.sand || cell.n === NAMES.road;
    return isOpen && cell.label !== 'camp' && !cell.private && !blocked.has(i);
  };
  // whether a body has room at (x, z), its nose toward [dx, dz], on ground level with `level`
  const hasRoom = (x, z, dx, dz, level) => {
    for (let along = -1; along <= 1; along += 0.5) {
      const [px, pz] = [x + dx * along * (reach - half), z + dz * along * (reach - half)];
      if (px < half || pz < half || px >= W - half || pz >= rows - half) return false;
      const i = Math.floor(pz) * W + Math.floor(px);
      if (Math.abs(solids.groundOf[i] - level) > 0.02) return false;
      // grass and flowers part for them; trees and bushes don't
      if (solids.touches(px, pz, level, level + tall, solids.isPlanted(i) && !blocked.has(i), half + ROOM))
        return false;
    }
    return true;
  };
  const places = new Map();
  const at = (i) => {
    if (!places.has(i)) {
      const spot = i >= 0 && i < g.length && isLand(i) ? solids.spot(i) : null;
      const canTurn = (a) => hasRoom(...spot, Math.cos(a), Math.sin(a), solids.groundOf[i]);
      const angles = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (k * Math.PI) / 8); // nose and tail both count: half a turn will do
      places.set(i, spot && angles.every(canTurn) ? spot : null);
    }
    return places.get(i);
  };
  const known = new Map();
  const canGo = (i, j) => {
    const [from, to] = [at(i), at(j)];
    if (!from || !to || solids.groundOf[i] !== solids.groundOf[j]) return false;
    const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
    const far = Math.hypot(dx, dz);
    return ON_THE_WAY.every((k) =>
      hasRoom(from[0] + dx * k, from[1] + dz * k, dx / far, dz / far, solids.groundOf[i]),
    );
  };
  const ways = (i) => {
    if (!known.has(i))
      known.set(
        i,
        STEPS.map((d) => i + d).filter((j) => Math.abs((j % W) - (i % W)) <= 1 && canGo(i, j)),
      );
    return known.get(i);
  };
  return { at, ways };
}

// The tiles reached from i within `most` steps, nearest first: tile → the first step toward it (null for i itself).
function around(land, i, most, isShut = () => false) {
  const first = new Map([[i, null]]);
  let ring = [i];
  for (let step = 0; step < most && ring.length; step++) {
    const next = [];
    for (const a of ring)
      for (const b of land.ways(a))
        if (!first.has(b) && !isShut(b)) {
          first.set(b, first.get(a) ?? b);
          next.push(b);
        }
    ring = next;
  }
  return first;
}

// The herds of a street: `solids` its solids.js list, `blocked` its obstacles (tiles nobody walks onto).
export function makeWildlife({ g, seed, look }, solids, blocked) {
  const r = rng(hs(seed + ':wildlife'));
  const fauna = faunaOf(look.biome);
  const wildlife = { g, r, solids, animals: [], herds: [] };
  const lands = new Map();
  const taken = new Set();
  for (let n = some(r, fauna.herds); n > 0; n--) {
    const kind = fauna.kinds[Math.floor(r() * fauna.kinds.length)];
    if (!lands.has(kind)) lands.set(kind, landFor(kind, g, solids, blocked));
    const land = lands.get(kind);
    const size = some(r, ANIMALS[kind].herd);
    for (let tries = 0; tries < 40; tries++) {
      const middle = Math.floor(r() * g.length);
      if (!land.at(middle) || taken.has(middle)) continue;
      const near = [...around(land, middle, 12).keys()];
      const free = near.filter((i) => !taken.has(i));
      if (near.length < HERD_LAND || free.length < size) continue;
      const herd = { kind, land, patch: middle, stay: between(r, MOVE_ON) };
      wildlife.herds.push(herd);
      const coats = fauna.coats?.[kind] ?? ANIMALS[kind].coats;
      for (const i of free.slice(0, size)) {
        taken.add(i);
        wildlife.animals.push({
          kind,
          herd,
          coat: coats[Math.floor(r() * coats.length)],
          horn: fauna.horn ?? ANIMALS[kind].horn ?? null,
          i, // the tile it is on, or on its way to
          from: i,
          k: 1, // how far on its way, 0…1
          face: r() * 2 * Math.PI, // map angle of its nose (0 = east, a quarter turn = south)
          wait: between(r, GRAZE) * r(),
          fright: 0, // seconds it still runs
          pace: 0, // tiles a second just now
          gone: r() * 10, // tiles walked, for the legs
          down: 0, // how far its head is down, 0…1
        });
      }
      break;
    }
  }
  return wildlife;
}

// Where an animal is: map tile units.
export function animalSpot({ herd, from, i, k }) {
  const [a, b] = [herd.land.at(from), herd.land.at(i)];
  return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k };
}
// The tiles animals stand on or walk between: people keep off them.
export const animalTiles = (wildlife) => wildlife.animals.flatMap((a) => (a.k < 1 ? [a.from, a.i] : [a.i]));

const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const middleOf = (land, i) => ({ x: land.at(i)[0], y: land.at(i)[1] });

// The next tile for an animal running from `person`: toward the place within reach that is furthest from them, never
// past them. Null when there is nowhere better.
function wayOut(a, person, isShut) {
  const { land } = a.herd;
  const now = apart(middleOf(land, a.i), person);
  const isTooNear = (i) => isShut(i) || apart(middleOf(land, i), person) < Math.min(1.2, now);
  let best = null,
    most = now + 0.2;
  for (const [i, first] of around(land, a.i, LOOK, isTooNear)) {
    const far = apart(middleOf(land, i), person);
    if (first !== null && far > most) [best, most] = [first, far];
  }
  return best;
}

// The next tile for one at its ease: back to the herd's patch when it has strayed, else about it.
function stroll(a, r, isShut) {
  const { land, patch } = a.herd;
  const off = (i) =>
    Math.max(Math.abs((i % W) - (patch % W)), Math.abs(Math.floor(i / W) - Math.floor(patch / W)));
  if (off(a.i) > PATCH) {
    let best = null,
      least = off(a.i);
    for (const [i, first] of around(land, a.i, LOOK, isShut))
      if (first !== null && off(i) < least) [best, least] = [first, off(i)];
    if (best !== null) return best;
  }
  const open = land.ways(a.i).filter((i) => !isShut(i));
  return open.length ? open[Math.floor(r() * open.length)] : null;
}

const swing = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

const TICK = 0.1; // seconds: a longer wait (a slow frame) is walked in steps this long
// Moves everyone on by dt seconds. `people`: where people are, [{ x, y }] in map tile units.
export function stepWildlife(wildlife, dt, people = []) {
  for (let left = dt; left > 1e-6; left -= TICK) step(wildlife, Math.min(TICK, left), people);
}
function step(wildlife, dt, people) {
  const { animals, herds, r } = wildlife;
  const taken = new Set(animalTiles(wildlife));
  for (const p of people) taken.add(Math.floor(p.y) * W + Math.floor(p.x));
  for (const herd of herds) {
    herd.stay -= dt;
    if (herd.stay > 0) continue;
    const near = [...around(herd.land, herd.patch, 12).keys()];
    herd.patch = near[Math.floor(r() * near.length)];
    herd.stay = between(r, MOVE_ON);
  }
  for (const a of animals) {
    const { shy } = ANIMALS[a.kind];
    const here = animalSpot(a);
    a.threat = null;
    let nearest = shy;
    for (const p of people) if (apart(p, here) < nearest) [a.threat, nearest] = [p, apart(p, here)];
    if (a.threat) a.fright = CALM;
  }
  for (const a of animals) {
    // one that bolts takes the herd along
    const mate = a.fright > 0 ? null : animals.find((b) => b.herd === a.herd && b.threat && apart(animalSpot(a), animalSpot(b)) < 4); // prettier-ignore
    if (mate) a.fright = CALM / 2;
    a.fright = Math.max(0, a.fright - dt);
    const { run, walk } = ANIMALS[a.kind];
    const isScared = a.fright > 0;
    if (a.k >= 1) {
      a.wait -= dt;
      if (isScared || a.wait <= 0) {
        const isShut = (i) => taken.has(i);
        const from = a.threat ?? mate?.threat ?? a.last;
        const next = isScared && from ? wayOut(a, from, isShut) : isScared ? null : stroll(a, r, isShut);
        if (next !== null) {
          Object.assign(a, { from: a.i, i: next, k: 0 });
          taken.add(next);
        }
        a.wait = between(r, GRAZE);
      }
    }
    if (a.threat) a.last = { x: a.threat.x, y: a.threat.y };
    const [from, to] = [a.herd.land.at(a.from), a.herd.land.at(a.i)];
    let pace = 0;
    if (a.k < 1) {
      const way = Math.atan2(to[1] - from[1], to[0] - from[0]);
      const off = swing(a.face, way);
      a.face += Math.sign(off) * Math.min(Math.abs(off), (isScared ? TURN.run : TURN.walk) * dt);
      if (Math.abs(off) < FACING) {
        pace = isScared ? run : walk;
        a.k = Math.min(1, a.k + (pace * dt) / Math.hypot(to[0] - from[0], to[1] - from[1]));
        a.gone += pace * dt;
        if (a.k >= 1 && !isScared && r() < 0.5) a.wait = 0; // two or three steps at a time
      }
    }
    a.pace = pace;
    const isGrazing = a.k >= 1 && !isScared && a.wait > 0.6;
    a.down = Math.max(0, Math.min(1, a.down + (isGrazing ? dt : -4 * dt)));
  }
}
