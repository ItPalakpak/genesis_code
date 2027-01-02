// Roundabouts (roundabouts.js) and roads that never just end (Rex, 2027-01-02).
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { H, NAMES, SPAN, W, cityBase, rng, streetFrame } from './world.js';
import { ORIGINAL, buildView, cellView, neighbourStreets } from './realms.js';
import { roadKind, streetRoads } from './roads.js';
import { isRoundaboutSpot, ringOf, ringPath, ringPose, roundaboutBoxes, zoneOf } from './roundabouts.js';
import { VEHICLES, easeDrawn, makeTraffic, regionOf, stepTraffic } from './traffic.js';
import { turningLoop } from './mountainRoads.js';

const DRAVEDRA = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 25, y: 0 },
];
const THUTO = [
  { x: 12, y: 8 },
  { x: 20, y: 13 },
  { x: 21, y: 13 },
  { x: 20, y: 13 },
];
const worldAt = (path) => ({ root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path });
// Every cell of street (x, y) of `planet`, as the game makes them.
function streetCells(planet, x, y) {
  const world = worldAt(planet.concat({ x, y }));
  const cells = [];
  for (let j = 0; j < SPAN; j++)
    for (let i = 0; i < SPAN; i++)
      cells.push({ i, j, view: cellView(world, ORIGINAL, planet.concat({ x, y, i, j })) });
  return cells;
}
const HEADINGS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

describe('the way round a roundabout', () => {
  const round = ringOf(3.07); // the middle of a crossing of two-lane roads with 12 m corners
  it('has room for an island and a ring only where the corners leave enough', () => {
    expect(ringOf(2)).toBe(null);
    expect(round.island).toBeGreaterThanOrEqual(1);
    expect(round.outer - round.island).toBeGreaterThanOrEqual(1.5);
  });

  it('goes in by its own lane, keeps the island on its left and leaves by the lane it turns into', () => {
    const [cx, cy] = [10, 10];
    for (const from of HEADINGS)
      for (const to of HEADINGS) {
        if (from[0] === -to[0] && from[1] === -to[1]) continue; // nobody turns back
        for (const [inOff, outOff, isLong] of [
          [0.5, 0.5, false],
          [1.5, 0.5, false],
          [0.5, 0.5, true],
        ]) {
          const path = ringPath(cx, cy, ringOf(4.3), from, to, inOff, outOff, isLong);
          const first = ringPose(path, 0);
          const last = ringPose(path, path.length);
          // on the lanes' lines where it starts and ends: right of the middle, going their way
          expect(first.x).toBeCloseTo(cx - from[0] * path.zone - from[1] * inOff, 5);
          expect(first.y).toBeCloseTo(cy - from[1] * path.zone + from[0] * inOff, 5);
          expect(last.x).toBeCloseTo(cx + to[0] * path.zone - to[1] * outOff, 5);
          expect(last.y).toBeCloseTo(cy + to[1] * path.zone + to[0] * outOff, 5);
          let turned = 0;
          for (let d = 0.1; d < path.length; d += 0.1) {
            const [a, b] = [ringPose(path, d - 0.1), ringPose(path, d)];
            const r = Math.hypot(b.x - cx, b.y - cy);
            expect(r).toBeGreaterThan(ringOf(4.3).island + 0.45);
            // round the middle the angle only ever falls: counter-clockwise, as right-hand traffic goes round
            const step = Math.atan2(b.y - cy, b.x - cx) - Math.atan2(a.y - cy, a.x - cx);
            turned += Math.atan2(Math.sin(step), Math.cos(step));
            if (r < ringOf(4.3).outer) expect(step > 0.02 && step < Math.PI).toBe(false);
          }
          expect(turned).toBeLessThan(0);
        }
      }
  });

  it('never stands on a main road or under a railway', () => {
    for (let i = -40; i < 40; i++)
      for (const main of [-16, -8, 0, 8, 24]) {
        expect(isRoundaboutSpot('p/x', main, i, true)).toBe(false);
        expect(isRoundaboutSpot('p/x', i, main, false)).toBe(false);
        expect(isRoundaboutSpot('p/x', i, main + 4 + (main % 16 ? 8 : 0), false)).toBe(false); // every sixteenth from 4
      }
    let some = 0;
    for (let i = 1; i < 200; i++) if (isRoundaboutSpot('p/x', i * 8 + 3, 5, false)) some++;
    expect(some).toBeGreaterThan(50);
  });

  it('is drawn as a planted island in a kerb with a lamp in its middle', () => {
    const mats = { lawn: ['plain', '#5fae4a'], kerb: ['stone', '#aaa'], paint: ['plain', '#fff'], stone: ['stone', '#999'], pole: ['metal', '#333'], lamp: ['glass', '#ff9'] }; // prettier-ignore
    const boxes = roundaboutBoxes({ x: 5, z: 5, round }, mats);
    const lawn = boxes.filter((b) => b.c === '#5fae4a');
    expect(lawn.length).toBeGreaterThan(5);
    for (const b of lawn)
      expect(Math.hypot(b.w / 2, Math.abs(b.z - 5) + b.d / 2)).toBeLessThan(round.island + 0.2);
    expect(boxes.some((b) => b.c === '#ff9')).toBe(true);
  });
});

