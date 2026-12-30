// Port highways (portRoutes.js): every sea port and airport of real land has a road of 8 or 10 lanes to the nearest highway.
import { describe, expect, it } from 'vitest';
import {
  W,
  SPAN,
  HIGHWAY_EVERY,
  MAIN_EVERY,
  cellRow,
  isRoadOpen,
  landCell,
  landKindAt,
  medianOf,
  roadPos,
  roadWidthAt,
  windowBase,
} from './world.js';
import { ORIGINAL, seedKey } from './realms.js';
import { planetAirports } from './airports.js';
import { planetPorts } from './ports.js';
import { planetCoastalNetwork } from './highways.js';
import { PORT_WIDTH, crossesRoute } from './portRoutes.js';
import { STATION_DEPTH } from './portStations.js';

const mod = (v, n) => ((v % n) + n) % n;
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
  [18, 23],
  [22, 17],
  [3, 6],
  [16, 10],
];
const sitesOf = (x, y) => {
  const base = windowBase(PLANET, { x, y });
  return [...planetAirports(base), ...planetPorts(base)].map((site) => ({ site, base }));
};
const all = WINDOWS.flatMap(([x, y]) => sitesOf(x, y));
const other = (axis) => (axis === 'x' ? 'y' : 'x');
// the middle of stretch m of the other axis, as world.js counts a road's stretches
const middleOf = (m, axis) => Math.floor((roadPos(m, axis) + roadPos(m + 1, axis)) / 2) + 1;

describe('port highways', () => {
  it('run from every port and airport of real land, straight to the road of the nearest highway', () => {
    expect(all.filter(({ site }) => site.route).length).toBeGreaterThan(8);
    expect(new Set(all.map(({ site }) => site.route?.kind))).toEqual(new Set(['airport', 'port']));
    for (const { site, base } of all) {
      const r = site.route;
      expect(r, `${base} ${site.id}`).toBeTruthy();
      expect(mod(r.index, MAIN_EVERY)).not.toBe(0); // a side road made wide, never a main road
      expect(mod(r.dest, r.axis === 'x' ? HIGHWAY_EVERY.ew : HIGHWAY_EVERY.ns)).toBe(0);
      expect([PORT_WIDTH.town, PORT_WIDTH.country]).toContain(r.width);
      expect(Math.abs(r.end - r.edge)).toBeGreaterThan(STATION_DEPTH + 10); // room for its station and the crossing
      // land all the way, no sea, lake, mountain or ice under it
      const middle = roadPos(r.index, r.axis) + 1;
      for (let along = r.edge + r.way; r.way * (r.end - along) >= 0; along += r.way * 3) {
        const [gx, gy] = r.axis === 'x' ? [middle, along] : [along, middle];
        expect(['sand', 'forest', 'hills']).toContain(landKindAt(base, gx, gy));
      }
    }
  });

  it('have 8 or 10 lanes, with an island between the way in and the way out, and stay open all the way', () => {
    let stretches = 0;
    for (const { site, base } of all) {
      const r = site.route;
      for (let m = r.from; m <= r.to; m++) {
        stretches++;
        const width = roadWidthAt(r.index, r.axis, middleOf(m, other(r.axis)), base);
        expect(width).toBe(r.width);
        expect([8, 10]).toContain(width - medianOf(width));
        expect(medianOf(width)).toBe(2);
        expect(isRoadOpen(base, r.axis, r.index, m)).toBe(true);
      }
    }
    expect(stretches).toBeGreaterThan(20);
  });

  it('cross no other port or airport', () => {
    for (const { site, base } of all)
      for (const o of [...planetAirports(base), ...planetPorts(base)])
        if (o !== site) expect(crossesRoute(site.route, o)).toBe(false);
  });

  it('are the same from every window that sees the port', () => {
    let compared = 0;
    for (const { site, base } of all) {
      const { col, row } = landCell(base, cellRow(base, site.gy) * W + mod(Math.floor(site.gx / W), W));
      const [x, y] = [Math.floor(col / SPAN), Math.floor(row / SPAN)];
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
        [-1, 0],
      ]) {
        const near = sitesOf(x + dx, y + dy).find(
          ({ site: o }) => o.gx === site.gx && o.gy === site.gy && o.route?.kind === site.route.kind,
        );
        if (!near) continue;
        compared++;
        const pick = ({ axis, index, edge, way, dest, width }) => ({ axis, index, edge, way, dest, width });
        expect(pick(near.site.route)).toEqual(pick(site.route));
      }
    }
    expect(compared).toBeGreaterThan(5);
  });

  it('get the highway’s ramps at the crossing where they fit there', () => {
    let atCrossing = 0;
    for (const [x, y] of WINDOWS) {
      const base = windowBase(PLANET, { x, y });
      const net = planetCoastalNetwork(base, 1, false);
      for (const { site } of sitesOf(x, y)) {
        const r = site.route;
        const line = roadPos(r.dest, other(r.axis)) + 1;
        const cross = roadPos(r.index, r.axis) + 1;
        const axis = r.axis === 'x' ? 'ew' : 'ns';
        const on = net.accesses.filter(
          (a) =>
            a.stem.axis === axis && Math.abs(a.stem.centreGlobal - line) < 3 && Math.abs(a.at - cross) < 3,
        );
        atCrossing += on.length;
      }
    }
    expect(atCrossing).toBeGreaterThan(0);
  });
});
