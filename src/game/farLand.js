// The far land: what lies beyond the drawn streets (viewRange.js), out past the fog, so the world never shows an edge. Coarse ground follows the planet map (sea, hills,
// mountains, the ice past the poles), and the planet-wide road grid, highways and elevated lines carry on over it as
// plain strips: they run on into the fog, or end where the planet ends them (at a coast, a highway's end, a mountain),
// never cut off at the drawn streets' edge. No buildings stand out here: they thin out across the outermost
// streets (farKeep) to almost none at their outer edge. No DOM; nothing here is saved.
// Boxes are { x, y, z, w, h, d, kind, c } in the street's map tiles (x, z from its top-left corner; y = bottom, in
// blocks from the bottom of the ground), as subway.js and highways.js boxes.
import {
  W,
  H,
  NAMES,
  hs,
  noise,
  streetFrame,
  roadStart,
  roadIndexOf,
  roadWidth,
  roadWidthAt,
  windingRoads,
  cityBase,
  plainBase,
  cellRow,
  rowCount,
  groundTop,
  groundEnd,
  landName,
} from './world.js';
import { GROUND } from './space.js';
import { getPlanetSea } from './coastalLine.js';
import { ELEVATED_AT, ELEVATED_EVERY } from './subway.js';
import { LEVELS } from './elevated.js';
import { LEVEL, DECK, HIGHWAY_COLOURS, HIGHWAY_FROM, planetCoastalNetwork } from './highways.js';
import { TURN_R } from './highwayDetours.js';
import { MAIN_HALF } from './interchange.js';
import { planetType } from './planetTypes.js';
import { airportColourAt, hasAirports } from './airports.js';
import { isCut } from './countryLand.js';
import { portColourAt, hasPorts } from './ports.js';
import { OUTER } from './viewRange.js';

export const FAR_STREETS = { x: 13, y: 16 }; // cells out each way: 520 and 416 tiles, well past the drawn ones (viewRange.js)
const CELL = { w: 4, d: H / 4 }; // ground cells: 10 × 4 per street
const WATER_TOP = 1; // as a canal or the sea in a street (space.js CANAL)
const STRIP = 0.04; // roads lie this thick on the ground
const PYLON = { w: 0.6, every: 12 };
const BEAM = { w: 0.4, pylon: 0.3, every: 8 };
const ICE = ['#eef3f6', '#dde8ee', '#c9d9e3']; // the ice cap past the poles: snow, packed ice, blue ice
const mod = (v, n) => ((v % n) + n) % n;
const RISING = new Set([NAMES.mtn]); // land the horizon terrain (mountains.js) raises

// Whether a building of a far street (offset dx, dy streets from this one) still stands: all of them up to the
// outermost streets, fewer across those, almost none at their outer edge. `rect` is its lot; fixed per building.
export function farKeep(dx, dy, rect, key) {
  const x = dx * W + rect.x + rect.w / 2 - W / 2,
    y = dy * H + rect.y + rect.h / 2 - H / 2;
  const out = Math.max(Math.abs(x) / W - OUTER.x, Math.abs(y) / H - OUTER.y) + 0.5; // 0 to 1 across the last street
  const chance = Math.min(1, Math.max(0, 1 - out)) ** 1.5;
  return (hs(`${landName(key)}:far:${rect.x},${rect.y}`) % 1000) / 1000 < chance;
}

// The ground of one far cell from the planet tile under it: { h (top, blocks), c, flat, water }.
function ground(kind, colour, look) {
  if (kind === NAMES.ocean || kind === NAMES.water)
    return { h: WATER_TOP, c: look.water, flat: false, water: true };
  // mountains rise as the horizon terrain (mountains.js), so nothing runs over them; hills are level, as in streets
  if (kind === NAMES.mtn) return { h: GROUND, c: look.rock, flat: false, water: false };
  return { h: GROUND, c: colour, flat: true, water: false };
}

// Past the poles: an ice cap in drifts and ridges, rising away from the planet's edge.
function polarIce(gx, gy, base) {
  const beyond = gy < groundTop(base) ? groundTop(base) - gy : gy - groundEnd(base); // rows past the pole
  const v = noise(plainBase(base) + ':ice', gx, gy, 6);
  const h = GROUND + 1 + Math.floor(v * 3 + Math.min(4, beyond / 40));
  return { h, c: ICE[Math.min(2, Math.floor(v * 3))], flat: false, water: false };
}

