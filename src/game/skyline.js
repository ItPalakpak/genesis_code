// The skyline round a street: the great works out past the drawn streets, to the horizon, each at the civilization
// level that could build it (game/civilization.js), all by the rules real builders keep to.
//   - A city's towers, from supertalls as tall as today's tallest (Type 0) to kilometre-high megatalls (Type I),
//     arcology mountains (Type II) and hive towers up to 10 km (Type III and up), among a district of high-rises. How
//     tall each may be for its foot (`SLENDER`) and what form carries that height follow how tall buildings are really
//     built: setbacks, twists and bundled tubes to calm the wind, a buttressed core for the supertalls, and past a
//     couple of kilometres only broad, stepped, mountain-like masses (as in the proposals for 4 km and 10 km towers).
//   - A high-speed railway across the land: level enough for its trains (`GRADE`), so it goes through the hills in
//     tunnels and over the valleys on viaducts as tall as the highest real ones, with an arch under the tallest spans;
//     bullet trains on it (Type 0), maglevs from Type I.
//   - On the sea: an island city on reclaimed land (Type I), a cruise ship (Type 0) as big as a city later on, and a
//     floating train skimming the water (Type I).
//   - In the sky: an airliner as big as a mountain (Type II, smaller at Type I), trains that fly (Type II), a golden
//     citadel on a floating rock (Type III), and the planet's orbital ring as a band across the sky (Type II).
//   - Any planet, civilized or not, may have a world tree kilometres tall.
// Pure data from the street's seed and the ground round it (mountains.js horizonGround); nothing is saved.
// Units: blocks (3 m), x east and z south from the street's middle, y up (flat land at LAND_Y). Each landmark's
// `parts` are shapes in its own frame (its foot at 0); ui/three/skyline.js draws them, and moves the `movers` on the clock.
import { hs, rng, W, H } from './world.js';
import { FAR_STREETS } from './farLand.js';
import { LAND_Y } from './mountains.js';

export const METRE = 1 / 3; // blocks
const REACH = 1500; // blocks from the street's middle: the horizon's terrain ends at 1600
const OUTSIDE = { x: (FAR_STREETS.x + 0.5) * W + 20, z: (FAR_STREETS.y + 0.5) * H + 20 }; // past the far land
const WATER = 1; // the sea's surface
const RING_TILT = 0.2; // radians from upright: the orbital ring seen from the ground, arching over the sky

// How many times as tall as its foot is wide each form may stand (the whole height, spire and all). Real supertalls
// stand 6 to 9 times as tall as wide at the foot; a TV tower's shaft on its splayed legs more; a building kilometres
// high only as a broad, stepped mass.
export const SLENDER = {
  setback: 7,
  twisting: 8,
  bundled: 6,
  diagrid: 7,
  needle: 10,
  buttressed: 7,
  megaframe: 6,
  cone: 1.6,
  hive: 2.6,
};
// Which forms can carry a height (metres): the tallest a form is built to.
const FORM_LIMIT = [
  { most: 700, forms: ['setback', 'twisting', 'bundled', 'diagrid', 'needle', 'buttressed'] },
  { most: 1700, forms: ['buttressed', 'megaframe'] },
  { most: 3500, forms: ['cone', 'megaframe'] },
  { most: Infinity, forms: ['hive', 'cone'] },
];
export const formsFor = (metres) => FORM_LIMIT.find((f) => metres <= f.most).forms;
// The tallest tower each level builds, in metres: the tallest real ones stand 830 m (Type 0 reaches a little past),
// the tallest proposals 1.6 km, 4 km and 10 km.
export const TALLEST = [1000, 1700, 3200, 6000, 10000, 10000];
const SHORTEST = [200, 300, 500, 800, 1000, 1000];
// How steep a railway may climb: high-speed lines 2.5% at most, maglevs 4%.
export const GRADE = { rail: 0.025, maglev: 0.04 };
const SPEED = { rail: 28, maglev: 55, flying: 45, sea: 35 }; // blocks a second (300, 600, 490, 380 km/h)

const pick = (r, list) => list[Math.floor(r() * list.length)];
const lerp = (a, b, t) => a + (b - a) * t;

// Shapes (in a landmark's own frame, blocks): box {w, h, d} standing on y, turned `ry` about the upright; cyl (and cone:
// r1 = 0) {r0, r1, h, sides} standing on y; ball {r, sy}; torus {R, r, rx}; beam between two points {from, to, r};
// hull {l, w, h} a ship's hull, its bow toward +x. `part` says what it is made of (ui/three/skyline.js PARTS), `c` an own colour.
const box = (x, y, z, w, h, d, part, ry = 0) => ({ s: 'box', x, y, z, w, h, d, part, ry });
const cyl = (x, y, z, r0, r1, h, part, sides = 16, ry = 0) => ({
  s: 'cyl',
  x,
  y,
  z,
  r0,
  r1,
  h,
  part,
  sides,
  ry,
});
const ball = (x, y, z, r, part, sy = 1) => ({ s: 'ball', x, y, z, r, part, sy });
const beam = (from, to, r, part, sides = 6) => ({ s: 'beam', from, to, r, part, sides });
const torus = (x, y, z, R, r, part, rx = Math.PI / 2) => ({ s: 'torus', x, y, z, R, r, part, rx });

// ---- towers -------------------------------------------------------------------------------------------------------

// One tall building, `metres` high: its form, its foot, its parts. The foot is as wide as its form needs.
export function designTower(r, metres, form = pick(r, formsFor(metres))) {
  const height = metres * METRE;
  const foot = height / SLENDER[form];
  const parts = TOWER[form](r, height, foot);
  return { form, height, foot, parts };
}

