import { describe, it, expect } from 'vitest';
import { gen, NAMES, W, streetFrame, roadStart } from './world.js';
import { streetRoads, roadKind, roadCorners, BRIDGE_DECK, CORNER_R, KERB_W, trimRoadStubs } from './roads.js';
import { ORIGINAL, buildView } from './realms.js';
import { streetThrough } from './testStreets.js';
import { hasPattern, BARK } from './pixelPatterns.js';

const KEYS = ['road/planet/3,5', 'road/planet/12,9', 'road/planet/30,14'];
const tileOf = (b) => ({ x: Math.floor(b.x), y: Math.floor(b.z) });
const isPaint = (b) => b.c === '#f2f2ee' && b.yaw === undefined; // the turning lines at round corners are apart

describe('roadKind', () => {
  it('finds lanes, road widths and junctions from planet-wide coordinates', () => {
    // road 0 on each axis is a main road (four lanes), road 1 a side street (two); see roadStart in world.js
    const x0 = roadStart(0, 'x'),
      x1 = roadStart(1, 'x'),
      y0 = roadStart(0, 'y'),
      y1 = roadStart(1, 'y');
    expect(roadKind(x0, 0)).toEqual({ dir: 'ns', lane: 0, width: 4 });
    expect(roadKind(x0 + 3, 0)).toEqual({ dir: 'ns', lane: 3, width: 4 });
    expect(roadKind(x1 + 1, 0)).toEqual({ dir: 'ns', lane: 1, width: 2 });
    expect(roadKind(0, y0)).toEqual({ dir: 'ew', lane: 0, width: 4 });
    expect(roadKind(0, y1)).toEqual({ dir: 'ew', lane: 0, width: 2 });
    expect(roadKind(x0 + 1, y0 + 1)).toEqual({ dir: 'junction', lane: -1, width: 0 });
    expect(roadKind(x0 + 4, 0)).toBeNull(); // the first tile of the block after the main road
    expect(roadKind(x1 - 1, 0)).toBeNull(); // the last tile before the side street
  });
});

