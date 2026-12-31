// Roadside stops along the main roads that carry the highways (Rex, 2026-12-31): gas stations, convenience stores, car washes and
// EV charging in town; gas stations, motels and truck stops (fuel for cars and trucks, a motel, a car wash, a diner with an
// arcade, EV chargers and a truck park) out in the country. Each takes a stretch of lots beside a kerb, mid-block, and the
// open land behind them; its front is a car park (parking.js CAR_PARK) that the traffic drives into, parks in and leaves
// (traffic.js), so cars come and go there as they do at a real one. What stands there is boxes in the roads.js format; who
// walks about there comes from venueLife.js. Planet-wide and seeded by the road, the kerb and the stretch, so every cell and
// street agrees. No DOM; nothing here is saved.
import {
  W,
  NAMES,
  MAIN_EVERY,
  SIDE_WIDTH,
  MAX_WIDTH,
  hs,
  isWindow,
  isDryLand,
  isInTown,
  plainBase,
  roadFloor,
  roadPos,
  roadWidthAt,
  streetLayout,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
} from './world.js';
import { landAt } from './mountainRoutes.js';
import { isKeptOut } from './keepOut.js';
import { CAR_PARK } from './parking.js';
import { busStopsIn, stopPoint, stopTile } from './busStops.js';

export const SITE_EVERY = 200; // tiles of a kerb between two tries at a roadside stop
export const FRONT = 4; // tiles of car park along the kerb: two rows of bays
// Each kind: its length along the road and depth from it (tiles), its label and what it is for.
export const SITES = {
  gas: { len: 16, deep: 12, label: 'gas station' },
  store: { len: 10, deep: 8, label: 'convenience store' },
  carWash: { len: 12, deep: 9, label: 'car wash' },
  charging: { len: 14, deep: 9, label: 'EV charging station' },
  motel: { len: 22, deep: 14, label: 'motel' },
  truckStop: { len: 36, deep: 20, label: 'truck stop' },
};
const IN_TOWN = ['gas', 'store', 'gas', 'carWash', 'charging', 'store'];
const OUT_OF_TOWN = ['gas', 'truckStop', 'motel', 'truckStop', 'gas'];
const CLEAR = 30; // tiles kept from a crossing road's edge: the highway's ramps come down within that of a crossing
const TRY = 6;
const mod = (v, n) => ((v % n) + n) % n;
const other = (axis) => (axis === ROAD_EVERY_X ? ROAD_EVERY_Y : ROAD_EVERY_X);
const centreOf = (index, axis) => roadPos(index, axis) + SIDE_WIDTH / 2;
export const SITE_PAVING = '#bdb8ae';

// Whether a site of `len` × `deep` on road `index`'s kerb `side` from `from` along it fits: the road open there and far from any
// road crossing it, the land behind dry and level, lots or open land on the planet's own layout, and nobody else's ground.
function fits(base, site) {
  const { axis, index, from, len, deep } = site;
  const o = other(axis);
  if (!roadWidthAt(index, axis, from, base) || !roadWidthAt(index, axis, from + len - 1, base)) return false;
  const across = centreOf(index, axis);
  for (let c = roadFloor(from - CLEAR - MAX_WIDTH, o); roadPos(c, o) <= from + len + CLEAR + MAX_WIDTH; c++) {
    const w = roadWidthAt(c, o, across, base);
    if (w && centreOf(c, o) + w / 2 + CLEAR > from && centreOf(c, o) - w / 2 - CLEAR < from + len)
      return false;
  }
  const frame = { base, wrap: true };
  for (let a = 0; a < len; a += 2)
    for (let b = 0; b < deep; b += 2) {
      const [gx, gy] = stopTile(site, Math.min(a, len - 1), Math.min(b, deep - 1));
      const kind = streetLayout(frame, gx, gy);
      if (kind !== 'bld' && kind !== 'grass') return false;
      if ((a % 6 === 0 && b % 6 === 0 && !isDryLand(base, gx, gy)) || landAt(base, gx, gy)) return false;
    }
  const [p, q] = [stopTile(site, 0, 0), stopTile(site, len - 1, deep - 1)];
  const rect = { gx: Math.min(p[0], q[0]), gy: Math.min(p[1], q[1]) };
  Object.assign(rect, { w: Math.abs(p[0] - q[0]) + 1, h: Math.abs(p[1] - q[1]) + 1 });
  return !isKeptOut(base, rect);
}

