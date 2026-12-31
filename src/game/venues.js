// Sports venues (Rex, 2026-12-31): stadiums, arenas and race tracks, here and there on any land of a civilized planet, in towns
// and out in the country, and on the sky islands (skyIslands.js). Each is laid in the open middle of a block of the plain road
// grid, as a town park is (urbanParks.js, which leaves a venue's block alone), from the planet's own layout and seeded by the
// block's planet-wide number, so every cell and street that sees part of it sees the same venue. Its ground is paved
// (`cell.venue`); what stands on it is boxes in the roads.js format (venueBoxesIn), each drawn by the cell its middle is in.
// The games and races played there and the crowds come from venueLife.js. No DOM; nothing here is saved.
import { W, H, NAMES, hs, rng, isWindow, isInTown, isDryLand, roadFloor, roadPos, ROAD_PERIOD, HIGHWAY_EVERY } from './world.js'; // prettier-ignore
import { landAt } from './mountainRoutes.js';
import { realFrame, blockKinds, biggestRect, roomOf } from './blocks.js';
import { isKeptOut, keepOutVersion } from './keepOut.js';

export const VENUE_KINDS = ['stadium', 'arena', 'raceTrack'];
export const VENUE_LABELS = { stadium: 'stadium', arena: 'arena', raceTrack: 'race track' };
// Tiles: the long side and the short side, at the least and at the most (1 tile = 3 m)
export const VENUE_SIZES = {
  arena: { least: [18, 14], most: [34, 26], ratio: 0.8 },
  stadium: { least: [28, 20], most: [46, 34], ratio: 0.75 },
  raceTrack: { least: [36, 22], most: [58, 34], ratio: 0.62 },
};
const ONE_IN = { town: 5, country: 4 }; // blocks with room that get a venue, by a roll of their number
const KEEP_OFF = 2; // open tiles kept between a venue and anything round it
const FROM_STACK = 60; // tiles kept from the crossing of two highways out of town, where an interchange clears its land
const LIFT_STEP = 4; // tiles between the places whose height is looked at: a venue stands on level ground
const mod = (v, n) => ((v % n) + n) % n;

// The venues whose blocks reach into a cell (its seed): [{ X0, Y0 (the block's corner, real tiles), venue }].
export function venuesIn(seed, rows = H, past = 0) {
  const f = realFrame(seed);
  if (!f.wrap || !isWindow(f.base)) return [];
  const out = [];
  for (let a = roadFloor(f.ox - past, 'x'); roadPos(a, 'x') < f.ox + W + past; a++)
    for (let b = roadFloor(f.gy0 - past, 'y'); roadPos(b, 'y') < f.gy0 + rows + past; b++) {
      const venue = venueOf(f, a, b);
      if (venue) out.push({ X0: roadPos(a, 'x'), Y0: roadPos(b, 'y'), venue });
    }
  return out;
}

// Where a cell's venues and those round it lie, in its window's planet-wide tiles: [{ gx, gy, w, h, kind }].
export function venueRects(seed, past = 0, rows = H) {
  const f = realFrame(seed);
  return venuesIn(seed, rows, past).map(({ X0, Y0, venue: { rect, kind } }) => ({
    gx: X0 + rect.u - f.offset,
    gy: Y0 + rect.v,
    w: rect.w,
    h: rect.h,
    kind,
  }));
}

const venues = new Map(); // window|block → its venue, or null
export function venueOf(f, a, b) {
  if (!isWindow(f.base)) return null;
  const roads = ROAD_PERIOD * (f.round / (W * W)); // a block keeps its number across the seam
  const id = `${f.name}:venue:${mod(a, roads)},${b}`;
  const cacheKey = f.base + '|' + id + '|' + keepOutVersion();
  if (!venues.has(cacheKey)) {
    if (venues.size > 800) venues.delete(venues.keys().next().value);
    venues.set(cacheKey, planVenue(f, a, b, id));
  }
  return venues.get(cacheKey);
}

