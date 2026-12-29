import { describe, it, expect } from 'vitest';
import { gen, NAMES, W, H } from './world.js';
import { areaRound, townsRound } from './testStreets.js';
import { TRAIL } from './streetLook.js';
import { streetStructures } from './structures.js';
import { LEVEL } from './highways.js';
import { planetPorts, portAt, isByCranes, CRANE } from './ports.js';
import {
  makeSkyTraffic,
  stepSky,
  skySpot,
  SKY_LEVEL,
  SKY_FROM,
  SKY_PARTS,
  SKY_VEHICLES,
  SKY_COLOURS,
} from './skyTraffic.js';

// Traffic areas (5 × 5 streets) with much city, on a city's edge, and in open country, each with its planet and street.
const PLACES = ['p3', 'p7', 'p2', 'p6'].map((base) => {
  const spots = [];
  for (let y = 2; y < 23; y++)
    for (let x = 0; x < W; x++) spots.push({ base, x, y, towns: townsRound(base, x, y) });
  const most = spots.reduce((a, b) => (b.towns > a.towns ? b : a));
  return [most, spots.find((q) => q.towns === 4), spots.find((q) => q.towns === 0)];
});
const [TOWNS, EDGES, COUNTRY] = [0, 1, 2].map((k) => PLACES.map((q) => q[k]));
const areas = new Map(); // made once: nothing changes them
const areaAt = (place) => {
  if (!areas.has(place)) areas.set(place, areaRound(place.base, place.x, place.y));
  return areas.get(place);
};
const skyAt = (place, civ) => {
  const { base, x, y } = place;
  const area = areaAt(place);
  return makeSkyTraffic(gen(0, `${base}/${x},${y}`), `${base}/${x},${y}`, civ, area);
};
const run = (sky, seconds, dt, look) => {
  for (let t = 0; t < seconds; t += dt) {
    stepSky(sky, dt);
    look(t);
  }
};

// A flying vehicle as a box: its spot (bottom height, heading) and size. Two boxes meet when their heights overlap
// and their footprints (rectangles turned to the heading) overlap: separating-axis test on the four edge directions.
const boxOf = (sky, v) => {
  const [len, height, width] = SKY_VEHICLES[v.type].size;
  return { ...skySpot(sky, v), len, height, width };
};
const corners = (b) => {
  const c = Math.cos(b.yaw),
    s = Math.sin(b.yaw);
  return [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ].map(([i, j]) => [
    b.x + (c * i * b.len) / 2 - (s * j * b.width) / 2,
    b.y + (s * i * b.len) / 2 + (c * j * b.width) / 2,
  ]);
};
function meet(a, b) {
  if (a.h + a.height <= b.h || b.h + b.height <= a.h) return false;
  const ca = corners(a),
    cb = corners(b);
  for (const yaw of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
    const along = (p) => p[0] * Math.cos(yaw) + p[1] * Math.sin(yaw);
    const pa = ca.map(along),
      pb = cb.map(along);
    if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
  }
  return true;
}