// `present`: offsets 'dx,dy' of the streets that are drawn (the street itself included); civ as for the street.
// `groundAt`: the smooth style's own ground (farGround.js), which also runs on under the mountains.
// `only`: lay just these cells [{ dx, dy }] instead.
export function farLand(seed, look, civ, present, { road = '#45474c', groundAt = null, only = null } = {}) {
  const frame = streetFrame(seed);
  if (!frame.wrap) return []; // a map with no planet round it: the landscape ring is enough
  const { planetG } = getPlanetSea(frame.base, frame.wrap);
  const boxes = [];
  const sx0 = frame.gx0 / W,
    sy0 = cellRow(frame.base, frame.gy0);
  const streets = [...(only ?? [])];
  for (let dy = -FAR_STREETS.y; dy <= FAR_STREETS.y; dy++)
    for (let dx = -FAR_STREETS.x; dx <= FAR_STREETS.x; dx++) {
      if (!only && !present.has(dx + ',' + dy)) streets.push({ dx, dy }); // missing near streets too (past a pole, erased)
    }

  // ground cells; `land` keeps each cell's ground for the strips laid over it
  const land = new Map();
  for (const { dx, dy } of streets) {
    const py = sy0 + dy,
      px = mod(sx0 + dx, W);
    const tile = py >= 0 && py < rowCount(frame.base) ? planetG[py * W + px] : null;
    for (let cy = 0; cy < 4; cy++)
      for (let cx = 0; cx < 10; cx++) {
        const x = dx * W + cx * CELL.w,
          z = dy * H + cy * CELL.d;
        const gx = frame.gx0 + x,
          gy = frame.gy0 + z;
        // an airfield (game/airports.js) or a port's yard (game/ports.js) is level ground with nothing laid over it
        const airfield =
          (hasAirports(civ) ? airportColourAt(frame.base, gx + 2, gy + 3) : null) ??
          (hasPorts(civ) ? portColourAt(frame.base, gx + 2, gy + 3) : null);
        const cell = airfield
          ? { h: GROUND, c: airfield, flat: false, water: false, airfield: true }
          : tile
            ? (groundAt?.(gx + CELL.w / 2, gy + CELL.d / 2) ?? ground(tile.n, tile.c, look))
            : polarIce(gx, gy, frame.base);
        land.set(`${dx},${dy},${cx},${cy}`, cell);
        if (tile && RISING.has(tile.n) && !airfield && !groundAt) continue; // the horizon terrain is the ground there, rising as it does
        boxes.push({
          x: x + CELL.w / 2,
          z: z + CELL.d / 2,
          y: 0,
          w: CELL.w,
          d: CELL.d,
          h: cell.h,
          kind: 'farland',
          c: cell.c,
          ...(groundAt && { water: cell.water }),
        });
      }
  }
  if (civ === null || civ === undefined) return boxes; // a natural world: no roads out here either

  const cellOf = (dx, dy, x, z) =>
    land.get(`${dx},${dy},${Math.floor((x - dx * W) / CELL.w)},${Math.floor((z - dy * H) / CELL.d)}`);
  // Lays a strip along one road through a far street, over flat dry cells only: `across` is the road's first lane
  // (street-local tiles), `make(from, to, wide)` the box for one run of the same width (`widthOf`; 0: no road there).
  const along = (dx, dy, axis, across, width, ok, make, widthOf = () => width) => {
    const [start, end, step] = axis === 'ns' ? [dy * H, dy * H + H, CELL.d] : [dx * W, dx * W + W, CELL.w];
    let [from, wide] = [null, 0];
    for (let a = start; a <= end; a += step) {
      const c =
        a < end &&
        (axis === 'ns' ? cellOf(dx, dy, across + width / 2, a) : cellOf(dx, dy, a, across + width / 2));
      const now = c && ok(c) ? widthOf(a + step / 2) : 0;
      if (now === wide) continue;
      if (wide) boxes.push(...make(from, a, wide));
      [from, wide] = [a, now];
    }
  };
  const roadsIn = (lo, axis) => {
    const out = [];
    for (let i = roadIndexOf(lo, axis) - 1; roadStart(i, axis) < lo + (axis === 'x' ? W : H); i++) {
      const s = roadStart(i, axis);
      if (s >= lo) out.push({ index: i, start: s, width: roadWidth(i) });
    }
    return out;
  };
  const flatLand = (c) => c.flat && !c.water;
  const dryLand = (c) => !c.water && !c.airfield; // elevated lines: nothing over the sea or an airfield

  for (const { dx, dy } of streets) {
    const gxs = frame.gx0 + dx * W,
      gys = frame.gy0 + dy * H;
    if (gys < groundTop(frame.base) || gys >= groundEnd(frame.base)) continue; // past the poles: no roads
    const widthOf = (r, axis, first) => (at) =>
      roadWidthAt(r.index, axis, Math.floor(first + at), cityBase(frame));
    for (const r of roadsIn(gxs, 'x')) {
      const x = r.start - frame.gx0;
      along(
        dx,
        dy,
        'ns',
        x,
        r.width,
        flatLand,
        (a, b, wide) => [
          {
            x: x + r.width / 2,
            z: (a + b) / 2,
            y: GROUND,
            w: wide,
            d: b - a,
            h: STRIP,
            kind: 'farroad',
            c: road,
          },
        ],
        widthOf(r, 'x', frame.gy0),
      );
      if (civ >= 1 && mod(r.index, ELEVATED_EVERY) === ELEVATED_AT.ns)
        along(dx, dy, 'ns', x, r.width, dryLand, (a, b) => beam(x + r.width / 2, a, b, 'ns', 'monorail'));
    }
    for (const r of roadsIn(gys, 'y')) {
      const z = r.start - frame.gy0;
      along(
        dx,
        dy,
        'ew',
        z,
        r.width,
        flatLand,
        (a, b, wide) => [
          {
            x: (a + b) / 2,
            z: z + r.width / 2,
            y: GROUND,
            w: b - a,
            d: wide,
            h: STRIP,
            kind: 'farroad',
            c: road,
          },
        ],
        widthOf(r, 'y', frame.gx0),
      );
      if (civ >= 1 && mod(r.index, ELEVATED_EVERY) === ELEVATED_AT.ew)
        along(dx, dy, 'ew', z, r.width, dryLand, (a, b) => beam(z + r.width / 2, a, b, 'ew', 'hanging'));
    }
  }
  for (const { dx, dy } of streets) {
    const [x0, z0] = [dx * W, dy * H];
    for (const way of windingRoads(frame.base, frame.gx0 + x0, frame.gy0 + z0, W, H)) {
      if (isCut(frame.base, civ, way)) continue;
      for (let k = 0; k < way.points.length - 1; k += WINDING_PIECE) {
        const [a, b] = [way.points[k], way.points[Math.min(k + WINDING_PIECE, way.points.length - 1)]];
        const [x, z] = [(a[0] + b[0]) / 2 - frame.gx0, (a[1] + b[1]) / 2 - frame.gy0];
        if (x < x0 || z < z0 || x >= x0 + W || z >= z0 + H || !flatLand(cellOf(dx, dy, x, z))) continue;
        const [w, yaw] = [Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.3, Math.atan2(b[1] - a[1], b[0] - a[0])];
        boxes.push({ x, z, y: GROUND, w, d: way.width, h: STRIP, yaw, kind: 'farroad', c: road });
      }
    }
  }
  if (civ >= HIGHWAY_FROM) boxes.push(...farHighways(frame, civ, streets));
  return boxes;
}