// Whether block (a, b) lies near where two highways cross (ns every 16th road, ew every 8th), out of town.
function nearStack(a, b, X0, Y0, w, h) {
  for (const i of [a - mod(a, HIGHWAY_EVERY.ns), a - mod(a, HIGHWAY_EVERY.ns) + HIGHWAY_EVERY.ns])
    for (const j of [b - mod(b, HIGHWAY_EVERY.ew), b - mod(b, HIGHWAY_EVERY.ew) + HIGHWAY_EVERY.ew]) {
      const [cx, cy] = [roadPos(i, 'x') + 1, roadPos(j, 'y') + 1];
      const dx = Math.max(X0 - cx, 0, cx - (X0 + w));
      const dy = Math.max(Y0 - cy, 0, cy - (Y0 + h));
      if (Math.max(dx, dy) < FROM_STACK) return true;
    }
  return false;
}

// The venue of block (a, b), or null: { id, kind, rect { u, v, w, h } (tiles from the block's corner), along ('u' or 'v': its
// long side), colours }.
function planVenue(f, a, b, id) {
  const [w, h] = [roadPos(a + 1, 'x') - roadPos(a, 'x'), roadPos(b + 1, 'y') - roadPos(b, 'y')];
  const smallest = Math.min(...VENUE_KINDS.map((k) => VENUE_SIZES[k].least[1]));
  if (Math.min(w, h) < smallest + 2 * KEEP_OFF) return null;
  const [X0, Y0] = [roadPos(a, 'x'), roadPos(b, 'y')];
  const gxOf = (u) => X0 + u - f.offset;
  const isTown = isInTown(f.base, gxOf(w / 2), Y0 + h / 2);
  if (hs(id) % ONE_IN[isTown ? 'town' : 'country'] !== 0) return null;
  if (!isTown && nearStack(a, b, X0, Y0, w, h)) return null;
  const { kinds } = blockKinds(f, a, b);
  const open = (u, v) => u >= 0 && v >= 0 && u < w && v < h && kinds[v * w + u] === 'grass';
  const room = biggestRect(roomOf(w, h, open, KEEP_OFF), w, h);
  if (!room) return null;
  const [long, short] = [Math.max(room.w, room.h), Math.min(room.w, room.h)];
  const fits = VENUE_KINDS.filter((k) => long >= VENUE_SIZES[k].least[0] && short >= VENUE_SIZES[k].least[1]);
  if (!fits.length) return null;
  const kind = fits[hs(id + ':kind') % fits.length];
  const { most, ratio } = VENUE_SIZES[kind];
  const L = Math.min(long, most[0]);
  const S = Math.min(short, most[1], Math.max(VENUE_SIZES[kind].least[1], Math.round(L * ratio)));
  const along = room.w >= room.h ? 'u' : 'v';
  const [rw, rh] = along === 'u' ? [L, S] : [S, L];
  const rect = {
    u: room.u + Math.floor((room.w - rw) / 2),
    v: room.v + Math.floor((room.h - rh) / 2),
    w: rw,
    h: rh,
  };
  // dry, level ground only: no sea or shore, no mountain's slope or terrace under it
  for (let v = rect.v; v <= rect.v + rect.h; v += LIFT_STEP)
    for (let u = rect.u; u <= rect.u + rect.w; u += LIFT_STEP) {
      const [gx, gy] = [gxOf(Math.min(u, rect.u + rect.w - 1)), Y0 + Math.min(v, rect.v + rect.h - 1)];
      if (!isDryLand(f.base, gx, gy) || landAt(f.base, gx, gy)) return null;
    }
  if (isKeptOut(f.base, { gx: gxOf(rect.u), gy: Y0 + rect.v, w: rect.w, h: rect.h })) return null;
  const r = rng(hs(id + ':look'));
  return { id, kind, rect, along, colours: venueColours(r), isTown };
}

const TEAMS = [
  '#c0392b',
  '#2e6fb5',
  '#f0b429',
  '#2f8a4c',
  '#7d3c98',
  '#e67e22',
  '#16a085',
  '#d35400',
  '#34495e',
];
// A venue's colours: its seats, its roof, its walls and the two sides that play there.
export function venueColours(r) {
  const pick = (list) => list[Math.floor(r() * list.length)];
  const home = pick(TEAMS);
  let away = pick(TEAMS);
  if (away === home) away = TEAMS[(TEAMS.indexOf(home) + 3) % TEAMS.length];
  return {
    seats: home,
    seats2: pick(['#bfc5cc', '#8a929b', home]),
    roof: pick(['#e8ebee', '#9aa3ab', '#5d6670']),
    wall: pick(['#d8d2c6', '#c9ccd2', '#b8afa2', '#e4e0d8']),
    home,
    away,
  };
}