const TOWER = {
  // Stages stepping in on the way up, each belted with steel, a spire on the last.
  setback(r, height, foot) {
    const stages = 4 + Math.floor(r() * 4);
    const spire = height * 0.08;
    const body = height - spire;
    const weights = Array.from({ length: stages }, (_, i) => stages + 1 - i); // lower stages the tallest
    const sum = weights.reduce((a, w) => a + w, 0);
    const parts = [];
    let y = 0;
    for (let i = 0; i < stages; i++) {
      const w = foot * (1 - (0.55 * i) / stages);
      const h = (body * weights[i]) / sum;
      parts.push(box(0, y, 0, w, h, w, 'glass'), box(0, y + h - 1, 0, w + 0.6, 1, w + 0.6, 'steel'));
      y += h;
    }
    parts.push(cyl(0, y, 0, foot * 0.06, 0.2, spire, 'steel', 8));
    return parts;
  },
  // Floor plates turning a little each storey group: the wind finds no face to set it swaying.
  twisting(r, height, foot) {
    const slabs = 30;
    const turn = ((r() < 0.5 ? -1 : 1) * Math.PI) / 2 / slabs;
    const parts = [];
    for (let i = 0; i < slabs; i++) {
      const w = foot * (1 - 0.25 * (i / slabs));
      parts.push(box(0, (height * 0.96 * i) / slabs, 0, w, (height * 0.96) / slabs, w, 'glass', turn * i));
    }
    parts.push(cyl(0, height * 0.96, 0, foot * 0.1, 0.2, height * 0.04, 'steel', 8));
    return parts;
  },
  // A bundle of square tubes braced on one another, ending at different heights.
  bundled(r, height, foot) {
    const cell = foot / 3;
    const tall = [1, 0.92, 0.8, 0.7, 0.62, 0.55, 0.48, 0.42, 0.36].map((k) => k * height * 0.94);
    const order = [4, 1, 3, 5, 7, 0, 2, 6, 8]; // the middle tallest, the corners lowest
    const parts = [];
    for (let k = 0; k < 9; k++) {
      const [i, j] = [(order[k] % 3) - 1, Math.floor(order[k] / 3) - 1];
      parts.push(box(i * cell, 0, j * cell, cell, tall[k], cell, pick(r, ['glass', 'dark'])));
    }
    for (const dx of [-cell * 0.25, cell * 0.25])
      parts.push(cyl(dx, tall[0], 0, 0.4, 0.15, height * 0.06, 'steel', 6));
    return parts;
  },
  // A round tower in a steel diagrid, narrowing as it rises, a cone on top.
  diagrid(r, height, foot) {
    const body = height * 0.9;
    const parts = [cyl(0, 0, 0, foot / 2, foot * 0.32, body, 'glass', 24)];
    for (let k = 1; k < 10; k++) {
      const t = k / 10;
      parts.push(torus(0, body * t, 0, lerp(foot / 2, foot * 0.32, t) + 0.15, 0.35, 'steel'));
    }
    parts.push(cyl(0, body, 0, foot * 0.32, 0, height - body, 'glass', 24));
    return parts;
  },
  // An observation and broadcast tower: a tapering shaft on three splayed legs, the deck up high, the mast on top.
  needle(r, height, foot) {
    const legTop = height * 0.18;
    const parts = [];
    for (let k = 0; k < 3; k++) {
      const a = (k * 2 * Math.PI) / 3;
      parts.push(
        beam(
          [Math.cos(a) * foot * 0.5, 0, Math.sin(a) * foot * 0.5],
          [0, legTop, 0],
          foot * 0.05,
          'concrete',
        ),
      );
    }
    const shaftTop = height * 0.82;
    parts.push(cyl(0, 0, 0, foot * 0.14, foot * 0.06, shaftTop, 'concrete', 16));
    parts.push(cyl(0, height * 0.6, 0, foot * 0.18, foot * 0.3, height * 0.03, 'glass', 24));
    parts.push(cyl(0, height * 0.63, 0, foot * 0.3, foot * 0.2, height * 0.03, 'glass', 24));
    parts.push(ball(0, height * 0.75, 0, foot * 0.12, 'glass'));
    parts.push(cyl(0, shaftTop, 0, foot * 0.04, 0.1, height - shaftTop, 'steel', 6));
    return parts;
  },
  // A core with three wings round it, each wing stepping back in turn as it rises (a spiral of setbacks), so the
  // wings brace the core against the wind from every side; a long spire from the top of the core.
  buttressed(r, height, foot) {
    const spire = height * 0.2;
    const body = height - spire;
    const core = foot * 0.13;
    const parts = [cyl(0, 0, 0, core, core * 0.7, body, 'glass', 6)];
    const tiers = 9;
    const rise = (body * 0.9) / tiers;
    for (let w = 0; w < 3; w++) {
      const a = (w * 2 * Math.PI) / 3;
      for (let t = 0; t < tiers; t++) {
        // each wing steps back a third of a tier after the one before it
        const [y0, y1] = [t ? (t + w / 3) * rise : 0, (t + 1 + w / 3) * rise];
        const long = (foot / 2) * (1 - (t + w / 3) / (tiers + 1));
        parts.push(
          box(Math.cos(a) * long * 0.5, y0, Math.sin(a) * long * 0.5, long, y1 - y0, foot * 0.2, 'glass', -a),
        );
      }
    }
    parts.push(cyl(0, body, 0, core * 0.7, 0.2, spire, 'steel', 6));
    return parts;
  },
  // A tapering square of storeys held by four mega columns at the corners and steel outrigger belts every stage.
  megaframe(r, height, foot) {
    const stages = 7;
    const parts = [];
    for (let i = 0; i < stages; i++) {
      const [a, b] = [i / stages, (i + 1) / stages];
      const [w0, w1] = [foot * (1 - 0.6 * a), foot * (1 - 0.6 * b)];
      const y = height * 0.95 * a;
      const h = height * 0.95 * (b - a);
      parts.push(cyl(0, y, 0, w0 * Math.SQRT1_2, w1 * Math.SQRT1_2, h, 'glass', 4, Math.PI / 4));
      parts.push(
        cyl(0, y + h - 2, 0, w1 * Math.SQRT1_2 + 0.8, w1 * Math.SQRT1_2 + 0.8, 2, 'steel', 4, Math.PI / 4),
      );
    }
    for (const [i, j] of [[-1, -1], [-1, 1], [1, -1], [1, 1]])
      parts.push(beam([(i * foot) / 2, 0, (j * foot) / 2], [(i * foot * 0.2) / 2, height * 0.95, (j * foot * 0.2) / 2], foot * 0.03, 'concrete', 6)); // prettier-ignore
    parts.push(cyl(0, height * 0.95, 0, foot * 0.05, 0.2, height * 0.05, 'steel', 6));
    return parts;
  },
  // An arcology mountain: a city in stepped rings rising to a point, each ring a terrace of homes and gardens.
  cone(r, height, foot) {
    const tiers = 12;
    const parts = [];
    for (let i = 0; i < tiers; i++) {
      const [a, b] = [i / tiers, (i + 1) / tiers];
      const [r0, r1] = [(foot / 2) * (1 - a * 0.95), (foot / 2) * (1 - b * 0.95)];
      const y = height * 0.92 * a;
      const h = height * 0.92 * (b - a);
      parts.push(cyl(0, y, 0, r0, r1 * 1.02, h, i % 2 ? 'glass' : 'concrete', 32));
      parts.push(torus(0, y + h, 0, r1 * 1.02, Math.max(1, h * 0.04), 'leaf'));
    }
    parts.push(cyl(0, height * 0.92, 0, foot * 0.025, 0.3, height * 0.08, 'steel', 8));
    return parts;
  },
  // A hive tower: stacked modules, each a city of its own on a lattice, narrowing on the way up, splayed legs at the foot.
  hive(r, height, foot) {
    const modules = 8;
    const parts = [];
    const legs = height * 0.08;
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2;
      parts.push(beam([Math.cos(a) * foot * 0.5, 0, Math.sin(a) * foot * 0.5], [Math.cos(a) * foot * 0.2, legs, Math.sin(a) * foot * 0.2], foot * 0.04, 'steel', 8)); // prettier-ignore
    }
    let y = legs;
    const each = (height * 0.93 - legs) / modules;
    for (let i = 0; i < modules; i++) {
      const rad = (foot / 2) * (0.62 - 0.5 * (i / modules));
      parts.push(cyl(0, y, 0, rad * 0.55, rad, each * 0.35, 'steel', 8));
      parts.push(cyl(0, y + each * 0.35, 0, rad, rad * 0.9, each * 0.45, 'glass', 8));
      parts.push(cyl(0, y + each * 0.8, 0, rad * 0.9, rad * 0.5, each * 0.2, 'concrete', 8));
      y += each;
    }
    parts.push(cyl(0, y, 0, foot * 0.04, 0.3, height - y, 'steel', 8));
    return parts;
  },
};