describe('streetRoads', () => {
  it('builds drawable boxes of real size near their own tile, the same every visit', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const { boxes } = streetRoads(g, key);
      expect(boxes.length).toBeGreaterThan(0);
      for (const b of boxes) {
        expect(hasPattern(b.mat)).toBe(true);
        expect(b.c).toMatch(/^#[0-9a-f]{6}$/i);
        for (const v of [b.w, b.h, b.d]) expect(v).toBeGreaterThan(0);
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x).toBeLessThanOrEqual(W);
      }
      expect(streetRoads(g, key)).toEqual(streetRoads(g, key));
    }
  });

  it('paints a dashed centre line on lane 0 and zebra crossings next to junctions, never inside one', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const { gx0, gy0 } = streetFrame(key);
      const paint = streetRoads(g, key).boxes.filter(isPaint);
      expect(paint.length).toBeGreaterThan(0);
      for (const b of paint) {
        // a dash sits on the line between lanes, so its centre may fall on the edge of the next tile
        const x = b.w < b.d && Number.isInteger(b.x) ? b.x - 1 : Math.floor(b.x);
        const y = b.d < b.w && Number.isInteger(b.z) ? b.z - 1 : Math.floor(b.z);
        expect(g[y * W + x].n).toBe(NAMES.road);
        expect(roadKind(gx0 + x, gy0 + y).dir).not.toBe('junction');
      }
    }
  });

  it('lines the road with 1 m kerbed sidewalks on land, never on the road or water', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const kerbs = streetRoads(g, key).boxes.filter((b) => b.c === '#b9b6ad' && b.yaw === undefined);
      expect(kerbs.length).toBeGreaterThan(0);
      for (const b of kerbs) {
        const { x, y } = tileOf(b);
        expect([NAMES.road, NAMES.water]).not.toContain(g[y * W + x].n);
        expect(Math.min(b.w, b.d)).toBeCloseTo(0.5, 5);
        expect(b.h).toBeCloseTo(0.05, 5);
      }
    }
  });

  it('rounds every block corner: kerb and asphalt meet on one curve, and no pole stands on the road', () => {
    let count = 0;
    for (const key of [...KEYS, streetThrough(0, 1), streetThrough(8, 8)]) {
      const g = gen(0, key);
      const { boxes } = streetRoads(g, key);
      for (const { x, y, dx, dy } of roadCorners(g, key).values()) {
        count++;
        const from = (b) => [(b.x - x) * dx + CORNER_R, (b.z - y) * dy + CORNER_R]; // from the curve's middle
        const near = boxes.filter((b) => from(b).every((d) => d > -0.01 && d < CORNER_R + 0.01));
        const kerb = near.filter((b) => b.c === '#b9b6ad' && b.yaw !== undefined);
        expect(kerb.length).toBe(10);
        for (const b of kerb) {
          expect(Math.hypot(...from(b)) + b.d / 2).toBeCloseTo(CORNER_R, 5);
          expect(b.d).toBeCloseTo(KERB_W, 5);
        }
        // the road reaches the kerb all along: its strips end past the curve, under the kerb
        for (const b of near.filter((o) => o.mat === NAMES.road)) {
          const [a, c] = [from(b)[0] - b.w / 2, from(b)[1]];
          expect(Math.hypot(a, c)).toBeLessThan(CORNER_R);
          expect(Math.hypot(a, c)).toBeGreaterThan(CORNER_R - KERB_W);
        }
        for (const b of near.filter((o) => o.h > 1)) expect(Math.hypot(...from(b))).toBeLessThan(CORNER_R);
        // no straight kerb is left inside it
        expect(near.some((b) => b.c === '#b9b6ad' && b.yaw === undefined)).toBe(false);
      }
    }
    expect(count).toBeGreaterThan(3);
  });

  it('rounds the outer side of a road that only turns (an L), clear of who drives round it', () => {
    // a crossroads whose north and west arms are gone
    const key = streetThrough(8, 8);
    const g = gen(0, key).slice();
    const { gx0, gy0 } = streetFrame(key);
    const [x0, y0] = [roadStart(8, 'x') - gx0, roadStart(8, 'y') - gy0];
    g.forEach((cell, i) => {
      const [x, y] = [i % W, Math.floor(i / W)];
      if (cell.n === NAMES.road && (x < x0 || y < y0)) g[i] = { n: NAMES.grass, c: '#4a8a3a' };
    });
    const onRoad = (list) =>
      list.filter((b) => b.c === '#b9b6ad' && b.x > x0 && b.z > y0 && b.x < x0 + 2 && b.z < y0 + 2);
    const kerb = onRoad(streetRoads(g, key).boxes);
    expect(kerb.length).toBeGreaterThan(10);
    // all of it lies outside the curve of radius 2 round the point two tiles in from the corner
    for (const b of kerb.filter((o) => o.yaw !== undefined))
      expect(Math.hypot(b.x - x0 - 2, b.z - y0 - 2) - b.d / 2).toBeCloseTo(2, 5);
    expect(onRoad(streetRoads(gen(0, key), key).boxes)).toEqual([]); // a crossroads has none
  });

  it('turns a lane with water beside it into a pier, with posts down into the water', () => {
    let found = 0;
    for (let i = 0; i < 40 && !found; i++) {
      const key = `road/planet/${i},${(i * 7) % 26}`;
      const g = gen(0, key);
      const { piers, boxes } = streetRoads(g, key);
      for (const p of piers) {
        expect(g[p].n).toBe(NAMES.road);
        found++;
      }
      if (found) expect(boxes.some((b) => b.y < 0)).toBe(true);
    }
    expect(found).toBeGreaterThan(0);
  });
});