export const APRON = '#c4bfb4';
// Whether a ground tile is plain open land a venue may take.
const isPlain = (cell) =>
  cell?.n === NAMES.grass &&
  !cell.tex &&
  !cell.crop &&
  !cell.camp &&
  !cell.ruin &&
  !cell.park &&
  !cell.noPlant &&
  !cell.corner &&
  !cell.cable &&
  !cell.headroom;

// Lays the venues reaching into a cell (its seed) on its ground `g`: their tiles paved (`venue` = the kind; private, as nobody
// walks onto a pitch or a track off the street). Only where all the venue's tiles in this cell are plain open land: where something
// else got there first (a highway's ramps), this cell has none of it.
export function addVenues(g, seed, civ) {
  if (civ === null || civ === undefined) return g;
  const f = realFrame(seed);
  if (!f.wrap || !isWindow(f.base)) return g;
  const rows = g.length / W;
  const found = venuesIn(seed, rows);
  if (!found.length) return g;
  const out = g.slice();
  for (const { X0, Y0, venue } of found) {
    const { rect, kind } = venue;
    const idx = [];
    for (let v = rect.v; v < rect.v + rect.h; v++)
      for (let u = rect.u; u < rect.u + rect.w; u++) {
        const [x, y] = [X0 + u - f.ox, Y0 + v - f.gy0];
        if (x >= 0 && y >= 0 && x < W && y < rows) idx.push(y * W + x);
      }
    if (!idx.every((i) => isPlain(out[i]))) continue;
    for (const i of idx)
      out[i] = {
        ...out[i],
        tex: 'stone',
        c: APRON,
        venue: kind,
        label: VENUE_LABELS[kind],
        noPlant: true,
        noTree: true,
        noFeature: true,
        private: true,
      };
  }
  return out;
}

// The boxes of a cell's venues in the roads.js format { x, y, z, w, h, d, mat, c } (cell tiles), each drawn by the cell its middle
// is in, and only where its venue was laid there (or `past` tiles out from the cell's edges, where the next cell draws it).
export function venueBoxesIn(g, seed, { past = 0 } = {}) {
  if (!g.some((cell) => cell.venue) && !past) return [];
  const f = realFrame(seed);
  const rows = g.length / W;
  const out = [];
  for (const { X0, Y0, venue } of venuesIn(seed, rows, past)) {
    const [ox, oz] = [X0 + venue.rect.u - f.ox, Y0 + venue.rect.v - f.gy0];
    for (const b of venueDrawing(venue)) {
      const [x, z] = [ox + b.x, oz + b.z];
      if (x < -past || z < -past || x >= W + past || z >= rows + past) continue;
      const [tx, tz] = [Math.floor(x), Math.floor(z)];
      const inside = tx >= 0 && tz >= 0 && tx < W && tz < rows;
      if (inside && !g[tz * W + tx].venue) continue;
      if (!inside && !past) continue;
      out.push({ ...b, x, z });
    }
  }
  return out;
}