describe('roundabouts on real streets', { timeout: 120_000 }, () => {
  const cells = streetCells(THUTO, 16, 7);
  const rounds = new Map();
  for (const { view } of cells) for (const cell of view.g) if (cell.round) rounds.set(`${cell.round.gx},${cell.round.gy}`, cell.round); // prettier-ignore

  it('stand at crossings of side streets, in town and out of it', () => {
    expect(rounds.size).toBeGreaterThan(2);
    const frame = streetFrame(cells[0].view.seed);
    const city = cityBase(frame);
    for (const round of rounds.values()) {
      const kind = roadKind(Math.floor(round.gx), Math.floor(round.gy), city);
      expect(kind?.dir).toBe('junction');
      expect(kind.bend).toBeFalsy();
      expect(round.island).toBeGreaterThanOrEqual(1);
    }
  });

  it('are drawn on the street whose tiles hold their middle, once', () => {
    let drawn = 0;
    for (const { view } of cells)
      drawn += streetRoads(view.g, view.seed).parts.filter((p) => p.name === 'Roundabout').length;
    expect(drawn).toBe([...rounds.values()].filter((r) => cells.some(({ view }) => view.g.some((c) => c.round === r))).length); // prettier-ignore
  });

  it('are in the open middle of the crossing: road all round the island and the ring', () => {
    for (const { view } of cells)
      view.g.forEach((cell, k) => {
        if (!cell.round) return;
        const f = streetFrame(view.seed);
        const [x, y] = [f.gx0 + (k % W) + 0.5, f.gy0 + Math.floor(k / W) + 0.5];
        if (Math.hypot(x - cell.round.gx, y - cell.round.gy) < cell.round.outer - 0.8)
          expect(cell.n).toBe(NAMES.road);
      });
  });
});