describe('where a highway ramp comes down', () => {
  // Thuri World 10,24: an end ramp from the east meets the north-south road at x 20 to 22, y 19 to 23
  const path = [
    [12, 8],
    [25, 14],
    [19, 9],
    [11, 6],
    [10, 24],
  ].map(([x, y]) => ({ x, y }));
  const world = { root: ORIGINAL, small: true, multiverses: [ORIGINAL], realms: {}, views: {}, path };
  const { g, seed } = buildView(world, ORIGINAL, path);
  const { gx0, gy0, base } = streetFrame(seed);

  it('counts as an arm of the junction, with round kerbs and a traffic light beside it', () => {
    for (let y = 19; y < 23; y++) expect(g[y * W + 22].rampArm).toBe('ew');
    expect(roadCorners(g, seed).get(23 * W + 22)).toEqual({ x: 22, y: 23, dx: -1, dy: -1, r: CORNER_R });
    const { boxes, parts } = streetRoads(g, seed);
    expect(parts.some((q) => q.name === 'Traffic light' && q.x === 22 && q.y === 23)).toBe(true);
    // the road turns into the ramp: its far corner, at 20,19, is round as well
    const far = boxes.filter(
      (b) => b.yaw !== undefined && b.c === '#b9b6ad' && b.x < 21 && b.z < 21 && b.z > 18.5,
    );
    expect(far.length).toBeGreaterThan(5);
    // no kerb on the ramp
    expect(boxes.some((b) => b.c === '#b9b6ad' && b.x > 22 && b.x < 23 && b.z > 19 && b.z < 22.9)).toBe(
      false,
    );
  });

  it('leaves no loose slabs of road round it', () => {
    g.forEach((cell, i) => {
      const [x, y] = [i % W, Math.floor(i / W)];
      if (cell.n !== NAMES.road || cell.label || y < 11) return;
      expect(roadKind(gx0 + x, gy0 + y, base)).not.toBeNull();
    });
  });
});

describe('main roads and bridges', () => {
  it('paints a double yellow line down the middle of main roads and white dashes between their lanes', () => {
    let yellow = 0,
      white = 0;
    for (const key of KEYS) {
      const g = gen(0, key);
      const { gx0, gy0 } = streetFrame(key);
      for (const b of streetRoads(g, key).boxes) {
        if (b.h > 0.02 || b.y !== 0) continue;
        const tile = tileOf(b);
        const kind = roadKind(gx0 + tile.x, gy0 + tile.y);
        if (b.c === '#e8b030') {
          yellow++;
          expect(kind?.width).toBe(4); // only on main roads
        } else if (isPaint(b) && kind && kind.width === 4 && kind.dir !== 'junction') white++;
      }
    }
    expect(yellow).toBeGreaterThan(0);
    expect(white).toBeGreaterThan(0);
  });

  it('builds bridge lanes in concrete and steel, never wood', () => {
    let piers = 0;
    for (let i = 0; i < 30; i++) {
      const key = `road/planet/${i},${(i * 7) % 26}`;
      const g = gen(0, key).map((c, j) => (j % 7 === 0 && c.n !== 'road' ? { ...c, n: NAMES.water } : c));
      const roads = streetRoads(g, key);
      piers += roads.piers.size;
      for (const b of roads.boxes) expect(b.mat).not.toBe(BARK);
    }
    expect(piers).toBeGreaterThan(0);
    expect(BRIDGE_DECK.name).not.toBe(BARK);
  });
});