// A venue's boxes from its rectangle's corner, turned to lie along its long side; cached.
const drawings = new Map();
export function venueDrawing(venue) {
  if (drawings.has(venue.id)) return drawings.get(venue.id);
  const { rect, along, kind, colours } = venue;
  const [L, S] = along === 'u' ? [rect.w, rect.h] : [rect.h, rect.w];
  const local = designVenue(kind, L, S, colours);
  const out = along === 'u' ? local : local.map((b) => ({ ...b, x: b.z, z: b.x, w: b.d, d: b.w }));
  if (drawings.size > 200) drawings.delete(drawings.keys().next().value);
  drawings.set(venue.id, out);
  return out;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const GRASS = ['#3f8f3a', '#4b9c44'];
const WHITE = '#f2f2ee';
const ASPHALT = '#3a3a41';
const SEAT = 0.55; // tiles between two fans on a tier
const FANS = ['#f2f2ee', '#2a2a2a', '#c0392b', '#2e6fb5', '#f0b429', '#7a4a3a', '#5f6870', '#e8c8a8'];
const CONCRETE = '#a9a59b';

// The shape of a venue's parts in its own frame (x along its long side L, z across, S): where the pitch, the stands, the track and
// the grandstand lie. Shared by its drawing and by its life (venueLife.js).
export function venueShape(kind, L, S) {
  const m = 0.6;
  if (kind === 'stadium') {
    const T = clamp(S * 0.2, 2, 7); // the stands' depth
    const H = clamp(T * 0.8, 1.6, 5.5); // their top
    return { m, T, H, pitch: { x0: m + T + 0.3, x1: L - m - T - 0.3, z0: m + T + 0.3, z1: S - m - T - 0.3 } };
  }
  if (kind === 'arena') {
    return { m, cx: L / 2, cz: S / 2, a: L / 2 - m, b: S / 2 - m - 0.6, H: clamp(S * 0.22, 1.5, 4.5) };
  }
  const G = clamp(S * 0.2, 2, 5); // the grandstand's depth
  const R = (S - 2 * m - G - 0.6) / 2; // the bends' outer radius
  const tw = clamp(R * 0.38, 1.4, 4); // the track's width
  return { m, G, R, tw, cz: m + R, xs0: m + R, xs1: L - m - R, H: clamp(G * 0.7, 1.2, 3.5) };
}

// A race track's middle line: the point at distance `d` round it (anticlockwise from the start line on the near straight), with
// its heading, at `off` tiles out from the middle of the track. { x, z, yaw }.
export function trackPoint(shape, d, off = 0) {
  const { xs0, xs1, cz, R, tw } = shape;
  const r = R - tw / 2 + off;
  const straight = xs1 - xs0;
  const lap = 2 * straight + 2 * Math.PI * r;
  let s = mod(d, lap);
  // the near straight (z = cz + r), heading +x, from its middle
  const half = straight / 2;
  if (s < half) return { x: (xs0 + xs1) / 2 + s, z: cz + r, yaw: 0 };
  s -= half;
  if (s < Math.PI * r) {
    const a = s / r; // round the far end, from +z to -z
    return { x: xs1 + r * Math.sin(a), z: cz + r * Math.cos(a), yaw: -a };
  }
  s -= Math.PI * r;
  if (s < straight) return { x: xs1 - s, z: cz - r, yaw: Math.PI };
  s -= straight;
  if (s < Math.PI * r) {
    const a = s / r;
    return { x: xs0 - r * Math.sin(a), z: cz - r * Math.cos(a), yaw: Math.PI - a };
  }
  s -= Math.PI * r;
  return { x: xs0 + s, z: cz + r, yaw: 0 };
}
export const lapOf = ({ xs0, xs1, R, tw }, off = 0) => 2 * (xs1 - xs0) + 2 * Math.PI * (R - tw / 2 + off);

// The boxes of one venue, L × S tiles, in its own frame: axis-aligned, so the sky islands can draw them too.
export function designVenue(kind, L, S, colours) {
  const out = [];
  const put = (x0, x1, z0, z1, y, h, mat, c) => {
    if (x1 - x0 < 1e-3 || z1 - z0 < 1e-3) return;
    out.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, y, h, mat, c });
  };
  put(0, L, 0, S, 0, 0.02, 'stone', '#bdb8ad'); // the paved ground round it
  const shape = venueShape(kind, L, S);
  if (kind === 'stadium') stadium(put, L, S, shape, colours);
  else if (kind === 'arena') arena(put, L, S, shape, colours);
  else raceTrack(put, L, S, shape, colours);
  return out;
}

