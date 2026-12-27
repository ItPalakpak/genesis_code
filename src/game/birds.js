// The birds of a natural street: flocks that peck about on open ground, take off when someone comes near, circle and
// settle somewhere else; and a few big ones that only soar. Scenery on the street's live clock, like the herds
// (wildlife.js): not clickable, not saved. They keep over whatever stands below (solids.js skyAt), and go up and down
// only where nothing hangs over the ground, so none flies through a tree. No DOM.
import { W, NAMES, hs, rng } from './world.js';

const CLIMB = 5; // blocks a second, up or down
const SETTLED = [15, 45]; // seconds on the ground before a flock moves on by itself
const ALOFT = [7, 16]; // seconds it circles before it looks for a place to land
const LOW = 3.5; // blocks over the ground a flock flies at least
const ROUND = [2.5, 4]; // tiles from the middle a flock circles...
const SOAR = [3.5, 6]; // ...and a soaring bird
const HIGHEST = 16; // blocks: no circling over anything taller, the giant trees
const PERSON_NEAR = 3.2; // tiles they let a person come...
const BEAST_NEAR = 0.8; // ...and an animal
const FLOCK_LAND = 3; // tiles round its middle a flock lands on
const TURN = 3.5; // radians a second
const WING_ROOM = 0.32; // tiles from its middle that must be free to go up and down
const between = (r, [lo, hi]) => lo + r() * (hi - lo);
const some = (r, [lo, hi]) => lo + Math.floor(r() * (hi - lo + 1));
const oneOf = (r, list) => list[Math.floor(r() * list.length)];

// A bird as boxes, facing +z on its feet, like animals.js: `long` its body, `span` from wing tip to wing tip. The `wing`
// joint beats, the `leg` joint is drawn up in the air.
function bird({ long, span, thick, beak = 0.35, tail = 0.5 }) {
  const legs = thick * 0.55;
  const middle = legs + thick / 2;
  const reach = (span - thick) / 2;
  const parts = [
    { role: 'coat', size: [thick, thick, long], at: [0, middle, 0] },
    {
      role: 'head',
      size: [thick * 0.75, thick * 0.75, thick * 0.8],
      at: [0, middle + thick * 0.45, long / 2],
    },
    { role: 'beak', size: [thick * 0.25, thick * 0.22, thick * beak * 2], at: [0, middle + thick * 0.4, long / 2 + thick * 0.6] }, // prettier-ignore
    { role: 'wing', size: [thick * 0.8, 0.012, long * tail], at: [0, middle, -long / 2 - long * tail * 0.4] },
  ];
  for (const side of [-1, 1]) {
    const shoulder = [side * thick * 0.4, middle + thick * 0.25, 0];
    parts.push(
      { role: 'wing', size: [reach, 0.014, long * 0.55], at: [shoulder[0] + (side * reach) / 2, shoulder[1], 0], joint: 'wing', pivot: shoulder, side }, // prettier-ignore
      { role: 'beak', size: [0.01, legs, 0.01], at: [side * thick * 0.22, legs / 2, 0], joint: 'leg', pivot: [side * thick * 0.22, legs, 0], side }, // prettier-ignore
    );
  }
  return parts;
}