describe('trimRoadStubs', () => {
  const key = streetThrough(0, 1);
  const look = { park: ['#4caf50'] };
  const frame = streetFrame(key);
  const rows = 26;
  const kindAt = (x, y) => roadKind(frame.gx0 + x, frame.gy0 + y);
  const isRoad = (g, x, y) => g[y * W + x]?.n === NAMES.road;
  // road ends inside the map: a road tile whose next tile along its road is not road
  const stubs = (g) => {
    const out = [];
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < W; x++) {
        const k = kindAt(x, y);
        if (!isRoad(g, x, y) || !k || k.dir === 'junction') continue;
        for (const [dx, dy] of k.dir === 'ns'
          ? [
              [0, 1],
              [0, -1],
            ]
          : [
              [1, 0],
              [-1, 0],
            ]) {
          const [nx, ny] = [x + dx, y + dy];
          if (nx >= 0 && ny >= 0 && nx < W && ny < rows && !isRoad(g, nx, ny)) out.push([x, y]);
        }
      }
    return out;
  };
  // a side-street tile between two junctions, cut by a pond
  const cut = (g) => {
    for (let y = 0; y < rows; y++)
      for (let x = 2; x < W - 2; x++)
        if (kindAt(x, y)?.dir === 'ew' && isRoad(g, x, y) && isRoad(g, x - 2, y) && isRoad(g, x + 2, y)) {
          const out = g.slice();
          out[y * W + x] = { n: NAMES.water, c: '#3a6ea5' };
          return { g: out, x, y };
        }
    throw new Error('no road to cut');
  };

  it('takes a cut road back to the junctions on both sides, keeping the junctions', () => {
    const { g, x, y } = cut(gen(0, key));
    expect(stubs(g).length).toBeGreaterThan(0);
    const trimmed = trimRoadStubs(g, key, look);
    expect(stubs(trimmed)).toEqual([]);
    for (let i = 0; i < g.length; i++)
      if (kindAt(i % W, Math.floor(i / W))?.dir === 'junction') expect(trimmed[i]).toBe(g[i]); // junctions stay
    expect(trimmed[y * W + x - 1]).toMatchObject({ n: NAMES.grass, label: 'verge' });
  });

  it('keeps a road running off the street, unless the street next door shows it cut', () => {
    const g = gen(0, key);
    expect(trimRoadStubs(g, key, look)).toEqual(g); // nothing cut: nothing changes
    // an east-west road reaching the east edge, cut just inside the street to the east
    const y = [...Array(rows).keys()].find((r) => kindAt(W - 1, r)?.dir === 'ew' && isRoad(g, W - 1, r));
    const east = gen(0, key).slice();
    east[y * W + 0] = { n: NAMES.water, c: '#3a6ea5' };
    const trimmed = trimRoadStubs(g, key, look, (dx, dy) => (dx === 1 && dy === 0 ? east : null));
    expect(trimmed[y * W + W - 1].label).toBe('verge');
    expect(trimRoadStubs(g, key, look, () => null)[y * W + W - 1]).toBe(g[y * W + W - 1]); // unknown: carries on
  });

  it('leaves no road stopping short in a block on real streets, cut by coast, gardens or interchanges', () => {
    const SYS = [
      { x: 12, y: 8 },
      { x: 25, y: 14 },
      { x: 19, y: 9 },
      { x: 11, y: 6 },
    ];
    const world = { root: ORIGINAL, small: true, multiverses: [ORIGINAL], realms: {}, views: {}, path: SYS };
    for (const at of [
      { x: 0, y: 21 },
      { x: 0, y: 5 },
      { x: 12, y: 13 },
      { x: 26, y: 13 },
    ]) {
      const view = buildView(world, ORIGINAL, SYS.concat(at));
      const f = streetFrame(view.seed);
      const left = [];
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < W; x++) {
          const k = roadKind(f.gx0 + x, f.gy0 + y);
          if (!isRoad(view.g, x, y) || !k || k.dir === 'junction') continue;
          for (const [dx, dy] of k.dir === 'ns'
            ? [
                [0, 1],
                [0, -1],
              ]
            : [
                [1, 0],
                [-1, 0],
              ]) {
            const [nx, ny] = [x + dx, y + dy];
            if (nx >= 0 && ny >= 0 && nx < W && ny < rows && !isRoad(view.g, nx, ny)) left.push([at, x, y]);
          }
        }
      expect(left).toEqual([]);
    }
  }, 20000); // builds full streets with their neighbours' ground
});
