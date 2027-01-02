import { describe, it, expect } from 'vitest';
import { W, NAMES, windowBase, streetFrame, isInTown, roadFloor, roadPos } from './world.js';
import { realFrame } from './blocks.js';
import { horizonGround } from './mountains.js';
import { megaSitesAround, megaBlockOf, megaDesign, addMegas, megaSolidBoxes, footBoxes, megaTopNear } from './megaSites.js'; // prettier-ignore
import { SLENDER, METRE, TALLEST, formsFor } from './skyline.js';

const streetAt = (planet, x, y) => `${windowBase(planet, { x, y })}/${x * 11 + 5},${y * 11 + 5}`;
// city streets, where the towers are
const CITIES = [];
for (let p = 0; p < 30 && CITIES.length < 4; p++)
  for (let x = 0; x < 40 && CITIES.length < 4; x += 3) {
    const seed = streetAt('p' + p, x, 10);
    const f = streetFrame(seed);
    if (
      isInTown(f.base, f.gx0 + 20, f.gy0 + 13) &&
      megaSitesAround(seed, 1).some((s) => s.kind === 'tower')
    ) {
      CITIES.push(seed);
      break;
    }
  }

describe('towers and world trees in the blocks', () => {
  it('found some city streets to look at', () => expect(CITIES.length).toBeGreaterThanOrEqual(3));

  it('stand in the same place seen from the street next door', () => {
    let seen = 0;
    for (const seed of CITIES) {
      const m = /~(\d+),(\d+)\/(\d+),(\d+)$/.exec(seed);
      const next = seed.replace(/~\d+,\d+\/\d+,\d+$/, '') + `~${+m[1] + 1},${m[2]}/${+m[3] + 11},${m[4]}`;
      const here = megaSitesAround(seed, 1).filter((s) => s.onGround);
      const there = megaSitesAround(next, 1).filter((s) => s.onGround);
      // what both know: within a street or two east of here
      for (const s of here.filter((s) => s.x > 0 && s.x < 440 && Math.abs(s.z) < 300)) {
        const same = there.find((o) => Math.abs(o.x - (s.x - 440)) < 1e-6 && Math.abs(o.z - s.z) < 1e-6);
        expect(same?.label, s.label).toBe(s.label);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('are no taller than their level builds nor more slender than their form, on a foot that fits the block', () => {
    for (const seed of CITIES) {
      const f = realFrame(seed);
      for (let a = roadFloor(f.ox - 300, 'x'); roadPos(a, 'x') < f.ox + 300; a++)
        for (let b = roadFloor(f.gy0 - 300, 'y'); roadPos(b, 'y') < f.gy0 + 300; b++) {
          const site = megaBlockOf(f, a, b);
          if (!site) continue;
          for (const civ of [0, 1, 3]) {
            const design = megaDesign(site, civ);
            if (!design) continue;
            // every corner of every solid box at the foot stays on the block's paving
            for (const p of footBoxes(design.parts)) {
              const [c, sn] = [Math.cos(p.yaw ?? 0), Math.sin(p.yaw ?? 0)];
              for (const [u, v] of [
                [1, 1],
                [1, -1],
                [-1, 1],
                [-1, -1],
              ]) {
                const [dx, dz] = [(u * p.w) / 2, (v * p.d) / 2];
                const [x, z] = [p.x + dx * c - dz * sn, p.z + dx * sn + dz * c];
                expect(Math.max(Math.abs(x), Math.abs(z)), design.label).toBeLessThanOrEqual(
                  site.rect.w / 2 + 0.5,
                );
              }
            }
            if (design.kind !== 'tower') continue;
            expect(design.height / METRE).toBeLessThanOrEqual(TALLEST[civ] + 1);
            expect(formsFor(design.height / METRE)).toContain(design.form);
            expect(design.height / (site.rect.w * 0.95)).toBeLessThanOrEqual(SLENDER[design.form] + 1e-6);
          }
        }
    }
  });

  it('only civilizations build towers; a world tree grows on any world', () => {
    const f = realFrame(CITIES[0]);
    const site = { id: 'x', kind: 'tower', rect: { u: 0, v: 0, w: 40, h: 40 }, isTown: true };
    expect(megaDesign(site, null)).toBeNull();
    expect(megaDesign({ ...site, id: 'y', kind: 'worldTree' }, null).kind).toBe('worldTree');
    expect(f.wrap).toBeGreaterThan(0);
  });

  it('take their ground in the cells: paved, the lots gone, nothing planted, their feet solid', () => {
    let cells = 0;
    for (const seed of CITIES) {
      const f = realFrame(seed);
      const site = megaSitesAround(seed, 1).find((s) => s.kind === 'tower' && Math.abs(s.x) < 200 && Math.abs(s.z) < 150); // prettier-ignore
      if (!site) continue;
      // the cell its middle is in
      const [tx, ty] = [f.ox + W / 2 + site.x, f.gy0 + 13 + site.z];
      const [cx, cy] = [Math.floor(tx / W), Math.floor(ty / 26)];
      const cellSeed = `${f.base}/${cx},${cy}`;
      const g = Array.from({ length: W * 26 }, () => ({ n: NAMES.bld, c: '#888' }));
      const laid = addMegas(g, cellSeed, 1);
      const [lx, ly] = [Math.floor(tx - cx * W), Math.floor(ty - cy * 26)];
      const middle = laid[ly * W + lx];
      expect(middle.mega).toBe('tower');
      expect(middle.n).toBe(NAMES.grass);
      expect(middle.noPlant && middle.noTree).toBe(true);
      const boxes = megaSolidBoxes(laid, cellSeed, 1);
      expect(boxes.some((b) => Math.abs(b.x - (tx - cx * W)) < b.w / 2 && Math.abs(b.z - (ty - cy * 26)) < b.d / 2)).toBe(true); // prettier-ignore
      expect(addMegas(g, cellSeed, null).some((c) => c.mega === 'tower')).toBe(false);
      cells++;
    }
    expect(cells).toBeGreaterThan(0);
  });
});

describe('out at sea and in the sky', () => {
  it('raises arcologies only on the open sea, from Type II', () => {
    let count = 0;
    for (let p = 0; p < 24; p++) {
      const seed = streetAt('p' + p, 20, 13);
      const ground = horizonGround(seed);
      expect(megaSitesAround(seed, 1).some((s) => s.kind === 'seaArcology' || s.kind === 'skyCitadel')).toBe(
        false,
      );
      for (const s of megaSitesAround(seed, 3).filter((s) => s.kind === 'seaArcology')) {
        expect(ground.isSea(s.x, s.z)).toBe(true);
        expect(s.height / METRE).toBeGreaterThan(1000);
        count++;
      }
    }
    expect(count).toBeGreaterThan(0);
  });

  it('tells how high they reach round a spot, so sky islands keep over them', () => {
    const list = [{ kind: 'tower', x: 100, z: 0, y: 0, height: 300 }];
    expect(megaTopNear(list, 0, 0, 120)).toBe(300);
    expect(megaTopNear(list, 900, 0, 120)).toBe(0);
  });
});