// ---- the ground out there -----------------------------------------------------------------------------------------

const outsideFar = (x, z, rad) => Math.abs(x) - rad > OUTSIDE.x || Math.abs(z) - rad > OUTSIDE.z;
const round8 = (x, z, rad) =>
  Array.from({ length: 8 }, (_, k) => [
    x + Math.cos((k * Math.PI) / 4) * rad,
    z + Math.sin((k * Math.PI) / 4) * rad,
  ]);

// A spot for something `rad` wide on level land ('land'), or on open sea ('sea'), clear of the far land, of what is
// already placed (`taken`) and of the sky islands' shadows (`avoid`). { x, z, y } or null.
function findSpot(
  r,
  ground,
  rad,
  want,
  taken,
  avoid,
  { near = null, spread = 0, tries = 90, reach = REACH, clear = rad } = {},
) {
  for (let t = 0; t < tries; t++) {
    let x, z;
    if (near) {
      const a = r() * 2 * Math.PI,
        d = r() * spread;
      [x, z] = [near.x + Math.cos(a) * d, near.z + Math.sin(a) * d];
    } else {
      const a = r() * 2 * Math.PI;
      const lo = Math.hypot(OUTSIDE.x, OUTSIDE.z) * 0.75 + rad;
      if (lo > reach - rad) return null;
      const d = lo + r() * (reach - rad - lo);
      [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
    }
    if (Math.hypot(x, z) + rad > reach || !outsideFar(x, z, rad)) continue;
    const spots = [[x, z], ...round8(x, z, rad * 0.9), ...round8(x, z, rad * 0.45)];
    const ok =
      want === 'air'
        ? true
        : want === 'sea'
          ? spots.every(([u, v]) => ground.isSea(u, v))
          : spots.every(([u, v]) => !ground.isSea(u, v) && ground.height(u, v) < LAND_Y + 10);
    if (!ok) continue;
    if (taken.some((o) => Math.hypot(o.x - x, o.z - z) < o.rad + clear + 20)) continue;
    if (avoid.some((o) => Math.hypot(o.x - x, o.z - z) < o.reach + clear)) continue;
    const y = want !== 'land' ? WATER : Math.max(...spots.map(([u, v]) => ground.height(u, v)));
    return { x, z, y };
  }
  return null;
}

// ---- the railway --------------------------------------------------------------------------------------------------

const STEP = 10; // blocks between the railway's survey points
const TUNNEL_UNDER = 10; // blocks of ground over the rails at least, or it is a cutting
const CLEAR_SEA = 12; // blocks of air over the sea under a bridge, for ships (36 m)
const SPAN = { low: 2, high: 4 }; // survey steps between piers: 20 blocks (60 m), 40 on tall piers
const TALL_PIER = 40; // blocks (120 m)

// The railway's line: a straight run across the land past the far streets, surveyed every STEP blocks, its level
// eased to the grade its trains can climb. Each point { x, z, ground, y, kind: 'tunnel' | 'bridge' | 'track' }.
export function railway(r, ground, grade) {
  let best = null;
  for (let t = 0; t < 30; t++) {
    const a = r() * 2 * Math.PI;
    const d = 620 + r() * 380;
    const [nx, nz] = [Math.cos(a), Math.sin(a)];
    const half = Math.sqrt(REACH * REACH - d * d);
    const points = [];
    for (let s = -half; s <= half; s += STEP) {
      const [x, z] = [nx * d - nz * s, nz * d + nx * s];
      points.push({ x, z, sea: ground.isSea(x, z), ground: ground.height(x, z) });
    }
    if (points.some((p) => !outsideFar(p.x, p.z, 8))) continue;
    if (points.filter((p) => p.sea).length > points.length * 0.6) continue; // mostly sea: no railway here
    // of the ways across, the one through the hills: where a railway is worth its tunnels and viaducts
    const land = points.filter((p) => !p.sea).map((p) => p.ground);
    const relief = Math.max(...land) - Math.min(...land);
    if (!best || relief > best.relief) best = { points, relief };
  }
  return best && { points: levelLine(best.points, grade, grade >= GRADE.maglev ? 6 : 1), grade };
}

// The rails' level: the ground smoothed over 3 km (a fast line keeps to its level and tunnels or bridges the rest),
// `lift` over it (a maglev's guideway runs on piers all the way), at least clear of the sea, held to the grade both ways.
export function levelLine(points, grade, lift = 1) {
  const n = points.length;
  const base = points.map((p) => (p.sea ? WATER + CLEAR_SEA : p.ground + lift));
  const reach = 50;
  const level = base.map((_, i) => {
    let sum = 0,
      count = 0;
    for (let k = Math.max(0, i - reach); k <= Math.min(n - 1, i + reach); k++)
      [sum, count] = [sum + base[k], count + 1];
    return Math.max(sum / count, points[i].sea ? WATER + CLEAR_SEA : LAND_Y + lift);
  });
  const most = grade * STEP;
  // the least each point may be (clear of the sea), raised so that a line at the grade can keep to it everywhere
  const floor = points.map((p) => (p.sea ? WATER + CLEAR_SEA : -Infinity));
  for (let i = 1; i < n; i++) floor[i] = Math.max(floor[i], floor[i - 1] - most);
  for (let i = n - 2; i >= 0; i--) floor[i] = Math.max(floor[i], floor[i + 1] - most);
  const held = (v, next) => Math.min(Math.max(v, next - most), next + most);
  for (let i = 0; i < n; i++) level[i] = Math.max(level[i], floor[i]);
  for (let i = 1; i < n; i++) level[i] = Math.max(floor[i], held(level[i], level[i - 1]));
  for (let i = n - 2; i >= 0; i--) level[i] = Math.max(floor[i], held(level[i], level[i + 1]));
  const out = points.map((p, i) => {
    const y = level[i];
    const kind = p.sea || y - p.ground > 4 ? 'bridge' : p.ground - y > TUNNEL_UNDER ? 'tunnel' : 'track';
    return { ...p, y, kind };
  });
  // short tunnels become cuttings, short bridges embankments
  const runs = (kind, least, into) => {
    for (let i = 0; i < n;) {
      let j = i;
      while (j < n && out[j].kind === out[i].kind) j++;
      if (out[i].kind === kind && j - i < least && i > 0 && j < n)
        for (let k = i; k < j; k++) out[k].kind = into;
      i = j;
    }
  };
  runs('tunnel', 4, 'track');
  runs('bridge', 2, 'track');
  return out;
}

// What the railway is built of: decks on piers (taller piers wider and further apart), an arch under the deepest
// valley's deck, portals where it enters the hills, low track on the level. Each part placed in the street's frame.
export function railwayParts(line) {
  const { points } = line;
  const parts = [];
  const deckW = 4.4; // two tracks, 13 m
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    if (a.kind === 'tunnel' && b.kind === 'tunnel') continue;
    const [mx, mz, my] = [(a.x + b.x) / 2, (a.z + b.z) / 2, (a.y + b.y) / 2];
    const len = Math.hypot(b.x - a.x, b.z - a.z, b.y - a.y);
    const ry = -Math.atan2(b.z - a.z, b.x - a.x);
    const deck = a.kind === 'bridge' || b.kind === 'bridge';
    parts.push(
      box(
        mx,
        my - (deck ? 1.2 : 0.6),
        mz,
        len + 0.2,
        deck ? 1.2 : 0.6,
        deckW,
        deck ? 'concrete' : 'stone',
        ry,
      ),
    );
    if (deck) {
      for (const side of [-1, 1]) {
        const off = (side * deckW) / 2;
        parts.push(
          box(mx - Math.sin(ry) * off, my, mz - Math.cos(ry) * off, len + 0.2, 0.4, 0.2, 'steel', ry),
        );
      }
    }
  }
  // the bridges: runs of bridge points
  for (let i = 0; i < points.length;) {
    let j = i;
    while (j < points.length && points[j].kind === points[i].kind) j++;
    if (points[i].kind === 'bridge') parts.push(...bridgeParts(points.slice(i, j)));
    if (points[i].kind === 'tunnel') {
      if (i > 0) parts.push(...portal(points[i - 1], points[i]));
      if (j < points.length) parts.push(...portal(points[j], points[j - 1]));
    }
    i = j;
  }
  return parts;
}

