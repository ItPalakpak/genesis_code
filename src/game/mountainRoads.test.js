import { describe, it, expect } from 'vitest';
import { W, H, NAMES, gen, streetFrame } from './world.js';
import { planetGround } from './mountains.js';
import { planetClimbs, onFootRoad, streetLift, mountainStreet, ROAD_GRADE } from './mountainRoutes.js';
import { smoothLine, climbLine, footLines, mountainRoadBoxes } from './mountainRoads.js';
import { streetLook } from './streetLook.js';
import { roadHeightAt } from './mountainRoutes.js';
import { groundHeights } from './solids.js';
import { streetTerrain } from './streetTerrain.js';

const BASE = 'road/planet';
const mountainStreets = planetGround(BASE)
  .flatMap((c, i) => (c.n === NAMES.mtn ? [`${BASE}/${i % W},${Math.floor(i / W)}`] : []))
  .filter((key) => streetLift(key));

describe('mountain roads', () => {
  it('round every bend and keep their ends', () => {
    const line = smoothLine([[0, 0, 0], [4, 0, 1], [4, 4, 2]]); // prettier-ignore
    expect(line[0]).toEqual([0, 0, 0]);
    expect(line.at(-1)).toEqual([4, 4, 2]);
    expect(line.some(([x, y]) => x === 4 && y === 0)).toBe(false); // the corner is cut
  });

  it('climb along a smooth line, never steeper than a road may be', () => {
    for (const { tiles } of planetClimbs(BASE)) {
      const line = climbLine(tiles);
      expect(line[0][2]).toBe(0); // from the foot road
      for (let k = 1; k < line.length; k++) {
        const long = Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]);
        expect(long).toBeLessThan(0.8); // no gaps
        expect(Math.abs(line[k][2] - line[k - 1][2])).toBeLessThanOrEqual(ROAD_GRADE * long + 1e-6);
      }
    }
  });

  it('run a town foot road down the middle of the foot band, round the mountain’s winding foot', () => {
    let pieces = 0;
    const offsets = new Set();
    for (const key of mountainStreets) {
      const frame = streetFrame(key);
      for (const [a, b] of footLines(frame, H)) {
        const [gx, gy] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        expect(onFootRoad(BASE, Math.floor(gx), Math.floor(gy))).toBe(true);
        pieces++;
      }
      // the foot band lies a different way in from the tile's edge from place to place: it winds
      for (let x = 0; x < W; x++)
        for (let y = 0; y < H; y++)
          if (onFootRoad(BASE, frame.gx0 + x, frame.gy0 + y))
            offsets.add(Math.min(x, y, W - 1 - x, H - 1 - y));
    }
    expect(pieces).toBeGreaterThan(50);
    expect(offsets.size).toBeGreaterThan(3);
  });

  it('are asphalt with painted lines in towns and dirt trails on natural planets, in their own street', () => {
    let asphalt = 0,
      dirt = 0;
    for (const key of mountainStreets.slice(0, 8)) {
      for (const b of mountainRoadBoxes(key, H, false)) {
        expect(b.x).toBeGreaterThan(-1.5);
        expect(b.x).toBeLessThan(W + 1.5);
        expect(b.c === '#4a4a52' || b.c === '#f2f2ee').toBe(true);
        asphalt++;
      }
      for (const b of mountainRoadBoxes(key, H, true)) {
        expect(b.c).toBe('#8a7350');
        dirt++;
      }
    }
    expect(asphalt).toBeGreaterThan(0);
    expect(dirt).toBeGreaterThan(0);
  });

  it('leave the ground under them smooth: the tiles of a climb and of a town’s foot road are the mountainside’s', () => {
    let ribbons = 0,
      trodden = 0;
    for (const key of mountainStreets.slice(0, 8)) {
      const look = streetLook(key, 'earthlike', NAMES.mtn);
      for (const cell of mountainStreet(gen(0, key), key, look))
        if (cell.ribbon) {
          ribbons++;
          expect(look.park).toContain(cell.lawn);
        }
      for (const cell of mountainStreet(gen(0, key), key, look, true))
        if (cell.label === 'trail' && !cell.endsRoad) trodden++; // the foot trail, trodden like any other
    }
    expect(ribbons).toBeGreaterThan(0);
    expect(trodden).toBeGreaterThan(0);
  });

  it('lay the ground under a climb at the road’s height and meet the slopes round it without a step', () => {
    let checked = 0;
    for (const key of mountainStreets.slice(0, 10)) {
      const view = {
        g: mountainStreet(gen(0, key), key, streetLook(key, 'earthlike', NAMES.mtn)),
        seed: key,
      };
      const ramp = roadHeightAt(key);
      const groundOf = groundHeights(view, streetLift(key), ramp);
      const terrain = streetTerrain([{ dx: 0, dy: 0, g: view.g, groundOf, ramp }], key);
      for (let y = 1; y < H - 1; y++)
        for (let x = 1; x < W - 1; x++) {
          const a = terrain.tileAt(x, y);
          if (!a.climb) continue;
          expect(terrain.heightIn(a, x + 0.5, y + 0.5)).toBeCloseTo(a.top, 6); // the road, at its middle
          for (const [dx, dy] of [
            [1, 0],
            [0, 1],
            [-1, 0],
            [0, -1],
          ]) {
            // prettier-ignore
            const b = terrain.tileAt(x + dx, y + dy);
            if (!b?.land) continue;
            for (const s of [0.1, 0.5, 0.9]) {
              const [px, py] = dx ? [x + (dx > 0 ? 1 : 0), y + s] : [x + s, y + (dy > 0 ? 1 : 0)];
              expect(terrain.heightIn(a, px, py)).toBeCloseTo(terrain.heightIn(b, px, py), 6);
              checked++;
            }
          }
        }
    }
    expect(checked).toBeGreaterThan(100);
  });
});