// Seats in tiers rising away from the field, from (x0, z0)–(x1, z1) with `out` the way back, `n` steps up to `top`; a back wall,
// a roof over the upper part, and the stand's outline painted flat under it for the maps seen from above.
function stand(put, [x0, x1, z0, z1], out, top, n, colours, roofed = true) {
  const deep = out[0] ? x1 - x0 : z1 - z0;
  const band = (k0, k1) => {
    const [a, b] = [k0 * deep, k1 * deep];
    if (out[0] > 0) return [x0 + a, x0 + b, z0, z1];
    if (out[0] < 0) return [x1 - b, x1 - a, z0, z1];
    if (out[1] > 0) return [x0, x1, z0 + a, z0 + b];
    return [x0, x1, z1 - b, z1 - a];
  };
  put(x0, x1, z0, z1, 0, 0.021, 'plain', colours.seats); // for the maps
  for (let k = 0; k < n; k++) {
    const [a0, a1, b0, b1] = band(k / n, (k + 1) / n);
    const h = 0.3 + ((k + 1) * (top - 0.3)) / n;
    put(a0, a1, b0, b1, 0, h, 'plaster', k % 2 ? colours.seats2 : colours.seats);
    // the crowd on this tier: one fan every SEAT tiles or so, in their own colours, some in the home side's
    const isAlongX = out[0] === 0;
    const [from, to] = isAlongX ? [a0, a1] : [b0, b1];
    const mid = isAlongX ? (b0 + b1) / 2 : (a0 + a1) / 2;
    for (let p = from + SEAT / 2, i = 0; p < to; p += SEAT, i++) {
      const roll = hs(`${colours.home}${x0},${z0}:${k}:${i}`);
      if (roll % 10 < 4) continue;
      const c = roll % 3 ? FANS[(roll >> 4) % FANS.length] : colours.home;
      const [fx, fz] = isAlongX ? [p, mid] : [mid, p];
      put(fx - 0.09, fx + 0.09, fz - 0.09, fz + 0.09, h, 0.22, 'plain', c);
    }
  }
  const [w0, w1, v0, v1] = band(0.94, 1);
  put(w0, w1, v0, v1, 0, top + 0.6, 'stone', colours.wall);
  if (!roofed) return;
  const [r0, r1, s0, s1] = band(0.25, 1);
  put(r0, r1, s0, s1, top + 0.6, 0.14, 'metal', colours.roof);
}

function stadium(put, L, S, { m, T, H, pitch }, colours) {
  const { x0, x1, z0, z1 } = pitch;
  const pw = x1 - x0;
  put(m + T, L - m - T, m + T, S - m - T, 0, 0.025, NAMES.grass, '#3a8236'); // the run-off round the pitch
  put(x0, x1, z0, z1, 0, 0.03, NAMES.grass, GRASS[0]);
  for (let k = 1; k < 10; k += 2) put(x0 + (pw * k) / 10, x0 + (pw * (k + 1)) / 10, z0, z1, 0.03, 0.004, NAMES.grass, GRASS[1]); // prettier-ignore
  const line = 0.08;
  const lines = (a0, a1, b0, b1) => {
    put(a0, a1, b0, b0 + line, 0.035, 0.004, 'plain', WHITE);
    put(a0, a1, b1 - line, b1, 0.035, 0.004, 'plain', WHITE);
    put(a0, a0 + line, b0, b1, 0.035, 0.004, 'plain', WHITE);
    put(a1 - line, a1, b0, b1, 0.035, 0.004, 'plain', WHITE);
  };
  const e = 0.4;
  lines(x0 + e, x1 - e, z0 + e, z1 - e);
  const mid = (x0 + x1) / 2;
  const [cz, pd] = [(z0 + z1) / 2, z1 - z0 - 2 * e];
  put(mid - line / 2, mid + line / 2, z0 + e, z1 - e, 0.035, 0.004, 'plain', WHITE);
  const rc = Math.min(pd * 0.15, 3);
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * 2 * Math.PI;
    const [px, pz] = [mid + rc * Math.cos(a), cz + rc * Math.sin(a)];
    put(px - 0.06, px + 0.06, pz - 0.06, pz + 0.06, 0.035, 0.004, 'plain', WHITE);
  }
  const [boxD, boxW] = [Math.min(pw * 0.15, 6), pd * 0.45];
  const goalW = Math.min(pd * 0.08, 2.5);
  for (const [end, way] of [
    [x0 + e, 1],
    [x1 - e, -1],
  ]) {
    const [a0, a1] = way > 0 ? [end, end + boxD] : [end - boxD, end];
    put(a0, a1, cz - boxW / 2, cz - boxW / 2 + line, 0.035, 0.004, 'plain', WHITE);
    put(a0, a1, cz + boxW / 2 - line, cz + boxW / 2, 0.035, 0.004, 'plain', WHITE);
    const inner = way > 0 ? a1 - line : a0;
    put(inner, inner + line, cz - boxW / 2, cz + boxW / 2, 0.035, 0.004, 'plain', WHITE);
    // the goal: two posts and the bar, the net behind
    const g0 = way > 0 ? end - 0.5 : end;
    const g1 = g0 + 0.5;
    for (const s of [-1, 1]) put(end - 0.04, end + 0.04, cz + s * goalW - 0.04, cz + s * goalW + 0.04, 0, 0.8, 'plain', WHITE); // prettier-ignore
    put(end - 0.04, end + 0.04, cz - goalW, cz + goalW, 0.76, 0.06, 'plain', WHITE);
    put(g0, g1, cz - goalW, cz + goalW, 0.0, 0.78, 'glass', '#e8eef2');
  }
  // the stands all round: the long sides take the corners
  stand(put, [m, L - m, m, m + T], [0, -1], H, 4, colours);
  stand(put, [m, L - m, S - m - T, S - m], [0, 1], H, 4, colours);
  stand(put, [m, m + T, m + T, S - m - T], [-1, 0], H * 0.85, 3, colours);
  stand(put, [L - m - T, L - m, m + T, S - m - T], [1, 0], H * 0.85, 3, colours);
  // a screen over one end, floodlights at the corners
  put(m + T * 0.4, m + T * 0.6, cz - S * 0.12, cz + S * 0.12, H * 0.85 + 0.75, 1.1, 'plain', '#1c2430');
  put(m + T * 0.6, m + T * 0.62, cz - S * 0.11, cz + S * 0.11, H * 0.85 + 0.8, 1, 'glow', '#7fd0ff');
  for (const [px, pz] of [
    [m + 0.35, m + 0.35],
    [L - m - 0.35, m + 0.35],
    [m + 0.35, S - m - 0.35],
    [L - m - 0.35, S - m - 0.35],
  ]) {
    put(px - 0.15, px + 0.15, pz - 0.15, pz + 0.15, 0, H + 3.4, 'metal', '#6d757e');
    put(px - 0.6, px + 0.6, pz - 0.25, pz + 0.25, H + 3.4, 0.6, 'glow', '#fff6d8');
  }
}