// Piers down to the ground (or the seabed), and over a deep valley a concrete arch carrying them.
function bridgeParts(run) {
  const parts = [];
  const tallest = Math.max(...run.map((p) => p.y - p.ground));
  let arch = null;
  if (tallest > 60 && !run.some((p) => p.sea)) {
    // the arch springs from the valley's sides, where the piers are a third of the deepest, its crown under the deck
    const deep = run.map((p) => p.y - p.ground > tallest / 3);
    const [s0, s1] = [deep.indexOf(true), deep.lastIndexOf(true)];
    if (s1 - s0 >= 4) arch = { s0, s1, a: run[s0], b: run[s1], crown: Math.min(...run.map((p) => p.y)) - 3 };
  }
  const archAt = (k) => {
    if (!arch || k < arch.s0 || k > arch.s1) return null;
    const t = (k - arch.s0) / (arch.s1 - arch.s0);
    const spring = lerp(arch.a.ground, arch.b.ground, t);
    return spring + (arch.crown - spring) * (1 - (2 * t - 1) ** 2);
  };
  if (arch) {
    for (let k = arch.s0; k < arch.s1; k++) {
      const [p, q] = [run[k], run[k + 1]];
      parts.push(beam([p.x, archAt(k), p.z], [q.x, archAt(k + 1), q.z], 2.4, 'concrete', 8));
    }
  }
  for (let k = 0; k < run.length; k++) {
    const p = run[k];
    const high = p.y - 1.2 - p.ground;
    const every = high > TALL_PIER ? SPAN.high : SPAN.low;
    if (k % every) continue;
    const foot = archAt(k) ?? (p.sea ? 0 : p.ground - 1);
    const tall = p.y - 1.2 - foot;
    if (tall < 1) continue;
    const w = 1.6 + tall * (arch && archAt(k) !== null ? 0.01 : 0.045); // tall piers taper from a broad foot
    parts.push(cyl(p.x, foot, p.z, w, Math.max(1.2, w * 0.55), tall, 'concrete', 4, Math.PI / 4));
  }
  return parts;
}