// `speed`: tiles a second; `beat`: wing beats a second (soaring birds hold theirs still).
const kind = (body, ways) => ({ parts: bird(body), span: body.span, ...ways });
export const BIRDS = {
  sparrow: kind({ long: 0.09, span: 0.24, thick: 0.05 }, { speed: 2.4, beat: 5, coat: '#a8764a', head: '#7a5232', wing: '#6b4a30', beak: '#e0b050' }), // prettier-ignore
  crow: kind({ long: 0.13, span: 0.38, thick: 0.065 }, { speed: 2.2, beat: 3, coat: '#2c2e36', head: '#2c2e36', wing: '#1f2128', beak: '#55585f' }), // prettier-ignore
  gull: kind({ long: 0.14, span: 0.46, thick: 0.065 }, { speed: 2.2, beat: 2.2, coat: '#f2f2ee', head: '#f7f7f4', wing: '#b4bcc6', beak: '#e8a030' }), // prettier-ignore
  parrot: kind({ long: 0.13, span: 0.36, thick: 0.06, tail: 0.9 }, { speed: 2.4, beat: 4, coat: '#d23a2a', head: '#d23a2a', wing: '#2e6fb5', beak: '#efe6cf' }), // prettier-ignore
  eagle: kind({ long: 0.22, span: 0.8, thick: 0.1 }, { speed: 1.7, beat: 0, coat: '#5b4030', head: '#efe9dc', wing: '#46301f', beak: '#e8b030' }), // prettier-ignore
  vulture: kind({ long: 0.2, span: 0.8, thick: 0.1 }, { speed: 1.4, beat: 0, coat: '#3a302c', head: '#c08a80', wing: '#2c2420', beak: '#cfc4a8' }), // prettier-ignore
};

// Who flies where: `flocks` [fewest, most] of the kinds in `flock`, and `soaring` birds of the kind `soar`.
const SKIES = {
  temperate: { flock: ['sparrow', 'crow'], flocks: [1, 2], soar: 'eagle', soaring: [0, 1] },
  desert: { flock: ['sparrow'], flocks: [0, 1], soar: 'vulture', soaring: [1, 3] },
  snowy: { flock: ['crow'], flocks: [0, 1], soar: 'eagle', soaring: [0, 1] },
  tropical: { flock: ['parrot'], flocks: [1, 2], soar: 'eagle', soaring: [0, 1] },
  alpine: { flock: ['crow'], flocks: [0, 1], soar: 'eagle', soaring: [1, 2] },
  beach: { flock: ['gull'], flocks: [1, 2], soar: 'gull', soaring: [1, 3] },
  volcanic: { flock: [], flocks: [0, 0], soar: 'vulture', soaring: [0, 2] },
  toxic: { flock: ['crow'], flocks: [0, 1], soar: 'vulture', soaring: [0, 1] },
  crystal: { flock: ['sparrow'], flocks: [0, 1], soar: 'eagle', soaring: [0, 1] },
};
export const skyOf = (biome) => SKIES[biome] ?? SKIES.temperate;

const tileAt = (x, y) => Math.floor(y) * W + Math.floor(x);
const swing = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function makeBirds({ g, seed, look }, solids) {
  const r = rng(hs(seed + ':birds'));
  const rows = g.length / W;
  // where one can stand and go straight up: open ground with nothing over it
  const isOpen = (i) => {
    const { n, label } = g[i];
    if (label === 'camp' || ![NAMES.grass, NAMES.sand, NAMES.road].includes(n)) return false;
    const [x, y] = [(i % W) + 0.5, Math.floor(i / W) + 0.5];
    return !solids.touches(x, y, solids.groundOf[i], Math.max(solids.skyAt(i), 3), false, WING_ROOM);
  };
  const inMap = (x, y) => x > 1 && y > 1 && x < W - 1 && y < rows - 1;
  const sky = { r, rows, solids, open: g.flatMap((_, i) => (inMap(i % W, Math.floor(i / W)) && isOpen(i) ? [i] : [])), flocks: [], birds: [] }; // prettier-ignore
  const { flock, flocks, soar, soaring } = skyOf(look.biome);
  const add = (name, count, isSoaring) => {
    const group = { kind: name, isSoaring, birds: [], left: 0, isUp: false };
    if (isSoaring) {
      if (!circle(sky, group, SOAR)) return;
    } else {
      const land = landing(sky, group, count, new Set());
      if (!land) return;
      group.land = land;
      group.left = between(r, SETTLED) * r();
    }
    group.isUp = isSoaring;
    for (let n = 0; n < count; n++) {
      const one = {
        flock: group,
        kind: name,
        turn: (n / count) * 2 * Math.PI + r(), // its place on the circle
        above: r() * 1.2, // blocks over the others
        phase: r() * 10,
        face: r() * 2 * Math.PI,
        isUp: isSoaring,
        moving: isSoaring,
        peck: 0, // how far its body tips to peck, 0…1
      };
      if (isSoaring) {
        const at = placeOnCircle(group, one);
        Object.assign(one, { ...at, h: group.height + one.above });
      } else {
        const i = group.land[n];
        Object.assign(one, { x: (i % W) + 0.5, y: Math.floor(i / W) + 0.5, h: solids.groundOf[i], tile: i });
      }
      group.birds.push(one);
      sky.birds.push(one);
    }
    sky.flocks.push(group);
  };
  for (let n = flock.length ? some(r, flocks) : 0; n > 0; n--) add(oneOf(r, flock), some(r, [3, 7]), false);
  const lone = some(r, soaring);
  if (lone) add(soar, lone, true);
  return sky;
}