function arena(put, L, S, { cx, cz, a, b, H }, colours) {
  const dz = S < 16 ? 0.5 : 1;
  const roofs = [
    [0.97, 0.3],
    [0.82, 0.45],
    [0.6, 0.4],
    [0.32, 0.3],
  ];
  for (let z = cz - b; z < cz + b - 1e-6; z += dz) {
    const t = (z + dz / 2 - cz) / b;
    const half = a * Math.sqrt(Math.max(0, 1 - t * t));
    if (half < 0.3) continue;
    put(cx - half, cx + half, z, z + dz, 0, 0.021, 'plain', colours.roof); // for the maps
    put(cx - half, cx + half, z, z + dz, 0, H, 'plaster', colours.wall);
    put(cx - half - 0.04, cx + half + 0.04, z, z + dz, H * 0.35, H * 0.3, 'glass', '#7fb8d8');
    put(cx - half - 0.02, cx + half + 0.02, z, z + dz, H - 0.25, 0.25, 'plain', colours.home);
    let y = H;
    for (const [s, rise] of roofs) {
      if (Math.abs(t) >= s) break;
      const hs2 = a * s * Math.sqrt(1 - (t / s) ** 2);
      put(cx - hs2, cx + hs2, z, z + dz, y, rise, 'metal', colours.roof);
      y += rise;
    }
  }
  // the main entrance on the near side: a canopy and a lit sign over it
  const front = cz + b;
  put(cx - L * 0.16, cx + L * 0.16, front - 0.3, front + 0.45, H * 0.55, 0.12, 'metal', colours.home);
  for (const s of [-1, 1]) put(cx + s * L * 0.15 - 0.06, cx + s * L * 0.15 + 0.06, front + 0.3, front + 0.42, 0, H * 0.55, 'metal', '#6d757e'); // prettier-ignore
  put(cx - L * 0.1, cx + L * 0.1, front + 0.1, front + 0.25, H * 0.7, 0.55, 'glow', '#ffd46f');
}