// A tunnel's mouth at `at`, looking back to `from` (the open line): a concrete headwall round a dark arch.
function portal(from, at) {
  const ry = -Math.atan2(at.z - from.z, at.x - from.x);
  return [
    box(at.x, at.y - 1.5, at.z, 2, 9, 11, 'concrete', ry),
    box(at.x - Math.cos(ry) * 1.05, at.y - 1.2, at.z + Math.sin(ry) * 1.05, 0.2, 6, 6, 'dark', ry),
  ];
}

// ---- vehicles -----------------------------------------------------------------------------------------------------

// A train of `cars` along +x, its middle at 0, standing on y = 0: a nose at each end. `flying`/`sea`: lit underneath.
export function trainParts(cars, { long = 8.3, wide = 1.15, high = 1.3, part = 'white', glow = false } = {}) {
  const parts = [];
  const total = cars * long;
  for (let k = 0; k < cars; k++) {
    const x = -total / 2 + (k + 0.5) * long;
    const end = k === 0 ? -1 : k === cars - 1 ? 1 : 0;
    const body = end ? long * 0.55 : long - 0.2;
    parts.push(box(x - (end * (long - body)) / 2, 0.3, 0, body, high, wide, part));
    parts.push(
      box(
        x - (end * (long - body)) / 2,
        0.3 + high * 0.55,
        0,
        body + 0.02,
        high * 0.22,
        wide + 0.02,
        'glass',
      ),
    );
    if (end) parts.push({ s: 'nose', x: x + (end * long * 0.275), y: 0.3, z: 0, l: long * 0.45, w: wide, h: high, dir: end, part }); // prettier-ignore
    if (glow) parts.push(box(x, 0, 0, long - 0.4, 0.25, wide * 0.8, 'glow'));
  }
  return { parts, length: total };
}

// A cruise ship `long` blocks along +x, its waterline at 0: hull, decks stepping in, funnels; a city of towers on the
// biggest, with a park amidships.
export function shipParts(r, long) {
  const beamW = long * 0.13;
  const free = beamW * 0.35;
  const parts = [{ s: 'hull', x: 0, y: -free * 0.6, z: 0, l: long, w: beamW, h: free * 1.6, part: 'hull' }];
  const decks = Math.max(4, Math.min(14, Math.round(long / 25)));
  for (let k = 0; k < decks; k++) {
    const l = long * (0.78 - k * 0.025);
    const w = beamW * (0.96 - k * 0.02);
    parts.push(box(-long * 0.04, free + k, 0, l, 1, w, k % 3 === 2 ? 'glass' : 'white'));
  }
  const top = free + decks;
  const funnels = long > 200 ? 3 : 2;
  for (let k = 0; k < funnels; k++)
    parts.push(cyl(-long * 0.2 + k * long * 0.08, top, 0, beamW * 0.08, beamW * 0.07, beamW * 0.3, pick(r, ['red', 'dark', 'white']), 12)); // prettier-ignore
  if (long > 200) {
    // a city at sea: towers fore and aft, a park between them
    const towers = Math.round(long / 60);
    for (let k = 0; k < towers; k++) {
      const x = -long * 0.35 + (k * long * 0.7) / Math.max(1, towers - 1);
      if (Math.abs(x + long * 0.12) < long * 0.12) continue;
      const w = beamW * (0.2 + r() * 0.15);
      parts.push(
        box(x, top, (r() - 0.5) * beamW * 0.4, w, w * (2 + r() * 3), w, pick(r, ['glass', 'white'])),
      );
    }
    parts.push(box(-long * 0.12, top, 0, long * 0.18, 0.4, beamW * 0.7, 'leaf'));
  }
  return { parts, length: long, beam: beamW };
}

// An airliner `span` blocks from wingtip to wingtip, its nose toward +x: fuselage, swept wings with engines, tail.
export function planeParts(span) {
  const long = span * 0.9;
  const rad = span * 0.045;
  const parts = [
    beam([-long * 0.4, 0, 0], [long * 0.4, 0, 0], rad, 'white', 16),
    {
      s: 'nose',
      x: long * 0.45,
      y: -rad,
      z: 0,
      l: long * 0.1,
      w: rad * 2,
      h: rad * 2,
      dir: 1,
      part: 'white',
    },
    beam([-long * 0.4, 0, 0], [-long * 0.5, rad * 0.6, 0], rad * 0.5, 'white', 12),
    box(long * 0.05, rad * 0.1, 0, long * 0.88, rad * 0.25, rad * 0.35, 'glass'), // the window rows, lit at night
  ];
  const sweep = 0.5; // radians
  for (const side of [-1, 1]) {
    const half = span / 2;
    const [cx, cz] = [-Math.sin(sweep) * half * 0.5, side * Math.cos(sweep) * half * 0.5];
    parts.push(box(cx, -rad * 0.3, cz, span * 0.16, rad * 0.25, half, 'white', side * sweep));
    const engines = span > 300 ? 4 : 2;
    for (let e = 1; e <= engines; e++) {
      const t = e / (engines + 1);
      parts.push(beam([-Math.sin(sweep) * half * t + rad * 1.2, -rad * 0.9, side * Math.cos(sweep) * half * t], [-Math.sin(sweep) * half * t - rad * 1.4, -rad * 0.9, side * Math.cos(sweep) * half * t], rad * 0.32, 'steel', 12)); // prettier-ignore
    }
    parts.push(
      box(
        -long * 0.46,
        rad * 0.5,
        side * span * 0.09,
        span * 0.07,
        rad * 0.15,
        span * 0.18,
        'white',
        side * sweep,
      ),
    );
  }
  parts.push(box(-long * 0.45, rad * 0.5, 0, span * 0.1, span * 0.14, rad * 0.15, 'white'));
  return { parts, length: long };
}

