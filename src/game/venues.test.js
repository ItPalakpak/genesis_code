// Stadiums, arenas and race tracks (venues.js), bus stops (busStops.js), roadside stops (roadside.js), the open port gates
// (portStations.js) and the life at all of them (venueLife.js).
import { describe, expect, it } from 'vitest';
import { W, H, streetFrame } from './world.js';
import { ORIGINAL, buildView } from './realms.js';
import { realFrame } from './blocks.js';
import { venuesIn, venueBoxesIn, designVenue, venueColours, trackPoint, lapOf, venueShape, VENUE_SIZES } from './venues.js'; // prettier-ignore
import { busStopsIn, busStopBoxes, stopPoint, STOP_LENGTH } from './busStops.js';
import { sitesIn, siteBoxes, SITES, FRONT } from './roadside.js';
import { venueLife, stopLife, siteLife } from './venueLife.js';
import { stationBoxes, entranceGap, ARCH_AT } from './portStations.js';
import { planetPorts, portFittings } from './ports.js';
import { planetAirports, airportFittings } from './airports.js';
import { CAR_PARK, carParks } from './parking.js';
import { rng } from './world.js';

const PLANET = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 25, y: 0 },
]; // Type I
const world = { realms: {}, views: {}, small: false, multiverses: [ORIGINAL] };
const view = (x, y, i, j) => buildView(world, ORIGINAL, PLANET.concat({ x, y, i, j }));
const STREETS = [
  [31, 15],
  [20, 18],
  [12, 8],
];
const firstCell = ([x, y]) => view(x, y, 0, 0);
const wholeStreet = (v) => {
  const f = streetFrame(v.seed);
  return [f.base, f.gx0, f.gy0, W * 11, H * 11];
};