// The site of road `index` (axis) on kerb `side` in period k, or null: { id, kind, axis, index, side, from, to, len, deep, edge,
// pave, out, dir, isTown } (the fields of a bus stop's, busStops.js, so its tiles and places are worked out alike).
const known = new Map();
function siteOf(base, axis, index, side, k) {
  const id = `${plainBase(base)}:roadside:${axis}${index}:${side}:${k}`;
  const key = base + '|' + id;
  if (known.has(key)) return known.get(key);
  if (known.size > 3000) known.delete(known.keys().next().value);
  known.set(key, null);
  const start = k * SITE_EVERY + side * (SITE_EVERY / 2) + 20 + (hs(id) % TRY);
  const across = centreOf(index, axis);
  const [gx, gy] = axis === ROAD_EVERY_X ? [across, start] : [start, across];
  const isTown = isInTown(base, Math.floor(gx), Math.floor(gy));
  const list = isTown ? IN_TOWN : OUT_OF_TOWN;
  const first = list[hs(id + ':kind') % list.length];
  // the one rolled, else smaller ones of its place
  const kinds = [
    first,
    ...[...new Set(list)].filter((k2) => k2 !== first).sort((a, b) => SITES[a].len - SITES[b].len),
  ];
  const stops = busStopsIn(base, ...(axis === ROAD_EVERY_X ? [across - 8, start - 40, 16, SITE_EVERY] : [start - 40, across - 8, SITE_EVERY, 16])); // prettier-ignore
  for (const kind of kinds) {
    const { len, deep } = SITES[kind];
    for (let from = start; from + len <= start + SITE_EVERY / 2 - 20; from += TRY) {
      const width = roadWidthAt(index, axis, from, base);
      if (!width) continue;
      const near = roadPos(index, axis) - (width - SIDE_WIDTH) / 2;
      const site = {
        id,
        kind,
        axis,
        index,
        side,
        from,
        to: from + len,
        len,
        deep,
        edge: side ? near + width : near,
        pave: side ? near + width : near - 1,
        out: side ? 1 : -1,
        dir: (axis === ROAD_EVERY_X ? 1 : -1) * (side ? -1 : 1),
        isTown,
      };
      // no bus stop on the same kerb in its way
      if (stops.some((s) => s.index === index && s.side === side && s.from < site.to + 4 && s.to > from - 4))
        continue;
      if (!fits(base, site)) continue;
      known.set(key, site);
      return site;
    }
  }
  return null;
}

// Every roadside site on the kerbs of the main roads round rectangle (gx0, gy0, cols, rows) of a window, that reaches into it.
export function sitesIn(base, gx0, gy0, cols, rows) {
  if (!isWindow(base)) return [];
  const out = [];
  for (const [axis, lo, hi, a0, a1] of [
    [ROAD_EVERY_X, gx0, gx0 + cols, gy0, gy0 + rows],
    [ROAD_EVERY_Y, gy0, gy0 + rows, gx0, gx0 + cols],
  ])
    for (
      let index = roadFloor(lo - 30 - MAX_WIDTH, axis);
      roadPos(index, axis) < hi + 30 + MAX_WIDTH;
      index++
    ) {
      if (mod(index, MAIN_EVERY) !== 0) continue;
      for (let k = Math.floor((a0 - SITE_EVERY) / SITE_EVERY); k * SITE_EVERY < a1; k++)
        for (const side of [0, 1]) {
          const site = siteOf(base, axis, index, side, k);
          if (!site || site.to <= a0 || site.from >= a1) continue;
          const [near, far] = site.out > 0 ? [site.pave, site.pave + site.deep] : [site.pave - site.deep + 1, site.pave + 1]; // prettier-ignore
          if (far <= lo || near >= hi) continue;
          out.push(site);
        }
    }
  return out;
}