// ---- the sky and the trees --------------------------------------------------------------------------------------

// A world tree `height` blocks tall: roots spread on the ground, a trunk flaring at its foot, great boughs each with its
// own crown, one crown over all. `leaf` and `bark` are colours.
export function worldTreeParts(r, height, leaf, bark) {
  const trunk = height * 0.045;
  const parts = [cyl(0, -2, 0, trunk * 1.9, trunk, height * 0.12, 'bark', 14), cyl(0, height * 0.1, 0, trunk, trunk * 0.55, height * 0.55, 'bark', 14)]; // prettier-ignore
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * 2 * Math.PI + r() * 0.4;
    const long = height * (0.14 + r() * 0.08);
    parts.push(
      beam([0, height * 0.02, 0], [Math.cos(a) * long, -3, Math.sin(a) * long], trunk * 0.35, 'bark', 8),
    );
  }
  const boughs = 6 + Math.floor(r() * 3);
  for (let k = 0; k < boughs; k++) {
    const a = (k / boughs) * 2 * Math.PI + r() * 0.5;
    const from = height * (0.35 + r() * 0.25);
    const out = height * (0.28 + r() * 0.16);
    const up = height * (0.12 + r() * 0.15);
    const end = [Math.cos(a) * out, from + up, Math.sin(a) * out];
    parts.push(beam([0, from, 0], end, trunk * 0.35, 'bark', 8));
    parts.push({
      ...ball(end[0], end[1] + height * 0.03, end[2], height * (0.13 + r() * 0.06), 'leaf', 0.7),
      c: leaf,
    });
  }
  parts.push({ ...ball(0, height * 0.78, 0, height * 0.24, 'leaf', 0.75), c: leaf });
  for (const p of parts) if (p.part === 'bark') p.c = bark;
  return { parts, spread: height * 0.6, roots: height * 0.22 };
}

// A citadel on a floating rock: the rock a cone upside down, terraces on top, golden spires and domes round the tallest.
export function citadelParts(r, rad) {
  const parts = [
    cyl(0, -rad * 1.2, 0, 0, rad, rad * 1.2, 'rock', 12),
    cyl(0, 0, 0, rad, rad * 0.96, rad * 0.06, 'stone', 32),
  ];
  let y = rad * 0.06;
  for (let k = 0; k < 3; k++) {
    const tier = rad * (0.75 - k * 0.2);
    parts.push(cyl(0, y, 0, tier, tier * 0.97, rad * 0.08, k ? 'gold' : 'stone', 32));
    y += rad * 0.08;
  }
  parts.push(cyl(0, y, 0, rad * 0.1, 0, rad * 1.6, 'gold', 8));
  const spires = 10 + Math.floor(r() * 6);
  for (let k = 0; k < spires; k++) {
    const a = (k / spires) * 2 * Math.PI;
    const d = rad * (0.35 + 0.35 * (k % 2));
    const tall = rad * (0.35 + r() * 0.5);
    parts.push(cyl(Math.cos(a) * d, rad * 0.1, Math.sin(a) * d, rad * 0.04, 0, tall, 'gold', 8));
    if (k % 3 === 0)
      parts.push(ball(Math.cos(a) * d * 0.8, rad * 0.14, Math.sin(a) * d * 0.8, rad * 0.07, 'gold', 0.8));
  }
  parts.push(torus(0, y + rad * 0.3, 0, rad * 0.5, rad * 0.015, 'glow'));
  return { parts };
}

// ---- the whole skyline --------------------------------------------------------------------------------------------