const WINDING_PIECE = 4; // tiles of a winding road to a strip

// An elevated line's beam from `a` to `b` along its road (centre `c` across), on pylons.
function beam(c, a, b, axis, kind) {
  const top = GROUND + LEVELS[kind].beam + LEVELS[kind].beamH;
  const out = [];
  const put = (u, v, y, lu, h, lv, k) =>
    out.push(
      axis === 'ns'
        ? { x: c + v, z: u, y, w: lv, h, d: lu, kind: k, c: '#c9c6be' }
        : { x: u, z: c + v, y, w: lu, h, d: lv, kind: k, c: '#c9c6be' },
    );
  put((a + b) / 2, 0, top - LEVELS[kind].beamH, b - a, LEVELS[kind].beamH, BEAM.w, 'farbeam');
  for (let u = Math.ceil(a / BEAM.every) * BEAM.every + BEAM.every / 2; u < b; u += BEAM.every)
    put(u, 0, GROUND, BEAM.pylon, top - LEVELS[kind].beamH - GROUND, BEAM.pylon, 'farpylon');
  return out;
}

// The planet's highways (game/highways.js coastal network: where each highway runs, coast to coast) through the far
// streets, as decks on pylons at their own levels, with their detours round mountains (each side run on to the corner).
const BEND_PIECE = 6; // points of a bend's line to a piece
function farHighways(frame, civ, streets) {
  const isOcean = planetType(frame.base.replace(/@[^/:]+/g, '')) === 'ocean';
  const { stems, detours, bends } = planetCoastalNetwork(frame.base, civ, isOcean);
  const cornerOf = (T) => (T.isBend ? 0 : TURN_R); // a long bend is drawn whole, below
  const runs = stems.map((s) => ({
    axis: s.axis,
    centreGlobal: s.centreGlobal,
    fullRing: s.fullRing,
    deck: s.deck,
    gStart: s.startTerm?.mode === 'detour' ? s.stemStart - cornerOf(s.startTerm) : s.gStart,
    gEnd: s.endTerm?.mode === 'detour' ? s.stemEnd + cornerOf(s.endTerm) : s.gEnd,
    level: LEVEL[s.axis],
  }));
  // a long bend in short pieces along the highway's way, each a little further aside
  for (const b of bends) {
    const ns = b.from.axis === 'ns';
    const line = b.pieces.flatMap(({ samples }) => samples);
    for (let i = 0; i < line.length - 1; i += BEND_PIECE) {
      const [p, q] = [line[i], line[Math.min(i + BEND_PIECE, line.length - 1)]];
      const [from, to] = ns ? [p.gy, q.gy] : [p.gx, q.gx];
      runs.push({
        axis: b.from.axis,
        centreGlobal: ns ? (p.gx + q.gx) / 2 : (p.gy + q.gy) / 2,
        gStart: from,
        gEnd: to,
        level: LEVEL[b.from.axis],
      });
    }
  }
  for (const d of detours)
    for (const { kind, u, samples } of d.pieces) {
      if (kind === 'curve') continue;
      const ns = u[0] === 0;
      const ends = [samples[0], samples.at(-1)].map((p) => (ns ? p.gy : p.gx));
      runs.push({
        axis: ns ? 'ns' : 'ew',
        centreGlobal: ns ? samples[0].gx : samples[0].gy,
        gStart: Math.min(...ends) - TURN_R,
        gEnd: Math.max(...ends) + TURN_R,
        level: LEVEL[d.from.axis],
      });
    }
  const out = [];
  // `half`: how far it reaches from its middle, as in the middle of this piece
  const deck = (axis, centre, a, b, level, half = MAIN_HALF.plain) => {
    const top = GROUND + level;
    const box = (u, y, lu, h, lv, kind, c) =>
      axis === 'ns'
        ? { x: centre, z: u, y, w: lv, h, d: lu, kind, c }
        : { x: u, z: centre, y, w: lu, h, d: lv, kind, c };
    out.push(box((a + b) / 2, top - DECK.slab, b - a, DECK.slab, 2 * half, 'fardeck', HIGHWAY_COLOURS.deck));
    out.push(box((a + b) / 2, top, b - a, STRIP, 2 * half - 0.3, 'fardeck', HIGHWAY_COLOURS.asphalt));
    for (let u = Math.ceil(a / PYLON.every) * PYLON.every + PYLON.every / 2; u < b; u += PYLON.every)
      out.push(box(u, GROUND, PYLON.w, top - DECK.slab - GROUND, PYLON.w, 'farpylon', '#b3b0a8'));
  };
  for (const { dx, dy } of streets) {
    const gxs = frame.gx0 + dx * W,
      gys = frame.gy0 + dy * H;
    if (gys < groundTop(frame.base) || gys >= groundEnd(frame.base)) continue;
    for (const s of runs) {
      if (s.axis === 'ns') {
        const local = mod(s.centreGlobal - gxs, frame.wrap); // across this street, whichever copy round the globe
        if (local >= W) continue;
        const a = Math.max(gys, s.gStart),
          b = Math.min(gys + H, s.gEnd);
        if (b - a < 0.5) continue;
        deck('ns', dx * W + local, a - frame.gy0, b - frame.gy0, s.level, s.deck?.halfAt((a + b) / 2));
      } else {
        const centre = s.centreGlobal - frame.gy0;
        if (s.centreGlobal < gys || s.centreGlobal >= gys + H) continue;
        // the stem may wrap round the globe: shift it to the copy nearest this street
        const spans = s.fullRing
          ? [[gxs, gxs + W, 0]]
          : [-1, 0, 1].map((k) => k * frame.wrap).map((round) => [s.gStart + round, s.gEnd + round, round]);
        for (const [s0, s1, round] of spans) {
          const a = Math.max(gxs, s0),
            b = Math.min(gxs + W, s1);
          if (b - a < 0.5) continue;
          deck('ew', centre, a - frame.gx0, b - frame.gx0, s.level, s.deck?.halfAt((a + b) / 2 - round));
        }
      }
    }
  }
  return out;
}