// Whether a ground tile may be taken by a site: a lot, or plain open land.
const mayTake = (cell) =>
  (cell?.n === NAMES.bld || (cell?.n === NAMES.grass && !cell.tex && !cell.crop && !cell.park)) &&
  !cell.corner &&
  !cell.rampWay &&
  !cell.cable;
// Lays the roadside sites reaching into a cell (frame: streetFrame of its seed) on its ground `g`: the front rows a car park (road
// tiles, as parking.js lays them), the rest paved; `site` = the kind on both.
export function addRoadside(g, frame) {
  if (!frame.wrap) return g;
  const rows = g.length / W;
  const sites = sitesIn(frame.base, frame.gx0, frame.gy0, W, rows);
  if (!sites.length) return g;
  const asphalt = g.find((c) => c.n === NAMES.road && c.label !== 'trail' && !c.winding)?.c ?? '#4a4a52';
  const out = g.slice();
  for (const site of sites)
    for (let along = 0; along < site.len; along++)
      for (let back = 0; back < site.deep; back++) {
        const [gx, gy] = stopTile(site, along, back);
        const [x, y] = [gx - frame.gx0, gy - frame.gy0];
        if (x < 0 || y < 0 || x >= W || y >= rows) continue;
        const i = y * W + x;
        if (!mayTake(out[i])) continue;
        const common = { site: site.kind, noPlant: true, noTree: true, noFeature: true };
        // a car park's two ways in and out, near its ends, as at a real one: nowhere else do cars cross the pavement
        const isGate = back === 0 && (along === 2 || along === site.len - 3);
        out[i] =
          back < FRONT && along > 0 && along < site.len - 1
            ? { n: NAMES.road, c: asphalt, label: CAR_PARK, ...common, ...(!isGate && { noGate: true }) }
            : { n: NAMES.grass, tex: 'stone', c: SITE_PAVING, label: SITES[site.kind].label, ...common };
      }
  return out;
}

const BRANDS = [
  ['#d23c3c', '#f2f2ee'],
  ['#1f5fa8', '#f0b429'],
  ['#2f8a4c', '#f2f2ee'],
  ['#f0b429', '#d23c3c'],
  ['#7d3c98', '#f2f2ee'],
];
const NEON = ['#ff6fd8', '#7fe0ff', '#9cff7f', '#ffd46f'];
const C = {
  post: '#5e656d',
  wall: '#ebe7de',
  glass: '#86bcd8',
  roof: '#7c848c',
  solar: '#23345a',
  water: '#4aa8d8',
  brush: '#2e6fb5',
  truck: ['#d9822b', '#6b6f78', '#f2f2ee', '#2e6fb5', '#c0392b'],
  trailer: ['#e4e4e0', '#c9ccd2', '#9aa3ab'],
};