// Everything round the street at `seed`: { landmarks: [{ kind, label, x, y, z, parts, height }], movers: [{ kind, parts,
// path, loop, speed, length, bank? }], top } (top: the highest point, for the camera's far plane). `ground` from
// mountains.js horizonGround; `avoid`: the sky islands ({ x, z, reach, y }); `look` the street's (its park colour for
// leaves). Nothing for a street with no planet round it.
export function skyline(seed, civ, ground, { avoid = [], look = {} } = {}) {
  const none = { landmarks: [], movers: [], top: 0 };
  if (!ground) return none;
  const r = rng(hs(seed + ':skyline'));
  const landmarks = [];
  const movers = [];
  const taken = [];
  const islandTop = Math.max(0, ...avoid.map((o) => o.y ?? 0));
  const place = (spot, rad, item) => {
    taken.push({ x: spot.x, z: spot.z, rad });
    landmarks.push({ ...item, x: spot.x, y: spot.y, z: spot.z });
  };

  // the world tree: on a fifth of the green worlds, civilized or not
  const green = !['desert', 'volcanic', 'barren', 'ice', 'frozen'].includes(look.biome);
  if (green && r() < 0.22) {
    const height = 600 + r() * 900;
    const tree = worldTreeParts(r, height, look.park?.[0] ?? '#4f8a3c', '#6b4a32');
    const spot = findSpot(r, ground, tree.roots, 'land', taken, avoid, { clear: tree.spread });
    if (spot)
      place(spot, tree.spread, {
        kind: 'worldTree',
        label: `World tree, ${km(height)} tall`,
        parts: tree.parts,
        height: height * 1.05,
      });
  }
  if (civ === null) return finish(landmarks, movers);

  // the city: a district of high-rises round its landmark towers
  const downtown = findSpot(r, ground, 120, 'land', taken, avoid);
  if (downtown) {
    const count = 2 + civ + Math.floor(r() * 3);
    const [lo, hi] = [SHORTEST[civ], TALLEST[civ]];
    for (let k = 0; k < count; k++) {
      // the first the tallest; the rest mostly well below it
      let metres = k === 0 ? lerp(lo, hi, 0.55 + 0.45 * r()) : lerp(lo, hi * 0.6, r() ** 2);
      // a tower too broad for any level ground out there is built lower, on a foot that fits
      let tower, rad, spot;
      for (let tries = 0; tries < 6 && !spot; tries++, metres *= 0.8) {
        tower = designTower(r, metres);
        rad = tower.foot * 0.75;
        spot = findSpot(r, ground, rad, 'land', taken, avoid, { near: downtown, spread: 160 + 60 * civ + rad, tries: 40 }); // prettier-ignore
      }
      if (!spot) continue;
      place(spot, rad, {
        kind: 'tower',
        form: tower.form,
        label: `${FORM_NAMES[tower.form]}, ${km(tower.height)} tall`,
        parts: tower.parts,
        height: tower.height,
      });
    }
    for (let k = 0; k < 40 + civ * 15; k++) {
      const w = 12 + r() * 25;
      const spot = findSpot(r, ground, w * 0.75, 'land', taken, avoid, { near: downtown, spread: 280 + 40 * civ, tries: 6 }); // prettier-ignore
      if (!spot) continue;
      const high = (10 + r() * r() * 60) * (1 + civ * 0.3);
      const storeys = Math.min(high, w * 6);
      place(spot, w * 0.75, {
        kind: 'block',
        label: 'High-rise',
        parts: [box(0, -1, 0, w, storeys + 1, w * (0.6 + r() * 0.4), pick(r, ['glass', 'glass', 'concrete', 'dark']), r() * Math.PI)], // prettier-ignore
        height: storeys,
      });
    }
  }

  // the railway, its tunnels and viaducts, and its trains
  const mode = civ >= 1 ? 'maglev' : 'rail';
  const line = railway(r, ground, GRADE[mode]);
  if (line) {
    const parts = railwayParts(line);
    const tunnels = line.points.filter((p) => p.kind === 'tunnel').length;
    const tallest = Math.max(0, ...line.points.map((p) => p.y - p.ground));
    landmarks.push({
      kind: 'railway',
      label: `${mode === 'rail' ? 'High-speed railway' : 'Maglev line'}: ${tunnels ? `${km(tunnels * STEP)} of tunnels, ` : ''}viaducts up to ${Math.round(tallest / METRE)} m high`, // prettier-ignore
      x: 0,
      y: 0,
      z: 0,
      parts,
      height: Math.max(...line.points.map((p) => p.y)),
    });
    const train = trainParts(mode === 'rail' ? 16 : 12, { part: 'white' });
    for (const side of [-1, 1]) {
      const path = line.points.map((p, i, all) => {
        const q = all[Math.min(i + 1, all.length - 1)],
          o = all[Math.max(i - 1, 0)];
        const [dx, dz] = [q.x - o.x, q.z - o.z];
        const d = Math.hypot(dx, dz) || 1;
        return [p.x + (-dz / d) * side * 1.1, p.y, p.z + (dx / d) * side * 1.1];
      });
      movers.push({
        kind: mode === 'rail' ? 'bulletTrain' : 'maglev',
        parts: train.parts,
        length: train.length,
        path: side > 0 ? path : path.reverse(),
        loop: false,
        speed: SPEED[mode],
        phase: r(),
      });
    }
  }

  // the sea: an island city, a cruise ship, a floating train
  const sea = findSpot(r, ground, 260, 'sea', taken, avoid) ?? findSpot(r, ground, 160, 'sea', taken, avoid);
  if (sea) {
    if (civ >= 1) {
      const rad = 60 + r() * 60 * civ;
      const spot = findSpot(r, ground, rad + 20, 'sea', taken, avoid, { near: sea, spread: 80 });
      if (spot) place(spot, rad + 20, { kind: 'islandCity', label: `Island city, ${km(rad * 2)} across`, parts: islandCityParts(r, rad, civ), height: rad }); // prettier-ignore
    }
    const long = civ >= 2 ? 600 + r() * 400 : civ >= 1 ? 250 + r() * 150 : 110 + r() * 12;
    const ship = shipParts(r, long);
    const loop = seaLoop(ground, sea, long * 0.9, ship.beam, taken);
    if (loop)
      movers.push({
        kind: 'cruiseShip',
        label: `${civ >= 1 ? 'City ship' : 'Cruise ship'}, ${km(long)} long`,
        parts: ship.parts,
        length: long,
        path: loop,
        loop: true,
        speed: 3.7,
        phase: r(),
      });
    if (civ >= 1) {
      const run = seaRun(ground, sea, r);
      if (run) {
        const train = trainParts(10, { part: 'white', glow: true });
        movers.push({ kind: 'seaTrain', parts: train.parts, length: train.length, path: run, loop: false, back: true, speed: SPEED.sea, phase: r() }); // prettier-ignore
      }
    }
  }

  // the sky: a giant airliner, flying trains, a citadel, the orbital ring
  const high = Math.max(islandTop + 80, highestGround(ground) + 100);
  if (civ >= 1) {
    const span = civ >= 3 ? 1500 + r() * 500 : civ >= 2 ? 700 + r() * 800 : 100 + r() * 60;
    const plane = planeParts(span);
    const radius = Math.max(1000, span * 0.9);
    const y = Math.max(high + span * 0.15, 350);
    const speed = span > 500 ? 30 : 80;
    const bank = Math.atan((speed / METRE) ** 2 / ((9.8 * radius) / METRE));
    movers.push({ kind: 'giantPlane', label: `Airliner, ${km(span)} wingspan`, parts: plane.parts, length: plane.length, path: circle(0, y, 0, radius, 64), loop: true, speed, bank, phase: r() }); // prettier-ignore
  }
  if (civ >= 2) {
    for (let k = 0; k < civ - 1; k++) {
      const train = trainParts(8, { part: pick(r, ['white', 'steel']), glow: true });
      const radius = 700 + r() * 600;
      const y = Math.max(high, 300) + r() * 80;
      const wave = 20 + r() * 40;
      const path = circle(0, y, 0, radius, 96).map(([x, py, z], i) => [
        x,
        py + wave * Math.sin((i / 96) * 4 * Math.PI),
        z,
      ]);
      movers.push({ kind: 'flyingTrain', parts: train.parts, length: train.length, path: r() < 0.5 ? path : path.reverse(), loop: true, speed: SPEED.flying, phase: r() }); // prettier-ignore
    }
    landmarks.push({ kind: 'skyRing', label: 'The orbital ring, across the sky', x: 0, y: -2400, z: 0, parts: [torus(0, 0, 0, 3200, 9, 'steel', RING_TILT), torus(0, 0, 0, 3200, 3, 'glow', RING_TILT)], height: 760, reach: 3300 }); // prettier-ignore
  }
  if (civ >= 3) {
    const rad = 150 + r() * 110;
    const spot = findSpot(r, ground, rad, 'air', taken, avoid);
    if (spot) {
      const lift = Math.max(high + rad * 1.3, 500) + r() * 150;
      place({ ...spot, y: lift }, rad, { kind: 'skyCitadel', label: 'Sky citadel, a city of gold on a floating rock', parts: citadelParts(r, rad).parts, height: rad * 1.9 }); // prettier-ignore
    }
  }
  return finish(landmarks, movers);
}