describe('makeSkyTraffic', { timeout: 60_000 }, () => {
  it('flies only from Type II, never on natural streets or trails', () => {
    const { base, x, y } = TOWNS[0];
    const key = `${base}/${x},${y}`;
    const g = gen(0, key);
    const area = areaAt(TOWNS[0]);
    expect(SKY_FROM).toBe(2);
    expect(makeSkyTraffic(g, key, 1, area).vehicles).toEqual([]);
    expect(makeSkyTraffic(g, key, null, area).vehicles).toEqual([]);
    const trails = g
      .map((c) => (c.n === NAMES.road ? { ...c, ...TRAIL } : c))
      .concat({ ...TRAIL, n: NAMES.road });
    expect(makeSkyTraffic(trails, key, 4).vehicles).toEqual([]);
    expect(makeSkyTraffic(g, key, 2, area).vehicles.length).toBeGreaterThan(0);
  });

  it('adds a second, higher tier from Type III', () => {
    const tiers = (civ) => new Set(skyAt(TOWNS[0], civ).lanes.map((l) => l.tier)).size;
    expect(tiers(2)).toBe(1);
    expect(tiers(3)).toBe(2);
  });

  it('keeps every lane in a city, over a road, above the highways', () => {
    for (const place of [...TOWNS, ...EDGES]) {
      const sky = skyAt(place, 3);
      expect(sky.lanes.length).toBeGreaterThan(0);
      for (const lane of sky.lanes) {
        expect(lane.h).toBeGreaterThan(LEVEL.ew + 1);
        for (let k = lane.from + 0.5; k < lane.from + lane.length; k += 3) {
          const [x, y] = lane.axis === 'ns' ? [lane.across, k] : [k, lane.across];
          expect(sky.isTown(x, y)).toBe(true);
          expect([NAMES.road, NAMES.water]).toContain(sky.g[Math.floor(y) * sky.cols + Math.floor(x)].n); // over the road (or where it runs as water)
        }
      }
    }
    expect(SKY_LEVEL.ew - SKY_LEVEL.ns).toBeGreaterThanOrEqual(1.5); // crossing lanes pass a truck's height apart
  });

  it('has no lanes in open country: cars cross it in any direction, not along the road grid', () => {
    const yaws = [];
    for (const place of COUNTRY) {
      const sky = skyAt(place, 3);
      expect(sky.lanes).toEqual([]);
      expect(sky.vehicles.length).toBeGreaterThan(4);
      run(sky, 40, 0.5, () => {
        for (const v of sky.vehicles) if (!v.off) yaws.push(skySpot(sky, v).yaw);
      });
    }
    const slanted = yaws.filter((yaw) => Math.abs(Math.sin(2 * yaw)) > 0.2); // over 6° off both axes
    expect(slanted.length).toBeGreaterThan(yaws.length * 0.6);
    const quarters = new Set(yaws.map((yaw) => Math.floor((yaw + 2 * Math.PI) / (Math.PI / 4)) % 8));
    expect(quarters.size).toBe(8); // every way round
  });

  it('keeps the sky open: a few cars far apart at Type II, tidy streams from Type III', () => {
    const perStreet = (civ, places) => {
      const skies = places.map((q) => skyAt(q, civ));
      return skies.reduce((n, sky) => n + sky.vehicles.length, 0) / skies.length / 25;
    };
    for (const places of [TOWNS, COUNTRY]) {
      expect(perStreet(2, places)).toBeLessThan(8);
      expect(perStreet(3, places)).toBeLessThan(25);
      expect(perStreet(3, places)).toBeGreaterThan(perStreet(2, places));
    }
    for (const place of TOWNS) {
      const lanes = skyAt(place, 3).vehicles.filter((v) => !v.free && !v.off);
      for (const v of lanes)
        for (const o of lanes)
          if (o !== v && o.lane === v.lane)
            expect(Math.abs(o.p - v.p) - (o.len + v.len) / 2).toBeGreaterThanOrEqual(6);
    }
  });

  it('has parts with known colours for every flying vehicle', () => {
    for (const type of Object.keys(SKY_VEHICLES))
      for (const part of SKY_PARTS[type]) expect(part[5] === 'body' || SKY_COLOURS[part[5]]).toBeTruthy();
  });
});

