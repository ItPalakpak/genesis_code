// Port stations (portStations.js): where each port highway ends, vehicles drop off, turn round, pick up and drive back out.
import { describe, expect, it } from 'vitest';
import { H, W, windowBase } from './world.js';
import { KERB_COLOUR, streetRoads } from './roads.js';
import { ORIGINAL, buildView, neighbourStreets, seedKey } from './realms.js';
import { planetAirports, airportBoxes } from './airports.js';
import { planetPorts, portBoxes } from './ports.js';
import { makeTraffic, regionOf, stepTraffic } from './traffic.js';
import {
  DWELL,
  LANE_GAP,
  STATION_DEPTH,
  fromStation,
  lanesOf,
  stationLoops,
  stationPart,
  toStation,
} from './portStations.js';

const DRAVEDRA = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 25, y: 0 },
]; // Type I
const PLANET = seedKey({}, ORIGINAL, DRAVEDRA);
const WINDOWS = [
  [5, 10],
  [17, 5],
  [4, 7],
  [10, 19],
  [22, 17],
];
const routes = WINDOWS.flatMap(([x, y]) => {
  const base = windowBase(PLANET, { x, y });
  return [...planetAirports(base), ...planetPorts(base)].map((site) => site.route);
});
// the short port of window (5, 10): its station on the street west of it; an airport's station south of its fence
const PORT = { x: 5, y: 10, i: 0, j: 8 };
const AIRPORT = { x: 17, y: 5, i: 7, j: 6 };
const streetAt = (step) => {
  const path = DRAVEDRA.concat(step);
  const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path };
  const view = buildView(world, ORIGINAL, path);
  const near = [1, 2].flatMap((ring) => neighbourStreets(world, ORIGINAL, path, ring));
  return { view, traffic: makeTraffic(view.g, view.seed, 1, regionOf(view, near, 2)) };
};