const FORM_NAMES = {
  setback: 'Setback skyscraper',
  twisting: 'Twisting skyscraper',
  bundled: 'Bundled-tube skyscraper',
  diagrid: 'Diagrid tower',
  needle: 'Observation tower',
  buttressed: 'Buttressed-core supertall',
  megaframe: 'Megaframe megatall',
  cone: 'Arcology mountain',
  hive: 'Hive tower',
};
const km = (blocks) => {
  const m = blocks / METRE;
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`;
};

function finish(landmarks, movers) {
  const top = Math.max(0, ...landmarks.map((l) => l.reach ?? Math.hypot(l.x, l.z) + l.y + (l.height ?? 0)), ...movers.map((m) => Math.max(...m.path.map(([x, y, z]) => Math.hypot(x, z) + y)))); // prettier-ignore
  return { landmarks, movers, top };
}

const circle = (cx, y, cz, radius, n) =>
  Array.from({ length: n }, (_, k) => [cx + Math.cos((k / n) * 2 * Math.PI) * radius, y, cz + Math.sin((k / n) * 2 * Math.PI) * radius]); // prettier-ignore

function highestGround(ground) {
  let most = 0;
  for (let d = 400; d <= REACH; d += 100)
    for (let k = 0; k < 24; k++) most = Math.max(most, ground.height(Math.cos((k * Math.PI) / 12) * d, Math.sin((k * Math.PI) / 12) * d)); // prettier-ignore
  return most;
}

// A loop round the open sea at `at` the ship can sail: every point of it, and its beam either side, over the sea.
function seaLoop(ground, at, least, beamW, taken) {
  for (let radius = Math.max(least, 120); radius >= Math.min(least, 120) * 0.6; radius *= 0.85) {
    const path = circle(at.x, WATER, at.z, radius, 48);
    const clear = path.every(([x, , z]) =>
      [-1, 0, 1].every((k) => {
        const [u, v] = [x + ((x - at.x) / radius) * beamW * k, z + ((z - at.z) / radius) * beamW * k];
        return ground.isSea(u, v) && outsideFar(u, v, 0) && Math.hypot(u, v) < REACH && !taken.some((o) => Math.hypot(o.x - u, o.z - v) < o.rad); // prettier-ignore
      }),
    );
    if (clear) return path;
  }
  return null;
}

// A straight run over the sea through `at`, as long as the water lets it be (both ends at the shore).
function seaRun(ground, at, r) {
  const a = r() * Math.PI;
  const [nx, nz] = [Math.cos(a), Math.sin(a)];
  const end = (dir) => {
    let s = 0;
    while (s < 1400) {
      const [x, z] = [at.x + nx * (s + 10) * dir, at.z + nz * (s + 10) * dir];
      if (!ground.isSea(x, z) || !outsideFar(x, z, 4) || Math.hypot(x, z) > REACH) break;
      s += 10;
    }
    return s;
  };
  const [back, ahead] = [end(-1), end(1)];
  if (back + ahead < 200) return null;
  const path = [];
  for (let s = -back; s <= ahead; s += 10) path.push([at.x + nx * s, WATER + 0.6, at.z + nz * s]);
  return path;
}

// An island city on reclaimed land: a sea wall round it, a beach, a park, towers in the middle, a marina's breakwater.
export function islandCityParts(r, rad, civ) {
  const parts = [
    cyl(0, -6, 0, rad + 6, rad + 2, 6.8, 'concrete', 40),
    cyl(0, 0.8, 0, rad + 2, rad, 0.8, 'sand', 40),
    cyl(0, 1.4, 0, rad, rad * 0.98, 0.5, 'grass', 40),
  ];
  const a = r() * 2 * Math.PI;
  parts.push(beam([Math.cos(a) * rad, 1, Math.sin(a) * rad], [Math.cos(a + 0.5) * (rad + 45), 1, Math.sin(a + 0.5) * (rad + 45)], 3, 'concrete', 6)); // prettier-ignore
  const towers = 8 + civ * 6;
  for (let k = 0; k < towers; k++) {
    const d = Math.sqrt(r()) * rad * 0.7;
    const b = r() * 2 * Math.PI;
    const metres = lerp(60, 250 + civ * 150, r() ** 2);
    const t = designTower(r, metres, pick(r, ['setback', 'twisting', 'diagrid', 'bundled']));
    for (const p of t.parts) parts.push(shift(p, Math.cos(b) * d, 1.9, Math.sin(b) * d));
  }
  return parts;
}

// A shape moved by (dx, dy, dz).
function shift(p, dx, dy, dz) {
  if (p.s === 'beam') return { ...p, from: [p.from[0] + dx, p.from[1] + dy, p.from[2] + dz], to: [p.to[0] + dx, p.to[1] + dy, p.to[2] + dz] }; // prettier-ignore
  return { ...p, x: p.x + dx, y: p.y + dy, z: p.z + dz };
}