// The highest a bird must fly on the way from a to b (or over one place).
function floorBetween({ solids }, a, b = a) {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2) + 1;
  let top = 0;
  for (let k = 0; k <= steps; k++)
    top = Math.max(
      top,
      solids.skyAt(tileAt(a.x + ((b.x - a.x) * k) / steps, a.y + ((b.y - a.y) * k) / steps)),
    );
  return top;
}

const placeOnCircle = ({ x, y, round }, { turn }) => ({
  x: x + Math.cos(turn) * round,
  y: y + Math.sin(turn) * round,
});

// Gives a flock somewhere to circle, near `from` if it can: its middle, how wide and how high. False when all is too tall.
function circle(sky, flock, sizes, from = null) {
  const { r, rows, solids } = sky;
  for (let tries = 0; tries < 30; tries++) {
    const round = between(r, sizes);
    const edge = round + 1;
    const anywhere = { x: edge + r() * (W - 2 * edge), y: edge + r() * (rows - 2 * edge) };
    const near =
      from && tries < 15 ? { x: from.x + (r() - 0.5) * 12, y: from.y + (r() - 0.5) * 12 } : anywhere;
    const x = Math.min(W - edge, Math.max(edge, near.x)),
      y = Math.min(rows - edge, Math.max(edge, near.y));
    let top = 0;
    for (let k = 0; k < 24; k++) {
      const at = placeOnCircle({ x, y, round }, { turn: (k / 24) * 2 * Math.PI });
      top = Math.max(top, floorBetween(sky, at, { x, y }));
    }
    const ground = solids.groundOf[tileAt(x, y)];
    if (top > ground + HIGHEST) continue;
    Object.assign(flock, {
      x,
      y,
      round,
      height: Math.max(top + 0.4, ground + LOW) + (flock.isSoaring ? 2 : 0),
    });
    return true;
  }
  return false;
}

// Open tiles close together for `count` birds to land on, clear of `shut` and the other flocks; null where there are none.
function landing({ r, open, flocks, birds }, flock, count, shut, isSafe = () => true) {
  const taken = new Set(shut);
  for (const other of flocks) if (other !== flock) for (const i of other.land ?? []) taken.add(i);
  for (const b of birds) if (!b.isUp && b.flock !== flock) taken.add(b.tile);
  for (let tries = 0; tries < 30 && open.length; tries++) {
    const middle = oneOf(r, open);
    const [mx, my] = [middle % W, Math.floor(middle / W)];
    const near = open.filter(
      (i) =>
        Math.max(Math.abs((i % W) - mx), Math.abs(Math.floor(i / W) - my)) <= FLOCK_LAND && !taken.has(i),
    );
    if (near.length < count || !isSafe({ x: mx + 0.5, y: my + 0.5 })) continue;
    return near
      .map((i) => [r(), i])
      .sort((a, b) => a[0] - b[0])
      .slice(0, count)
      .map(([, i]) => i);
  }
  return null;
}

const TICK = 0.1; // seconds: a longer wait (a slow frame) is flown in steps this long
// Moves every bird on by dt seconds. `people` and `beasts`: where people and animals are, [{ x, y }] in map tile units;
// `shut`: tiles taken by them.
export function stepBirds(sky, dt, people = [], beasts = [], shut = new Set()) {
  for (let left = dt; left > 1e-6; left -= TICK) step(sky, Math.min(TICK, left), people, beasts, shut);
}