// The boxes of one site in a cell's tiles (its corner at planet-wide gx0, gy0), in the roads.js format.
export function siteBoxes(site, gx0, gy0) {
  const out = [];
  const pick = (salt, list) => list[hs(site.id + salt) % list.length];
  const [brand, trim] = pick(':brand', BRANDS);
  // a box from a0 to a1 along the kerb and s0 to s1 from the road's edge
  const put = (a0, a1, s0, s1, y, h, mat, c) => {
    const [p, q] = [stopPoint(site, a0, s0), stopPoint(site, a1, s1)];
    const [x0, x1] = [Math.min(p[0], q[0]) - gx0, Math.max(p[0], q[0]) - gx0];
    const [z0, z1] = [Math.min(p[1], q[1]) - gy0, Math.max(p[1], q[1]) - gy0];
    out.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, y, h, mat, c });
  };
  const { len } = site;
  const pylon = (a, text) => {
    put(a - 0.12, a + 0.12, 0.6, 0.84, 0, 2.6, 'metal', C.post);
    put(a - 0.6, a + 0.6, 0.62, 0.82, 2.0, 0.9, 'plain', brand);
    put(a - 0.5, a + 0.5, 0.6, 0.62, 2.1, 0.7, 'glow', text);
  };
  // a forecourt's canopy over the pumps, on posts that stand on the pump islands, with its lit band
  const canopy = (a0, a1, s0, s1, y, pumps = true) => {
    put(a0, a1, s0, s1, y, 0.15, 'metal', brand);
    put(a0 - 0.02, a1 + 0.02, s0 - 0.02, s1 + 0.02, y + 0.15, 0.06, 'glow', trim);
    for (let a = a0 + 1; a < a1 - 0.5; a += 2)
      for (const s of [s0 + 0.9, s1 - 0.9]) {
        put(a - 0.06, a + 0.06, s - 0.06, s + 0.06, 0, y, 'metal', C.post);
        if (!pumps) continue;
        put(a - 0.12, a + 0.12, s - 0.25, s + 0.25, 0, 0.5, 'plain', C.wall);
        put(a - 0.13, a + 0.13, s - 0.2, s + 0.2, 0.35, 0.1, 'glow', '#bfe8ff');
      }
  };
  const shop = (a0, a1, s0, s1, h, sign) => {
    put(a0, a1, s0, s1, 0, h, 'plaster', C.wall);
    put(a0 + 0.2, a1 - 0.2, s0 - 0.05, s0, 0.05, h * 0.6, 'glass', C.glass); // its glass front, toward the road
    put(a0, a1, s0 - 0.06, s0, h - 0.25, 0.22, 'glow', sign);
    put(a0 - 0.1, a1 + 0.1, s0 - 0.1, s1 + 0.1, h, 0.08, 'metal', C.roof);
  };
  const chargers = (a0, a1, s) => {
    for (let a = a0; a <= a1; a += 1) {
      put(a - 0.08, a + 0.08, s - 0.08, s + 0.08, 0, 0.55, 'plain', '#e8f4ea');
      put(a - 0.09, a + 0.09, s - 0.09, s + 0.09, 0.4, 0.08, 'glow', '#5fe08a');
    }
  };
  const washTunnel = (a0, a1, s0, s1) => {
    for (const s of [s0, s1 - 0.15]) put(a0, a1, s, s + 0.15, 0, 1.1, 'plaster', C.wall);
    put(a0, a1, s0, s1, 1.1, 0.1, 'metal', brand);
    for (let a = a0 + 1.5; a < a1 - 1; a += 2.5)
      for (const s of [s0 + 0.35, s1 - 0.35])
        put(a - 0.2, a + 0.2, s - 0.2, s + 0.2, 0.05, 0.9, 'plain', C.brush);
    put(a0 + 0.3, a1 - 0.3, s0 + 0.2, s0 + 0.3, 0.9, 0.12, 'glow', '#bfe8ff');
  };
  const motelRow = (a0, a1, s0, s1, sign) => {
    put(a0, a1, s0, s1, 0, 1.8, 'plaster', pick(':motel', ['#f0e6d0', '#e8d4b8', '#d8e6e0', '#f2d6c8']));
    put(a0, a1, s0 - 0.5, s0, 0.85, 0.08, 'stone', '#a9a59b'); // the walkway along the upper rooms
    put(a0, a1, s0 - 0.5, s0 - 0.45, 0.93, 0.3, 'metal', C.post);
    for (let a = a0 + 0.6; a < a1 - 0.6; a += 1.5)
      for (const y of [0.05, 0.95]) {
        put(a, a + 0.4, s0 - 0.03, s0, y, 0.65, 'plain', '#7a4a3a'); // doors
        put(a + 0.6, a + 1.1, s0 - 0.03, s0, y + 0.3, 0.35, 'glass', C.glass);
      }
    put(a0 - 0.1, a1 + 0.1, s0 - 0.6, s1 + 0.1, 1.8, 0.12, 'metal', C.roof);
    put(a0 + 0.5, a0 + 3, s0 - 0.08, s0 - 0.03, 1.55, 0.22, 'glow', sign);
  };
  const truck = (a, s, colour) => {
    put(a, a + 0.9, s - 0.42, s + 0.42, 0.1, 1.05, 'plain', colour); // cab
    put(a + 0.95, a + 4.2, s - 0.42, s + 0.42, 0.15, 1.2, 'plain', pick(`:trailer${a},${s}`, C.trailer));
  };

  if (site.kind === 'gas') {
    canopy(1, len - 1, 0.6, 4.2, 1.3);
    chargers(len - 3, len - 2, 4.6);
    shop(3, len - 3, 6, 10, 1.1, trim);
    put(1, 2.4, 6.5, 7.5, 0, 0.6, 'plain', '#d8dde2'); // the ice box and the air pump
    pylon(0.6, trim);
  } else if (site.kind === 'store') {
    shop(1, len - 1, 4.6, 7.4, 1.0, pick(':neon', NEON));
    put(1, len - 1, 4.0, 4.6, 0.75, 0.06, 'plain', brand); // the awning over the door
    put(len - 2, len - 1.6, 4.3, 4.55, 0, 0.6, 'plain', '#5f6870'); // the cash machine
    pylon(0.6, '#ffffff');
  } else if (site.kind === 'carWash') {
    washTunnel(1, len - 1, 5, 8.4);
    for (let a = 2; a < len - 1; a += 3) put(a - 0.07, a + 0.07, 4.3, 4.44, 0, 0.9, 'plain', '#f0b429'); // vacuum posts
    pylon(0.6, '#bfe8ff');
  } else if (site.kind === 'charging') {
    put(1, len - 1, 0.6, 4.2, 1.2, 0.1, 'metal', C.solar); // a roof of solar panels over the bays
    for (let a = 2; a < len - 1; a += 3)
      for (const s of [1, 3.8]) put(a - 0.06, a + 0.06, s - 0.06, s + 0.06, 0, 1.2, 'metal', C.post);
    chargers(1.5, len - 1.5, 4.5);
    shop(4, len - 4, 5.6, 8.4, 0.9, '#5fe08a');
    pylon(0.6, '#5fe08a');
  } else if (site.kind === 'motel') {
    motelRow(1, len - 1, 8.5, 13, pick(':neon', NEON));
    shop(1, 5, 4.8, 7.6, 1.0, '#ffd46f'); // the office
    put(8, 15, 5.2, 7.6, 0, 0.05, 'stone', '#e8e4da'); // the pool and its edge
    put(8.3, 14.7, 5.5, 7.3, 0, 0.06, NAMES.water, C.water);
    pylon(len - 0.8, pick(':neon2', NEON));
  } else if (site.kind === 'truckStop') {
    canopy(2, 13, 0.6, 4.2, 1.3); // cars
    canopy(15, 26, 5.2, 9.2, 1.9); // trucks
    chargers(13.5, 14.5, 4.6);
    motelRow(2, 13, 9.4, 13, pick(':neon', NEON));
    washTunnel(27.5, len - 1, 5.2, 8.4);
    // the diner with its arcade beside it: the entertainment, lit at night
    shop(27.5, 31, 9.4, 13, 1.2, '#ffd46f');
    shop(31, len - 1, 9.4, 13, 1.4, pick(':neon2', NEON));
    put(31.5, len - 1.5, 9.2, 9.3, 1.5, 0.35, 'glow', pick(':neon3', NEON));
    // the truck park at the back: rows of parked rigs
    for (let a = 2, n = 0; a + 4.3 < len - 1; a += 4.8, n++)
      for (const s of [15, 18])
        if (hs(site.id + ':rig' + n + s) % 4) truck(a, s, pick(`:cab${n}${s}`, C.truck));
    pylon(0.6, trim);
  }
  return out;
}

// The boxes of the sites a cell draws: each by the cell its middle tile by the road is in, where it was laid.
export function siteBoxesIn(g, frame) {
  if (!frame.wrap) return [];
  const rows = g.length / W;
  const out = [];
  for (const site of sitesIn(frame.base, frame.gx0, frame.gy0, W, rows)) {
    const [gx, gy] = stopTile(site, Math.floor(site.len / 2), FRONT);
    const [x, y] = [gx - frame.gx0, gy - frame.gy0];
    if (x < 0 || y < 0 || x >= W || y >= rows || !g[y * W + x].site) continue;
    out.push(...siteBoxes(site, frame.gx0, frame.gy0));
  }
  return out;
}
