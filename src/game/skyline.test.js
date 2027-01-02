import { describe, it, expect } from 'vitest';
import { W, H, windowBase } from './world.js';
import { FAR_STREETS } from './farLand.js';
import { horizonGround, LAND_Y } from './mountains.js';
import { streetLook } from './streetLook.js';
import {
  skyline,
  designTower,
  formsFor,
  railway,
  levelLine,
  railwayParts,
  worldTreeParts,
  shipParts,
  planeParts,
  trainParts,
  citadelParts,
  SLENDER,
  TALLEST,
  GRADE,
  METRE,
} from './skyline.js';
import { rng } from './world.js';

const STREETS = ['p0', 'p1', 'p3', 'p5', 'p8', 'p13', 'p21', 'p34'].flatMap((planet) =>
  [
    [20, 13],
    [5, 6],
  ].map(([x, y]) => `${windowBase(planet, { x, y })}/${x * 11 + 5},${y * 11 + 5}`),
);
const FAR = { x: (FAR_STREETS.x + 0.5) * W, z: (FAR_STREETS.y + 0.5) * H };
const EPS = 1e-6;

// The lowest and highest point of a list of shapes, and how wide they are at the foot (the circle round it).
function extent(parts) {
  let [lo, hi, rad] = [Infinity, -Infinity, 0];
  for (const p of parts) {
    if (p.s === 'beam') {
      for (const q of [p.from, p.to]) {
        [lo, hi] = [Math.min(lo, q[1]), Math.max(hi, q[1])];
        if (q[1] < 1) rad = Math.max(rad, Math.hypot(q[0], q[2]));
      }
      continue;
    }
    const top = p.s === 'box' || p.s === 'cyl' ? p.y + p.h : p.y + (p.r ?? 0);
    [lo, hi] = [Math.min(lo, p.y), Math.max(hi, top)];
    if (p.y < 1) rad = Math.max(rad, Math.hypot(p.x, p.z) + (p.s === 'box' ? Math.hypot(p.w, p.d) / 2 : (p.r0 ?? p.r))); // prettier-ignore
  }
  return { lo, hi, foot: 2 * rad };
}

const everything = (civ) =>
  STREETS.map((seed) => {
    const ground = horizonGround(seed);
    return { seed, ground, sky: skyline(seed, civ, ground, { look: streetLook(seed, 'earthlike') }) };
  });

describe('towers', () => {
  it('stand no more slender than their form allows, in a form that can carry their height', () => {
    const r = rng(7);
    for (const metres of [150, 300, 600, 830, 1200, 1700, 2500, 3500, 6000, 10000])
      for (let k = 0; k < 6; k++) {
        const tower = designTower(r, metres);
        expect(formsFor(metres)).toContain(tower.form);
        const { lo, hi, foot } = extent(tower.parts);
        expect(lo).toBeGreaterThanOrEqual(-EPS);
        expect(hi, tower.form).toBeCloseTo(metres * METRE, 0);
        expect(hi / foot, tower.form + ' too slender').toBeLessThanOrEqual(SLENDER[tower.form] * 1.05);
      }
  });

  it('only broad, stepped masses go past a couple of kilometres', () => {
    expect(formsFor(3000)).not.toContain('needle');
    expect(formsFor(6000).every((f) => SLENDER[f] <= 3)).toBe(true);
    expect(formsFor(500).every((f) => SLENDER[f] >= 6)).toBe(true);
  });

  it('grow with the civilization: none natural, today’s tallest at Type 0, kilometres high from Type II', () => {
    const height = (civ) =>
      Math.max(0, ...everything(civ).flatMap(({ sky }) => sky.landmarks.filter((l) => l.kind === 'tower').map((l) => l.height))); // prettier-ignore
    expect(height(null)).toBe(0);
    const [t0, t2] = [height(0), height(2)];
    expect(t0 / METRE).toBeGreaterThan(500);
    expect(t0 / METRE).toBeLessThanOrEqual(TALLEST[0]);
    expect(t2 / METRE).toBeGreaterThan(1700);
  });
});