describe('stadiums, arenas and race tracks', () => {
  const found = new Map();
  for (const [x, y] of STREETS)
    for (let i = 0; i < 11; i += 2)
      for (let j = 0; j < 11; j += 2) {
        const v = view(x, y, i, j);
        for (const { X0, Y0, venue } of venuesIn(v.seed)) found.set(venue.id, { X0, Y0, venue, v });
      }
  it('stand here and there, in town and out, each on its own level, open, dry rectangle', () => {
    expect(found.size).toBeGreaterThan(3);
    for (const { venue } of found.values()) {
      const [L, S] = venue.along === 'u' ? [venue.rect.w, venue.rect.h] : [venue.rect.h, venue.rect.w];
      const { least, most } = VENUE_SIZES[venue.kind];
      expect(L).toBeGreaterThanOrEqual(least[0]);
      expect(S).toBeGreaterThanOrEqual(least[1]);
      expect(L).toBeLessThanOrEqual(most[0]);
      expect(S).toBeLessThanOrEqual(L);
    }
    expect(new Set([...found.values()].map(({ venue }) => venue.kind)).size).toBeGreaterThan(1);
  });
  it('are laid whole where a cell has them, and their boxes stand on their own ground', () => {
    for (const { X0, Y0, venue, v } of found.values()) {
      const f = realFrame(v.seed);
      const { rect } = venue;
      const tiles = [];
      for (let y = rect.v; y < rect.v + rect.h; y++)
        for (let x = rect.u; x < rect.u + rect.w; x++) {
          const [lx, ly] = [X0 + x - f.ox, Y0 + y - f.gy0];
          if (lx >= 0 && ly >= 0 && lx < W && ly < H) tiles.push(v.g[ly * W + lx]);
        }
      // all or none of it here
      const laid = tiles.filter((c) => c.venue === venue.kind).length;
      expect([0, tiles.length]).toContain(laid);
      for (const b of venueBoxesIn(v.g, v.seed))
        expect(v.g[Math.floor(b.z) * W + Math.floor(b.x)].venue).toBeTruthy();
    }
  });
  it('have pitches, stands, fans, tracks and grandstands, inside their rectangles', () => {
    const r = rng(7);
    for (const kind of Object.keys(VENUE_SIZES))
      for (const [L, S] of [VENUE_SIZES[kind].least, VENUE_SIZES[kind].most, [12, 10]]) {
        const boxes = designVenue(kind, L, S, venueColours(r));
        expect(boxes.length).toBeGreaterThan(30);
        for (const b of boxes) {
          expect(b.x - b.w / 2).toBeGreaterThanOrEqual(-0.7);
          expect(b.x + b.w / 2).toBeLessThanOrEqual(L + 0.7);
          expect(b.z - b.d / 2).toBeGreaterThanOrEqual(-0.7);
          expect(b.z + b.d / 2).toBeLessThanOrEqual(S + 0.7);
        }
      }
  });
  it('race cars stay on the track all the way round', () => {
    const shape = venueShape('raceTrack', 50, 30);
    const lap = lapOf(shape);
    for (let d = 0; d < lap; d += 0.5)
      for (const off of [-0.4, 0, 0.4]) {
        const p = trackPoint(shape, d, off * shape.tw);
        const inX = Math.max(shape.xs0 - p.x, 0, p.x - shape.xs1);
        const r = Math.hypot(inX, p.z - shape.cz);
        expect(r).toBeLessThanOrEqual(shape.R + 1e-6);
        expect(r).toBeGreaterThanOrEqual(shape.R - shape.tw - 1e-6);
      }
  });
  it('players run the way they face, and watch the ball while they hardly move (no moonwalks)', () => {
    let [running, checked] = [0, 0];
    for (const { venue } of found.values()) {
      if (venue.kind !== 'stadium') continue;
      for (let t = 50; t < 110; t += 0.5) {
        const [now, next] = [venueLife(venue, t), venueLife(venue, t + 0.05)];
        now.people.slice(0, 23).forEach((p, k) => {
          const q = next.people[k]; // the players and the referee come first, the fans after them
          const speed = Math.hypot(q.x - p.x, q.z - p.z) / 0.05;
          if (!p.walking || speed < 0.2 || speed > 3) return;
          running++;
          const way = Math.atan2(q.z - p.z, q.x - p.x);
          if (Math.abs(Math.atan2(Math.sin(p.face - way), Math.cos(p.face - way))) < Math.PI / 3) checked++;
        });
      }
    }
    expect(running).toBeGreaterThan(100);
    expect(checked / running).toBeGreaterThan(0.97);
  });
  it('a match, a race and the fans move with the clock', () => {
    for (const { venue } of found.values()) {
      const [a, b] = [venueLife(venue, 100), venueLife(venue, 101)];
      expect(a.people.length).toBeGreaterThan(0);
      if (venue.kind === 'stadium') expect(a.people.length).toBeGreaterThanOrEqual(23); // two sides, keepers, referee
      if (venue.kind === 'raceTrack') expect(a.things.length).toBeGreaterThanOrEqual(8);
      expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
      for (const p of [...a.people, ...a.things]) {
        expect(p.x).toBeGreaterThan(-1);
        expect(p.z).toBeGreaterThan(-1);
        expect(p.x).toBeLessThan(venue.rect.w + 1);
        expect(p.z).toBeLessThan(venue.rect.h + 1);
      }
    }
  });
});

describe('bus stops', () => {
  const stops = STREETS.flatMap((s) => busStopsIn(...wholeStreet(firstCell(s))));
  it('stand on the kerbs of the main roads, mid-block, some of them stations', () => {
    expect(stops.length).toBeGreaterThan(5);
    expect(stops.some((s) => s.kind === 'station')).toBe(true);
    for (const s of stops) {
      expect(s.index % 8).toBe(0);
      expect(s.to - s.from).toBe(STOP_LENGTH[s.kind]);
      expect(busStopBoxes(s, 0, 0).length).toBeGreaterThan(5);
    }
  });
  it('have people waiting, getting off a bus that stands there and getting on', () => {
    const stop = stops[0];
    const waiting = stopLife(stop, 10, null);
    expect(waiting.length).toBeGreaterThan(0);
    expect(waiting.every((p) => !p.walking)).toBe(true);
    const arriving = stopLife(stop, 11, { since: 10 }); // a second after it stopped: those getting off
    expect(arriving.some((p) => p.walking)).toBe(true);
    const later = stopLife(stop, 40, { since: 10 }); // half a minute on: everyone waiting has got on
    expect(later.length).toBeLessThan(waiting.length + 1);
  });
  it('those waiting face the road, and those walking face the way they go', () => {
    for (const stop of stops) {
      // the kerb as a line: waiting people step toward it
      const [k0, k1] = [stopPoint(stop, 0, 0), stopPoint(stop, 1, 0)];
      const fromKerb = ([x, z]) => Math.abs((k1[0] - k0[0]) * (z - k0[1]) - (k1[1] - k0[1]) * (x - k0[0]));
      for (const p of stopLife(stop, 10, null)) {
        const ahead = [p.x + Math.cos(p.face) * 0.1, p.z + Math.sin(p.face) * 0.1];
        expect(fromKerb(ahead)).toBeLessThan(fromKerb([p.x, p.z]));
      }
      for (let e = 0; e < 20; e += 0.5) {
        const [now, next] = [stopLife(stop, 10 + e, { since: 10 }), stopLife(stop, 10.05 + e, { since: 10 })];
        if (now.length !== next.length) continue;
        now.forEach((p, k) => {
          const q = next[k];
          if (!p.walking || !q.walking || Math.hypot(q.x - p.x, q.z - p.z) < 1e-4) return;
          const way = Math.atan2(q.z - p.z, q.x - p.x);
          expect(Math.abs(Math.atan2(Math.sin(p.face - way), Math.cos(p.face - way)))).toBeLessThan(0.05);
        });
      }
    }
  });
});