function step(sky, dt, people, beasts, shut) {
  const { r } = sky;
  const isNear = (list, at, far) => list.some((p) => Math.hypot(p.x - at.x, p.y - at.y) < far);
  const isScary = (at) => isNear(people, at, PERSON_NEAR) || isNear(beasts, at, BEAST_NEAR);
  for (const flock of sky.flocks) {
    flock.left -= dt;
    if (flock.isSoaring) continue;
    if (!flock.isUp) {
      if (flock.left > 0 && !flock.birds.some(isScary)) continue;
      if (!circle(sky, flock, ROUND, flock.birds[0])) continue;
      Object.assign(flock, { isUp: true, land: null, left: between(r, ALOFT) });
      flock.birds.forEach((b) => (b.pause = r() * 0.5)); // not all in the same moment
    } else if (flock.land) {
      const isTaken = (i) => shut.has(i) || isScary({ x: (i % W) + 0.5, y: Math.floor(i / W) + 0.5 });
      if (flock.birds.every((b) => !b.isUp)) Object.assign(flock, { isUp: false, left: between(r, SETTLED) });
      else if (flock.land.some(isTaken)) Object.assign(flock, { land: null, left: 1 }); // somebody is there now
    } else if (flock.left <= 0) {
      const land = landing(
        sky,
        flock,
        flock.birds.length,
        shut,
        (at) => !isNear(people, at, PERSON_NEAR + 3),
      );
      if (land) flock.land = land;
      else flock.left = 3;
    }
  }
  for (const b of sky.birds) move(sky, b, dt);
}

function move(sky, b, dt) {
  const { solids } = sky;
  const { flock } = b;
  const { speed } = BIRDS[b.kind];
  b.phase += dt;
  if (!b.isUp) {
    if (flock.isUp && !flock.land) {
      b.pause -= dt;
      if (b.pause <= 0) b.isUp = true;
    }
    b.moving = false;
    b.peck =
      Math.max(0, Math.sin(b.phase * 2.2)) > 0.6
        ? Math.min(1, b.peck + dt * 8)
        : Math.max(0, b.peck - dt * 8);
    return;
  }
  b.peck = 0;
  const goal = flock.land?.[flock.birds.indexOf(b)];
  let to;
  if (goal !== undefined) to = { x: (goal % W) + 0.5, y: Math.floor(goal / W) + 0.5 };
  else {
    b.turn += (speed / flock.round) * dt;
    to = placeOnCircle(flock, b);
  }
  const far = Math.hypot(to.x - b.x, to.y - b.y);
  const isOver = goal !== undefined && far < 0.02;
  if (isOver) {
    // straight down onto its tile
    const ground = solids.groundOf[goal];
    b.h = Math.max(ground, b.h - CLIMB * dt);
    b.moving = true;
    if (b.h <= ground) Object.assign(b, { isUp: false, tile: goal, moving: false });
    return;
  }
  // over all that is on the way there, and never lower than what is just ahead
  const wanted = Math.max(floorBetween(sky, b, to) + 0.3, flock.height + b.above);
  b.h += Math.sign(wanted - b.h) * Math.min(Math.abs(wanted - b.h), CLIMB * dt);
  const go = Math.min(far, speed * (far > 1.5 ? 1.35 : 1) * dt);
  const next = { x: b.x + ((to.x - b.x) / far) * go, y: b.y + ((to.y - b.y) / far) * go };
  if (b.h >= floorBetween(sky, b, next)) Object.assign(b, next); // else up first
  b.moving = true;
  const way = Math.atan2(to.y - b.y, to.x - b.x);
  const off = goal === undefined && far < 0.3 ? swing(b.face, b.turn + Math.PI / 2) : swing(b.face, way);
  b.face += Math.sign(off) * Math.min(Math.abs(off), TURN * dt);
}