describe('traffic round a roundabout', { timeout: 120_000 }, () => {
  beforeAll(() => vi.spyOn(Math, 'random').mockImplementation(rng(1)));
  afterAll(() => vi.restoreAllMocks());

  it.each([
    [THUTO, { x: 16, y: 7, i: 6, j: 7 }],
    [DRAVEDRA, { x: 20, y: 13, i: 9, j: 5 }],
  ])('drives round the island, never over it (%#)', (planet, step) => {
    const path = planet.concat(step);
    const world = worldAt(path);
    const view = buildView(world, ORIGINAL, path);
    const near = [1, 2].flatMap((ring) => neighbourStreets(world, ORIGINAL, path, ring));
    const traffic = makeTraffic(view.g, view.seed, 1, regionOf(view, near, 2));
    const rounds = new Map();
    for (const lane of traffic.lanes) for (const j of lane.junctions) if (j.round) rounds.set(`${j.round.cx},${j.round.cy}`, j.round); // prettier-ignore
    expect(rounds.size).toBeGreaterThan(0);
    const round = new Set();
    for (let t = 0; t < 120; t += 0.1) {
      stepTraffic(traffic, t, 0.1);
      easeDrawn(traffic, 0.1);
      for (const v of traffic.vehicles) {
        if (v.off || v.parked || !v.drawn) continue;
        const [len, , width] = VEHICLES[v.type].size;
        const [cos, sin] = [Math.cos(v.drawn.yaw), Math.sin(v.drawn.yaw)];
        for (const r of rounds.values()) {
          if (Math.hypot(v.drawn.x - r.cx, v.drawn.y - r.cy) > r.island + 0.3) continue;
          round.add(v);
          for (const [a, b] of [
            [1, 1],
            [1, -1],
            [-1, 1],
            [-1, -1],
          ]) {
            const [px, py] = [v.drawn.x + (cos * a * len) / 2 - (sin * b * width) / 2, v.drawn.y + (sin * a * len) / 2 + (cos * b * width) / 2]; // prettier-ignore
            expect(Math.hypot(px - r.cx, py - r.cy)).toBeGreaterThan(r.island - 0.05);
          }
        }
        // and on the ring, round it
        for (const r of rounds.values())
          if (Math.hypot(v.drawn.x - r.cx, v.drawn.y - r.cy) < zoneOf(r) - 1) round.add(v);
      }
    }
    expect(round.size).toBeGreaterThan(5);
  });
});

describe('roads that lead on', { timeout: 120_000 }, () => {
  it('never end in a field: every road tile goes on, to a junction or to somewhere it leads', () => {
    for (const [planet, x, y] of [
      [DRAVEDRA, 17, 4],
      [THUTO, 16, 7],
    ]) {
      const cells = streetCells(planet, x, y);
      const cols = SPAN * W;
      const g = new Array(cols * SPAN * H);
      for (const { i, j, view } of cells)
        view.g.forEach((c, k) => (g[(j * H + Math.floor(k / W)) * cols + i * W + (k % W)] = c));
      const frame = streetFrame(cells[0].view.seed);
      const city = cityBase(frame);
      const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= SPAN * H ? null : g[y * cols + x]);
      let roads = 0;
      for (let ty = 0; ty < SPAN * H; ty++)
        for (let tx = 0; tx < cols; tx++) {
          const cell = at(tx, ty);
          if (cell?.n !== NAMES.road || cell.endsRoad || cell.winding) continue;
          const kind = roadKind(frame.gx0 + tx, frame.gy0 + ty, city);
          if (!kind || kind.dir === 'junction') continue;
          roads++;
          for (const [dx, dy] of kind.dir === 'ns'
            ? [
                [0, 1],
                [0, -1],
              ]
            : [
                [1, 0],
                [-1, 0],
              ]) {
            const next = at(tx + dx, ty + dy);
            if (next) expect(next.n === NAMES.road || Boolean(next.rampArm)).toBe(true);
          }
        }
      expect(roads).toBeGreaterThan(1000);
    }
  });

  it('end in a turning loop where a climb up a mountain reaches its top', () => {
    const out = [];
    const frame = { gx0: 100, gy0: 200 };
    turningLoop([120, 210, 30], frame, H, ['road', '#4a4a52'], out);
    expect(out.length).toBeGreaterThan(4);
    for (const b of out) {
      expect(b.y + b.h).toBeCloseTo(30.05, 5);
      expect(Math.hypot(b.w / 2, Math.abs(b.z - 10) + b.d / 2)).toBeLessThan(1.4);
    }
    turningLoop([90, 210, 30], frame, H, ['road', '#4a4a52'], out);
    expect(out.length).toBe(8); // off the street: drawn by the one it is on
  });
});