describe('roadside stops', () => {
  const sites = STREETS.flatMap((s) => sitesIn(...wholeStreet(firstCell(s))));
  it('are along the main roads, with a car park in front that the traffic can drive into', () => {
    expect(sites.length).toBeGreaterThan(3);
    for (const s of sites) {
      expect(Object.keys(SITES)).toContain(s.kind);
      expect(siteBoxes(s, 0, 0).length).toBeGreaterThan(5);
    }
    // a cell with one: its front is car park, with gates onto the road
    let checked = 0;
    for (const site of sites.slice(0, 6)) {
      const f0 = streetFrame(firstCell(STREETS[0]).seed);
      const [gx, gy] = site.axis === 'x' ? [site.pave, site.from + 2] : [site.from + 2, site.pave];
      for (const [x, y] of STREETS) {
        const base = streetFrame(view(x, y, 0, 0).seed);
        const [i, j] = [Math.floor((gx - base.gx0) / W), Math.floor((gy - base.gy0) / H)];
        if (i < 0 || j < 0 || i > 10 || j > 10) continue;
        const v = view(x, y, i, j);
        const fr = streetFrame(v.seed);
        if (fr.base !== f0.base && fr.base !== base.base) continue;
        const cell = v.g[(gy - fr.gy0) * W + (gx - fr.gx0)];
        if (cell?.site !== site.kind) continue;
        expect(cell.label).toBe(CAR_PARK);
        expect(carParks(v.g, W, fr).some((p) => p.gates.length)).toBe(true);
        checked++;
        break;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
  it('have customers coming and going', () => {
    for (const site of sites) {
      const a = siteLife(site, 5);
      const b = siteLife(site, 9);
      expect(JSON.stringify(a) === JSON.stringify(b) && a.people.length > 0).toBe(false);
      expect(FRONT).toBe(4);
    }
  });
});

describe('the way from a port highway into its port', () => {
  it('is open across the whole station, under an arch with guards', () => {
    const base = streetFrame(firstCell(STREETS[0]).seed).base;
    const ports = planetPorts(base).filter((p) => p.route);
    const airports = planetAirports(base).filter((a) => a.route);
    expect(ports.length + airports.length).toBeGreaterThan(0);
    for (const site of [...ports, ...airports]) {
      const boxes = stationBoxes(site.route);
      const tall = boxes.filter((b) => b.y >= 3.5 && b.h >= 0.6); // the arch's beam
      expect(tall.length).toBeGreaterThan(0);
      const gap = entranceGap(site.route);
      expect(gap.hi - gap.lo).toBeGreaterThan(site.route.width);
      expect(ARCH_AT).toBeGreaterThan(30);
    }
    // no fence post or rail inside an airport's gap
    for (const a of airports) {
      const gap = entranceGap(a.route);
      const fence = airportFittings(a, base).filter(
        (b) => b.mat === 'metal' && b.h <= 1.2 && Math.abs(b.z - (a.h - 0.15)) < 0.2,
      );
      for (const b of fence) {
        const [u0, u1] = [b.x - b.w / 2, b.x + b.w / 2];
        const [g0, g1] = [
          (((gap.lo - a.gx) % 1600) + 1600) % 1600,
          ((((gap.lo - a.gx) % 1600) + 1600) % 1600) + gap.hi - gap.lo,
        ];
        expect(u1 <= g0 + 0.01 || u0 >= g1 - 0.01).toBe(true);
      }
    }
    for (const p of ports) expect(portFittings(p, base).length).toBeGreaterThan(0);
  });
});