describe('stepSky', { timeout: 60_000 }, () => {
  it('keeps gaps, turns at crossings and settles at the new lane height', () => {
    const sky = skyAt(TOWNS[0], 2);
    const kept = new Map(); // since when each car has been in its lane
    let turned = 0;
    run(sky, 60, 0.1, (t) => {
      const inLanes = sky.vehicles.filter((v) => !v.free && !v.off);
      for (const v of sky.vehicles) if (v.free || v.off) kept.delete(v);
      for (const v of inLanes) {
        const c = kept.get(v);
        if (!c || c.lane !== v.lane) {
          if (c && sky.lanes[c.lane].axis !== sky.lanes[v.lane].axis) turned++;
          kept.set(v, { lane: v.lane, at: t });
        } else if (t - c.at > 2) expect(v.h).toBeCloseTo(sky.lanes[v.lane].h, 5); // a climb takes under 1.4 s
        for (const o of inLanes)
          if (o !== v && o.lane === v.lane) expect(Math.abs(o.p - v.p)).toBeGreaterThan((v.len + o.len) / 2);
      }
    });
    expect(turned).toBeGreaterThan(0);
  });

  it('keeps to the lanes over a city and takes off across country where it ends, and back', () => {
    let left = 0,
      came = 0;
    for (const place of [...EDGES, ...TOWNS]) {
      const sky = skyAt(place, 3);
      const was = new Map();
      run(sky, 90, 0.2, () => {
        for (const v of sky.vehicles) {
          const now = v.off ? 'off' : v.free ? 'free' : 'lane';
          if (was.get(v) === 'lane' && now === 'free') left++;
          if (was.get(v) === 'free' && now === 'lane') came++;
          was.set(v, now);
          if (now !== 'free') continue;
          const { x, y, yaw } = skySpot(sky, v);
          // still over the city: only on the last stretch of its lane, straight along it
          if (sky.isTown(x, y)) expect(Math.abs(Math.sin(2 * yaw))).toBeLessThan(0.05);
        }
      });
    }
    expect(left).toBeGreaterThan(20);
    expect(came).toBeGreaterThan(5);
  });

  it('never lets two flying vehicles touch, in the lanes, turning between heights or crossing the country', () => {
    for (const place of [...EDGES, ...TOWNS.slice(0, 2), ...COUNTRY.slice(0, 2)])
      for (const civ of [2, 3]) {
        const sky = skyAt(place, civ);
        run(sky, 60, 0.1, (t) => {
          const flying = sky.vehicles.filter((v) => !v.off).map((v) => boxOf(sky, v));
          for (let i = 0; i < flying.length; i++)
            for (let j = i + 1; j < flying.length; j++) {
              const [a, b] = [flying[i], flying[j]];
              if (Math.abs(a.x - b.x) > 4 || Math.abs(a.y - b.y) > 4 || Math.abs(a.h - b.h) > 1) continue; // far apart
              if (meet(a, b)) expect.unreachable(`vehicles touch at t=${t.toFixed(1)}`);
            }
        });
      }
  });

  it('keeps off a port, whose cranes stand as high as the lanes', () => {
    let near = 0;
    for (let i = 0; i < 40 && near < 4; i++)
      for (const p of planetPorts('p' + i)) {
        const [x, y] = [Math.floor(p.gx / W) + 1, Math.floor(p.gy / H) + 1];
        if (x < 2 || x > W - 3 || y < 2 || y > 23) continue;
        near++;
        const sky = skyAt({ base: 'p' + i, x, y }, 3);
        const { gx0, gy0 } = areaRound('p' + i, x, y, true).frame;
        for (const lane of sky.lanes)
          for (let k = lane.from + 0.5; k < lane.from + lane.length; k++) {
            const [gx, gy] = lane.axis === 'ns' ? [lane.across, k] : [k, lane.across];
            expect(portAt('p' + i, gx0 + gx, gy0 + gy)).toBe(null);
          }
        run(sky, 60, 0.5, () => {
          for (const v of sky.vehicles) {
            if (v.off) continue;
            const at = skySpot(sky, v);
            if (isByCranes('p' + i, gx0 + at.x, gy0 + at.y)) expect(at.h).toBeGreaterThan(CRANE.top + 2.4);
          }
        });
      }
    expect(near).toBeGreaterThanOrEqual(4);
  });

  it('moves smoothly from lane to open sky and back: nobody jumps or spins round', () => {
    for (const place of EDGES) {
      const sky = skyAt(place, 3);
      const before = new Map();
      run(sky, 60, 0.1, (t) => {
        for (const v of sky.vehicles) {
          if (v.off) {
            before.delete(v);
            continue;
          }
          const now = { ...skySpot(sky, v), free: !!v.free };
          const was = before.get(v);
          before.set(v, now);
          if (!was || !(was.free || now.free)) continue;
          expect(Math.hypot(now.x - was.x, now.y - was.y), `t=${t}`).toBeLessThan(1.3);
          expect(Math.abs(now.h - was.h), `t=${t}`).toBeLessThan(0.7);
          expect(Math.cos(now.yaw - was.yaw), `t=${t}`).toBeGreaterThan(0.9);
        }
      });
    }
  });

  it('flies over buildings only above the tallest, else over roads or open ground', () => {
    for (const place of [...TOWNS, ...EDGES, ...COUNTRY]) {
      const { base, x, y } = place;
      const key = `${base}/${x},${y}`;
      const g = gen(0, key);
      const tops = streetStructures(g, key, 3).structures.flatMap((s) => s.cubes.map((c) => c.y + c.s));
      const tallest = Math.max(0, ...tops);
      const sky = skyAt(place, 3);
      run(sky, 20, 0.5, () => {
        for (const v of sky.vehicles) {
          if (v.off) continue;
          const spot = skySpot(sky, v);
          if (spot.x < 0 || spot.y < 0 || spot.x >= sky.cols || spot.y >= 5 * H) continue;
          const cell = sky.g[Math.floor(spot.y) * sky.cols + Math.floor(spot.x)];
          if (cell.n === NAMES.bld) expect(spot.h).toBeGreaterThan(tallest);
        }
      });
    }
  });
});