describe('the station at a port highway’s end', () => {
  it('has a lane round the island for each lane of the way in, from it to the way out', () => {
    expect(routes.length).toBeGreaterThan(4);
    for (const route of routes) {
      const loops = stationLoops(route);
      expect(loops.length).toBe(lanesOf(route));
      for (const { k, points, stops } of loops) {
        const [first, last] = [points[0], points.at(-1)].map(([gx, gy]) => toStation(route, gx, gy));
        // it starts on the way in's lane k where the road ends, and ends on the way out's mirror of it
        expect(first.u).toBeCloseTo(0);
        expect(first.s).toBeCloseTo(1.5 + k);
        expect(last.u).toBeCloseTo(0);
        expect(last.s).toBeCloseTo(-1.5 - k);
        expect(stops.length).toBe(2);
        expect(stops[0]).toBeLessThan(stops[1]);
        // on the forecourt all the way, never on the island, and at most a tile between points
        for (const [n, [gx, gy]] of points.entries()) {
          const { u, s } = toStation(route, gx, gy);
          expect(u).toBeGreaterThanOrEqual(-1e-6);
          expect(u).toBeLessThan(STATION_DEPTH);
          if (n) expect(Math.hypot(gx - points[n - 1][0], gy - points[n - 1][1])).toBeLessThanOrEqual(1.01);
          const at = fromStation(route, u, s);
          if (u > 0.5) expect(stationPart(route, Math.floor(at.gx), Math.floor(at.gy))).toBe('forecourt');
        }
      }
    }
  });

  it('keeps its lanes far enough apart for a bus beside a car on the turn', () => {
    for (const route of routes.slice(0, 3)) {
      const loops = stationLoops(route);
      for (let k = 1; k < loops.length; k++)
        for (const [ax, ay] of loops[k].points) {
          const nearest = Math.min(...loops[k - 1].points.map(([bx, by]) => Math.hypot(ax - bx, ay - by)));
          const { u } = toStation(route, ax, ay);
          if (u > 13) expect(nearest).toBeGreaterThan(LANE_GAP - 0.05); // past where the lanes swing out from the road
        }
    }
  });

  it('is part of the port or the airport, paved, and drawn there', () => {
    for (const step of [PORT, AIRPORT]) {
      const { view } = streetAt(step);
      const station = view.g.filter((cell) => cell.port === 'station' || cell.airport === 'station');
      expect(station.length, JSON.stringify(step)).toBeGreaterThan(200);
      expect(station.some((cell) => cell.label.endsWith(' station'))).toBe(true); // the island
      const forecourt = station.filter((cell) => cell.label.endsWith('forecourt'));
      expect(forecourt.every((cell) => cell.private && cell.noTree)).toBe(true);
      expect(forecourt.filter((cell) => cell.endsRoad).length).toBeGreaterThanOrEqual(6); // the road's mouth, here
      const boxes = (step === PORT ? portBoxes : airportBoxes)(view.seed, 1, H);
      expect(boxes.some((b) => b.mat === 'glass' && b.h > 2)).toBe(true); // the hall's glass sides
    }
  });

  it('takes every vehicle round: in, a stop to drop off, round the island, a stop to pick up, and out', () => {
    for (const step of [PORT, AIRPORT]) {
      const { traffic } = streetAt(step);
      const loops = new Set(traffic.lanes.map((lane, li) => (lane.stops ? li : -1)).filter((li) => li >= 0));
      expect(loops.size, JSON.stringify(step)).toBeGreaterThanOrEqual(4);
      const seen = new Map(); // vehicle → { stood (seconds standing at a kerb), done, out }
      for (let t = 0; t < 180; t += 0.5) {
        stepTraffic(traffic, t, 0.5);
        for (const v of traffic.vehicles) {
          if (v.off) continue;
          const lane = traffic.lanes[v.lane];
          if (loops.has(v.lane)) {
            const s = seen.get(v) ?? { stood: 0, done: 0, out: false, from: v.p };
            if (v.v < 0.01 && lane.stops.some((at) => Math.abs(at - v.p) < 0.1)) s.stood += 0.5;
            s.done = Math.max(s.done, v.kerb?.done ?? 0);
            seen.set(v, s);
          } else if (seen.has(v)) seen.get(v).out = true;
        }
      }
      const round = [...seen.values()].filter((s) => s.from < 2 && s.done === 2 && s.out); // all the way round
      expect(round.length, JSON.stringify(step)).toBeGreaterThan(10);
      for (const s of round) expect(s.stood).toBeGreaterThanOrEqual(2 * DWELL[0] - 1);
    }
  }, 120_000);
});

describe('port, airport and station paving', () => {
  // Rex (2027-01-02): a white strip of kerb with lamps ran across a station's paving, along the road the grid has there
  // at the edge between two streets; the same at the edges of the yards, quays and airfields, and across the station's mouth
  it('has no kerb or street lamp on it', () => {
    const streets = [
      { ...PORT },
      { ...PORT, j: PORT.j + 1 },
      { ...PORT, i: PORT.i + 1 },
      { ...PORT, i: PORT.i + 1, j: PORT.j + 1 },
      { ...AIRPORT },
      { ...AIRPORT, i: AIRPORT.i - 1, j: AIRPORT.j - 2 },
      { ...AIRPORT, j: AIRPORT.j - 3 },
    ];
    let paved = 0;
    for (const step of streets) {
      const path = DRAVEDRA.concat(step);
      const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path };
      const { g, seed } = buildView(world, ORIGINAL, path);
      const isPaved = (b) => {
        const cell = g[Math.floor(b.z) * W + Math.floor(b.x)];
        return Boolean(cell && (cell.port || cell.airport));
      };
      paved += g.filter((cell) => cell.port || cell.airport).length;
      const { boxes, parts } = streetRoads(g, seed);
      const kerbs = boxes.filter((b) => b.c === KERB_COLOUR && b.y === 0 && b.h === 0.05 && isPaved(b));
      expect(kerbs, JSON.stringify(step)).toEqual([]);
      const lamps = parts.filter((p) => p.name === 'Street lamp' && isPaved({ x: p.x + 0.5, z: p.y + 0.5 }));
      expect(lamps, JSON.stringify(step)).toEqual([]);
    }
    expect(paved).toBeGreaterThan(4000);
  });
});