describe('the skyline', () => {
  it('is the same every visit, and empty with no planet round the street', () => {
    const [seed] = STREETS;
    const ground = horizonGround(seed);
    expect(skyline(seed, 2, ground)).toEqual(skyline(seed, 2, ground));
    expect(skyline(seed, 2, null).landmarks).toEqual([]);
  });

  it('stands past the far land, within the horizon, on level land, clear of the sky islands and of each other', () => {
    const isle = { x: 900, z: 0, reach: 300, y: 120 };
    for (const civ of [0, 3]) {
      for (const seed of STREETS) {
        const ground = horizonGround(seed);
        const { landmarks } = skyline(seed, civ, ground, { avoid: [isle] });
        for (const l of landmarks.filter((l) => ['tower', 'block', 'worldTree'].includes(l.kind))) {
          expect(Math.abs(l.x) > FAR.x || Math.abs(l.z) > FAR.z).toBe(true);
          expect(Math.hypot(l.x, l.z)).toBeLessThan(1600);
          expect(ground.isSea(l.x, l.z)).toBe(false);
          expect(l.y).toBeLessThan(LAND_Y + 10);
          expect(Math.hypot(l.x - isle.x, l.z - isle.z)).toBeGreaterThan(isle.reach);
        }
      }
    }
  });

  it('builds what each level can: maglevs from Type I, flying trains from II, a citadel from III', () => {
    const kinds = (civ) => new Set(everything(civ).flatMap(({ sky }) => [...sky.landmarks, ...sky.movers].map((t) => t.kind))); // prettier-ignore
    const [none, zero, one, two, three] = [null, 0, 1, 2, 3].map(kinds);
    expect([...none].every((k) => k === 'worldTree')).toBe(true);
    expect(zero.has('bulletTrain')).toBe(true);
    expect(zero.has('maglev') || zero.has('flyingTrain') || zero.has('islandCity') || zero.has('skyCitadel')).toBe(false); // prettier-ignore
    expect(one.has('maglev') && one.has('giantPlane')).toBe(true);
    expect(one.has('flyingTrain')).toBe(false);
    expect(two.has('flyingTrain') && two.has('skyRing')).toBe(true);
    expect(two.has('skyCitadel')).toBe(false);
    expect(three.has('skyCitadel')).toBe(true);
  });

  it('sails only on the sea, and flies over the highest ground', () => {
    for (const { ground, sky } of everything(2)) {
      for (const m of sky.movers) {
        if (m.kind === 'cruiseShip' || m.kind === 'seaTrain')
          for (const [x, , z] of m.path) expect(ground.isSea(x, z), m.kind).toBe(true);
        if (m.kind === 'giantPlane' || m.kind === 'flyingTrain')
          for (const [x, y, z] of m.path) expect(y, m.kind).toBeGreaterThan(ground.height(x, z) + 60);
      }
    }
  });
});

describe('the railway', () => {
  it('keeps to its grade, clears the sea, tunnels only under enough ground', () => {
    let lines = 0;
    for (const seed of STREETS) {
      const ground = horizonGround(seed);
      for (const mode of ['rail', 'maglev']) {
        const line = railway(rng(3), ground, GRADE[mode]);
        if (!line) continue;
        lines++;
        const { points } = line;
        for (let i = 1; i < points.length; i++)
          expect(Math.abs(points[i].y - points[i - 1].y) / 10).toBeLessThanOrEqual(GRADE[mode] + EPS);
        for (const p of points) {
          if (p.sea) expect(p.kind).toBe('bridge');
          if (p.sea) expect(p.y).toBeGreaterThanOrEqual(13 - EPS);
          if (p.kind === 'tunnel') expect(p.ground - p.y).toBeGreaterThan(10);
        }
      }
    }
    expect(lines).toBeGreaterThan(STREETS.length);
  });

  it('goes through a mountain in a tunnel and over a deep valley on tall piers and an arch', () => {
    // a made-up profile: level land, a mountain, level land, a deep valley, level land
    const points = Array.from({ length: 300 }, (_, i) => {
      const s = i * 10;
      const mountain = Math.max(0, 140 - Math.abs(s - 700) * 0.6);
      const valley = Math.max(0, 110 - Math.abs(s - 2200) * 0.5);
      return { x: s, z: 0, sea: false, ground: LAND_Y + 60 + mountain - valley };
    });
    const line = levelLine(points, GRADE.rail);
    expect(line.some((p) => p.kind === 'tunnel')).toBe(true);
    const deepest = Math.max(...line.map((p) => p.y - p.ground));
    expect(deepest).toBeGreaterThan(60);
    const parts = railwayParts({ points: line });
    const piers = parts.filter((p) => p.s === 'cyl');
    expect(piers.length).toBeGreaterThan(5);
    expect(parts.filter((p) => p.s === 'beam').length).toBeGreaterThan(3); // the arch
    // every pier reaches down to the ground or to the arch under it, never hanging
    for (const pier of piers) {
      const p = line.reduce((best, q) => (Math.abs(q.x - pier.x) < Math.abs(best.x - pier.x) ? q : best));
      expect(pier.y).toBeLessThanOrEqual(p.y);
      expect(pier.y + pier.h).toBeCloseTo(p.y - 1.2, 5);
    }
    // portals at both ends of the tunnel
    expect(parts.filter((p) => p.part === 'dark').length).toBeGreaterThanOrEqual(2);
  });
});

describe('vehicles and wonders', () => {
  it('are as big as their level: cruise ships to city ships, airliners to mountains', () => {
    const r = rng(11);
    expect(shipParts(r, 120).length / METRE).toBeCloseTo(360, -1);
    expect(planeParts(1200).length).toBeGreaterThan(1000);
    const train = trainParts(16);
    expect(train.length / METRE).toBeGreaterThan(130);
    expect(train.parts.filter((p) => p.s === 'nose')).toHaveLength(2);
  });

  it('a world tree stands on its roots, its crown clear of the ground; a citadel hangs on its rock', () => {
    const r = rng(5);
    const tree = worldTreeParts(r, 900, '#4f8a3c', '#6b4a32');
    const crowns = tree.parts.filter((p) => p.s === 'ball');
    expect(crowns.length).toBeGreaterThan(6);
    for (const c of crowns) expect(c.y - c.r * c.sy).toBeGreaterThan(900 * 0.2);
    expect(tree.parts.filter((p) => p.part === 'bark').every((p) => p.c === '#6b4a32')).toBe(true);
    const citadel = citadelParts(r, 200);
    expect(Math.min(...citadel.parts.map((p) => p.y))).toBeLessThan(-200);
  });
});