function raceTrack(put, L, S, shape, colours) {
  const { m, G, R, tw, cz, xs0, xs1, H } = shape;
  const ri = R - tw;
  for (let z = cz - R; z < cz + R - 1e-6; z += 0.5) {
    const dz = z + 0.25 - cz;
    const so = Math.sqrt(Math.max(0, R * R - dz * dz));
    if (Math.abs(dz) < ri) {
      const si = Math.sqrt(ri * ri - dz * dz);
      put(xs0 - so, xs0 - si, z, z + 0.5, 0, 0.03, NAMES.road, ASPHALT);
      put(xs1 + si, xs1 + so, z, z + 0.5, 0, 0.03, NAMES.road, ASPHALT);
      put(xs0 - si, xs1 + si, z, z + 0.5, 0, 0.025, NAMES.grass, GRASS[1]);
      put(xs0 - si - 0.01, xs1 + si + 0.01, z, z + 0.5, 0, 0.015, 'plain', CONCRETE); // under the grass at its edge
    } else put(xs0 - so, xs1 + so, z, z + 0.5, 0, 0.03, NAMES.road, ASPHALT);
  }
  // the straights' edge lines and the bends' red and white kerbs
  for (const zz of [cz - R + 0.1, cz - ri - 0.1, cz + ri + 0.1, cz + R - 0.1])
    put(xs0, xs1, zz - 0.04, zz + 0.04, 0.03, 0.004, 'plain', WHITE);
  let k = 0;
  for (const [x0, way] of [
    [xs1, 1],
    [xs0, -1],
  ])
    for (let a = -Math.PI / 2; a <= Math.PI / 2; a += 0.35 / ri, k++) {
      const [px, pz] = [x0 + way * (ri + 0.15) * Math.cos(a), cz + (ri + 0.15) * Math.sin(a)];
      put(px - 0.16, px + 0.16, pz - 0.16, pz + 0.16, 0.03, 0.02, 'plain', k % 2 ? WHITE : '#d23c3c');
    }
  // the start line, chequered, across the near straight
  const sx = (xs0 + xs1) / 2;
  for (let z = cz + ri, n = 0; z < cz + R - 1e-6; z += 0.25, n++)
    for (const [dx, j] of [
      [0, 0],
      [0.25, 1],
    ])
      put(sx + dx, sx + dx + 0.25, z, Math.min(z + 0.25, cz + R), 0.031, 0.004, 'plain', (n + j) % 2 ? '#111111' : WHITE); // prettier-ignore
  // the pits along the near straight, inside: garages with a roof, and race control's tower
  if (ri > 2.4) {
    const [p0, p1] = [xs0 + 1, xs1 - 1];
    put(p0, p1, cz + ri - 1.6, cz + ri - 0.5, 0, 0.8, 'plaster', '#eceae4');
    put(p0 - 0.1, p1 + 0.1, cz + ri - 1.7, cz + ri - 0.3, 0.8, 0.1, 'metal', colours.home);
    for (let x = p0 + 0.5; x < p1 - 0.5; x += 1.2) put(x, x + 0.8, cz + ri - 0.52, cz + ri - 0.48, 0.05, 0.6, 'plain', '#3a3f48'); // prettier-ignore
    put(sx - 0.6, sx + 0.6, cz + ri - 2.8, cz + ri - 1.8, 0, 2.2, 'plaster', '#eceae4');
    put(sx - 0.7, sx + 0.7, cz + ri - 2.9, cz + ri - 1.7, 2.2, 0.6, 'glass', '#7fb8d8');
  }
  // the grandstand beyond the near straight, and floodlights along it
  const g0 = S - m - G;
  stand(put, [xs0 - R * 0.3, xs1 + R * 0.3, g0, S - m], [0, 1], H, 3, colours);
  for (const px of [xs0, sx, xs1]) {
    put(px - 0.12, px + 0.12, g0 - 0.35, g0 - 0.1, 0, H + 2.5, 'metal', '#6d757e');
    put(px - 0.5, px + 0.5, g0 - 0.45, g0, H + 2.5, 0.4, 'glow', '#fff6d8');
  }
}
