// Elevated highways over Type I and higher cities: one over every sixteenth road each way (one per 16-block square
// of the road grid, game/world.js), each over a four-lane main
// road with two lanes each way. The north-south ones run lower (level 1), the east-west ones higher (level 2), so
// where they cross one passes over the other; there a stack interchange (game/interchange.js) links them: merging
// lanes widen the highway to six lanes, ramps leave and join tangentially, left turns fly over the middle, and
// helix ramps spiral down to the ground roads. The land round an interchange is kept free of buildings, and of every
// street but the two main roads under the highways (interchangeLand, used by buildView), so ramps sweep over park.
// Everything comes from planet-wide places, so an interchange continues into the neighbouring streets.
// Paths are polylines { x, y, h } in the street's map tiles (x east, y south), h the deck's top above the street's
// ground. Nothing here is saved.
import {
  W,
  cityBase,
  hasArm,
  isRoadOpen,
  roadWidthAt,
  cityStreetAt,
  isInTown,
  wildLayout,
  isWindow,
  landCell,
  H,
  NAMES,
  P,
  streetFrame,
  roadLane,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  ROAD_PERIOD,
  MAIN_WIDTH,
  HIGHWAY_EVERY,
  MAX_WIDTH,
  SIDE_WIDTH,
  roadIndexOf,
  roadFloor,
  roadStart,
  roadWidth,
  gen,
  cellRow,
  rowCount,
  topRow,
  groundTop,
  groundEnd,
  plainBase,
} from './world.js';
import { roadKind, KERB_ROOM } from './roads.js';
import { LAMP_GLASS } from './pixelPatterns.js';
import { BIG_CROSS, BIG_R } from './cornerShape.js';
import {
  stackRamps,
  pen,
  withHeights,
  rampRun,
  LAYOUT,
  HELIX_FROM,
  FLYOVER,
  LANE,
  LANES,
  MAIN_HALF,
  RAMP_W,
  REACH,
} from './interchange.js';
import { planetType, tintPlanet, planetCityClusters } from './planetTypes.js';
import { seaField, isPlanetSeaWater } from './streetLook.js';
import { wayRound } from './highwayDetours.js';
import { BENDS, bendIn } from './highwayBends.js';
import { accessesOn } from './highwayAccess.js';
import { LANE_TAPER, deckHalf, deckHalfAt, deckLanes, laneOf } from './highwayLanes.js';
import { hasPorts, planetPorts } from './ports.js';
import { planetAirports, hasAirports, inApproach } from './airports.js';

export { FLYOVER, REACH };
export const HIGHWAY_FROM = 1;
// Deck tops above the street: 19.8 m and 25.2 m, over the suspended railway's cross-heads (18.9 m, elevated.js BANDS).
export const LEVEL = { ns: 6.6, ew: 8.4 };
export const DECK = { slab: 0.2, asphalt: 0.04, parapet: 0.15, barrier: 0.25, lane: RAMP_W };
const FLUSH = 0.008; // asphalt level with the city road's
const SLIP_TOP = 0.055; // a slip road's asphalt on the ground, just over the land beside the city road
const SLIP_GREY = P.road[0]; // a slip road on the ground is the city road's asphalt: one surface where they meet
export const ROAD_CLEAR = 23; // streets other than the two main roads are taken out this close to a crossing
export const SPEED = { main: 7, ramp: 3.5 }; // tiles a second: about 75 and 40 km/h
// In roads: north-south highways every 16th road (3 round the planet), east-west ones every 8th (the planet is only
// 676 rows tall against 1600 columns, so 3 of them too: rows 147, 339 and 643).
export const EVERY = HIGHWAY_EVERY; // also read by game/airports.js, which keeps clear of every highway
const TAPER = 4; // tiles over which the deck widens from four lanes to six
const PYLON = 0.16;
// Lamps (2026-12-29): how far apart, how high over the deck, how far their arms reach, and the room they need above.
const LAMP_EVERY = 8;
const LAMP_H = 1.6;
const LAMP_ARM = 0.6;
const LAMP_AIR = LAMP_H + 0.4;
// An access ramp's arrows (tiles; `at`: where along it) and its sign: higher than a truck, as it hangs over the lane.
const ARROW = { at: [0.3, 0.5, 0.7], long: 0.9, head: 0.4, wide: 0.08, turn: 0.6, up: 0.004 };
const SIGN = { at: 0.2, post: 0.12, w: 0.9, h: 0.45, y: 1.3 };
const PYLON_EVERY = 3;
const MEDIAN_PIER = 0.14; // tiles across: slim enough for a truck in the lane on either side
const ISLAND_PIER = 0.5; // on the island of a road of eight lanes or more, under the widest decks
const DRAWN_PAST = 20; // main decks are drawn this far past the street's edges, over its neighbours
const NOISE = { from: REACH + 2, to: REACH + 18, h: 0.6 }; // noise barriers along the approaches
const GANTRY_AT = REACH + 4; // the exit's sign gantry stands this far before the crossing
// City highways (2026-11-01): on a small planet a highway has six lanes through its city streets (world.js cityStreetAt), a third
// each way outside the outer one. It leaves and joins the outer lane over LANE_TAPER tiles, where the deck widens. On real land
// there may be up to twelve (highwayLanes.js), each further one leaving and joining the lane beside it in the same way.
const CITY_CLEAR = NOISE.to + 2; // third lanes keep this far from any highway crossing (interchange approaches, signs)
// streets each way looked at for city streets along a highway: the planet's height, over half its width, so every
// street sees a span's real ends (a span cut short where the look stops would end differently in each street)
const CITY_SCAN = H;
const CITY_IN = 5; // a taper starts this far from a street's edge: a car driving in plans exits 4 tiles ahead

const mod = (v, n) => ((v % n) + n) % n;
const isTrail = (g) => g.some((cell) => cell.n === NAMES.road && cell.label === 'trail');
const isWaterStreet = (g) => g.filter((cell) => cell.n === NAMES.water).length > g.length * 0.45;
const AXIS_KEY = { ns: ROAD_EVERY_X, ew: ROAD_EVERY_Y };
const roadIndex = (axis, start) => roadIndexOf(start, AXIS_KEY[axis]);
const hasHighway = (axis, start) => mod(roadIndex(axis, start), EVERY[axis]) === 0;
const HIGHWAYS_PER_WRAP = ROAD_PERIOD / EVERY.ns; // north-south highways round the globe

// The four ways to drive, in map tiles (y grows south). Right-hand traffic: your right of heading d is right(d).
export const DIRS = { S: [0, 1], N: [0, -1], E: [1, 0], W: [-1, 0] };
const right = ([dx, dy]) => [-dy, dx];
const axisOf = ([dx]) => (dx === 0 ? 'ns' : 'ew');
const nameOf = ([dx, dy]) => Object.keys(DIRS).find((k) => DIRS[k][0] === dx && DIRS[k][1] === dy);

// Highway number k on `axis` runs over road k × EVERY, a four-lane main corridor (MAIN_WIDTH lanes wide): its
// planet-wide road start (first lane), the number of the highway nearest planet coordinate v, and the road starts
// of every highway starting within [from, to].
const highwayStart = (axis, k) => roadStart(k * EVERY[axis], AXIS_KEY[axis]);
const nearestHighwayK = (axis, v) => {
  const k = Math.floor(roadIndexOf(v, AXIS_KEY[axis]) / EVERY[axis]);
  return Math.abs(highwayStart(axis, k + 1) - v) < Math.abs(highwayStart(axis, k) - v) ? k + 1 : k;
};
const highwaysBetween = (axis, from, to) => {
  const starts = [];
  for (let k = nearestHighwayK(axis, from) - 1; k <= nearestHighwayK(axis, to) + 1; k++) {
    const s = highwayStart(axis, k);
    if (s >= from && s <= to) starts.push(s);
  }
  return starts;
};
const HALF = MAIN_WIDTH / 2; // from a highway's road start to its centre line

const interchangeCache = new Map();

// Whether a highway's road (its planet-wide start `road`) lies on dry land at k along it, a tile to spare all round.
function roadIsDry(isSeaAt, ns, road, k) {
  for (let off = 0; off < MAIN_WIDTH; off++) {
    const [gx, gy] = ns ? [road + 1 + off, k] : [k, road + 1 + off];
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      if (isSeaAt(gx + dx, gy + dy)) return false;
  }
  return true;
}

// Whether planet-wide tile (gx, gy) is no ground for a highway: sea, past a pole, or a mountain (the ground rises
// there, mountains.js). `planetG`: the planet's map, already flooded on an ocean world.
function noGroundFor(planetG, base) {
  const wrap = W * W;
  const sea = seaField(planetG, wrap, topRow(base));
  return (gx, gy) => {
    if (gy < groundTop(base) || gy >= groundEnd(base)) return true;
    const wx = mod(gx, wrap);
    const mountain = planetG[cellRow(base, gy) * W + Math.floor(wx / W)]?.n === NAMES.mtn;
    return mountain || Boolean(isPlanetSeaWater(sea, wx, gy, { base, wrap }));
  };
}

// Crossings that form an interchange on the planet: exactly one per designated urban/city area,
// placed outside the city cluster on its edge.
// On real land only those are left whose highways come down on a real road at either end (planetCoastalNetwork).
export function planetInterchanges(base, civ = 1) {
  if (civ >= HIGHWAY_FROM && isWindow(base)) planetCoastalNetwork(base, civ, isOceanWorld(base));
  return pickInterchanges(base, civ);
}
const isOceanWorld = (base) => planetType(base.replace(/@[^/:]+/g, '')) === 'ocean';
function pickInterchanges(base, civ) {
  if (civ === null || civ === undefined || civ < HIGHWAY_FROM) return [];
  const cacheKey = `${base}:${civ}`;
  if (interchangeCache.has(cacheKey)) return interchangeCache.get(cacheKey);

  const planetG = gen(1, base);
  const clusters = planetCityClusters(planetG, base, civ);
  if (!clusters.length) {
    interchangeCache.set(cacheKey, []);
    return [];
  }

  const allCitySet = new Set(clusters.flatMap((c) => c.tiles.map((t) => t.y * W + t.x)));

  // All highway crossings on the planet grid
  const crossings = [];
  const maxGx = W * W;
  const [minGy, maxGy] = [groundTop(base), groundEnd(base)];
  for (const roadX of highwaysBetween('ns', 0, maxGx - 1)) {
    const cx = roadX + HALF;
    for (const roadY of highwaysBetween('ew', minGy, maxGy - MAIN_WIDTH)) {
      const cy = roadY + HALF;
      const px = Math.floor(cx / W);
      const py = cellRow(base, cy);
      crossings.push({ cx, cy, px, py, nsRoad: roadX, ewRoad: roadY });
    }
  }

  const countOceanNeighbours = (px, py) => {
    let count = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = (((px + dx) % W) + W) % W;
        const ny = py + dy;
        if (ny < 0 || ny >= rowCount(base)) {
          count += 2;
          continue;
        }
        const tile = planetG[ny * W + nx];
        if (tile && (tile.n === NAMES.ocean || tile.n === NAMES.sand)) count++;
      }
    }
    return count;
  };

  // both highways must run right through, with room past the interchange to come down to the ground where they end:
  // ramps to a highway that is cut off before the crossing would join nothing
  const noGround = noGroundFor(isOceanWorld(base) ? tintPlanet(planetG, 'ocean') : planetG, base);
  const runsThrough = (c) => {
    for (let d = -THROUGH; d <= THROUGH; d++) {
      if (!roadIsDry(noGround, true, c.nsRoad, Math.floor(c.cy) + d)) return false;
      if (!roadIsDry(noGround, false, c.ewRoad, Math.floor(c.cx) + d)) return false;
    }
    return true;
  };

  const result = [];
  for (const cluster of clusters) {
    // Crossings strictly outside the designated urban/city area, on its edge and on solid land:
    let candidates = [];
    for (let dist = 1; dist <= 5; dist++) {
      candidates = crossings.filter((c) => {
        if (allCitySet.has(c.py * W + c.px)) return false; // outside urban area
        const tile = planetG[c.py * W + c.px];
        if (tile && (tile.n === NAMES.ocean || tile.n === NAMES.sand)) return false; // solid land only
        const nearby = cluster.tiles.some((t) => {
          const dx = Math.min(Math.abs(t.x - c.px), W - Math.abs(t.x - c.px));
          const dy = Math.abs(t.y - c.py);
          return Math.max(dx, dy) <= dist;
        });
        return nearby && runsThrough(c);
      });
      if (candidates.length) break;
    }
    // Highways are 16 blocks apart, so a city with no crossing near its edge gets no interchange.
    if (!candidates.length) continue;

    // Pick exactly one interchange for this city cluster on its edge:
    // Prioritize inland crossings with fewest ocean neighbours, then closest to city center
    const centerGx = cluster.centre.x * W + W / 2;
    const centerGy = groundTop(base) + cluster.centre.y * H + H / 2;
    candidates.sort((a, b) => {
      const penA = countOceanNeighbours(a.px, a.py);
      const penB = countOceanNeighbours(b.px, b.py);
      if (penA !== penB) return penA - penB;
      const da = Math.hypot(
        Math.min(Math.abs(a.cx - centerGx), maxGx - Math.abs(a.cx - centerGx)),
        a.cy - centerGy,
      );
      const db = Math.hypot(
        Math.min(Math.abs(b.cx - centerGx), maxGx - Math.abs(b.cx - centerGx)),
        b.cy - centerGy,
      );
      return da - db || a.cx - b.cx || a.cy - b.cy;
    });

    const chosen = candidates[0];
    if (!result.some((c) => c.cx === chosen.cx && c.cy === chosen.cy)) {
      result.push(chosen);
    }
  }

  interchangeCache.set(cacheKey, result);
  return result;
}

// Every interchange that reaches into this street, as local centres.
export function interchangeCentres(frame, rows, civ = 1) {
  if (civ === null || civ === undefined || civ < HIGHWAY_FROM) return [];
  if (frame.wrap === 0) {
    const crossings = [];
    for (const gx of highwaysBetween('ns', frame.gx0 - REACH - HALF, frame.gx0 + W + REACH))
      for (const gy of highwaysBetween('ew', frame.gy0 - REACH - HALF, frame.gy0 + rows + REACH)) {
        const x = gx + HALF - frame.gx0,
          y = gy + HALF - frame.gy0;
        if (x + REACH < 0 || x - REACH > W || y + REACH < 0 || y - REACH > rows) continue;
        crossings.push({
          x,
          y,
          nsRoad: gx - frame.gx0,
          ewRoad: gy - frame.gy0,
          cx: gx + HALF,
          cy: gy + HALF,
        });
      }
    return crossings;
  }
  const list = planetInterchanges(frame.base, civ);
  const crossings = [];
  for (const c of list) {
    let dx = c.cx - frame.gx0;
    if (frame.wrap) {
      if (dx > frame.wrap / 2) dx -= frame.wrap;
      else if (dx < -frame.wrap / 2) dx += frame.wrap;
    }
    const dy = c.cy - frame.gy0;
    if (dx + REACH < 0 || dx - REACH > W || dy + REACH < 0 || dy - REACH > rows) continue;
    let nsRoad = c.nsRoad - frame.gx0;
    if (frame.wrap) {
      if (nsRoad > frame.wrap / 2) nsRoad -= frame.wrap;
      else if (nsRoad < -frame.wrap / 2) nsRoad += frame.wrap;
    }
    const ewRoad = c.ewRoad - frame.gy0;
    crossings.push({ x: dx, y: dy, nsRoad, ewRoad, cx: c.cx, cy: c.cy });
  }
  return crossings;
}

const isSeaWaterCell = (cell) =>
  Boolean(cell && cell.n === NAMES.water && cell.label && cell.label !== 'canal');

const distSeg2D = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax,
    dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

const wrapShiftX = (gx, frame) => {
  if (!frame.wrap) return 0;
  let shift = 0;
  const lx = gx - frame.gx0;
  while (lx + shift > frame.wrap / 2 + W / 2) shift -= frame.wrap;
  while (lx + shift < -frame.wrap / 2 + W / 2) shift += frame.wrap;
  return shift;
};

const localXOf = (gx, frame) => gx + wrapShiftX(gx, frame) - frame.gx0;

const THROUGH = REACH + Math.ceil(rampRun(LEVEL.ew)) + 4; // tiles of dry land either side of an interchange
const COASTAL_REACH = 15;
// Coastal interchanges this far from a street still reach it when a curved boulevard ramp extends across a street seam.
const NODE_REACH = 56;
// A coastal T's left turns: their flyovers pass this far over the deck below (the second over the first), turning on
// this radius. The stem reach leaves room for the higher one to come down at 20° after it clears the parkway.
const BEND_R = 12.5; // a highway's corner at the coast: wide enough for two buses to pass each other in it
// A highway's L elbow (a corner at the coast, or an end that turns onto a cross-road): its middle line's radius at the least, so
// the deck's inner edge comes round on the ground's 12 m curve (cornerShape.js BIG_R; Rex, 2026-12-29).
const ELBOW_R = BIG_R + MAIN_HALF.plain;
const LEVEL_END = 2; // tiles a highway's end ramp runs level before its foot: room for round corners at the junction
const T_FLY = 1.65;
// A ramp's curve where it turns off or onto a highway or a road (a coastal T's left turns, its compact turns): radius of its middle
// line at the least, so its inner edge comes round on the ground's 12 m curve (BIG_R; Rex, 2026-12-30: every join of roads and highways).
const RAMP_CURVE = BIG_R + RAMP_W / 2;
const T_TURN = RAMP_CURVE;
// Tiles over which a ramp at a T-junction leaves or joins the stem, and the parkway, where it moves a lane across: long
// enough for a curve, not a kink.
const JOIN = { stem: 4, parkway: 5 };
const T_STEM = 2.9 + JOIN.stem + rampRun(2 * T_FLY);
const BEND_ROOM = 60; // tiles of its line a highway keeps between a bend and its end: room for the ramps there
const DETOUR_CLEAR = 4; // tiles kept free each side of a detour's centre line (its deck is 2.2 wide each way)
const coastalNetworkCache = new Map();

function buildSCurveSamples(cAxis, v0, v1, cA, cB, level) {
  const span = v1 - v0;
  const dc = cB - cA;
  const n = Math.max(10, Math.ceil(span / 0.5));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const v = v0 + span * k;
    const c = cA + (dc * (1 - Math.cos(Math.PI * k))) / 2;
    const dcdv = (dc * Math.PI * Math.sin(Math.PI * k)) / (2 * Math.max(1e-4, span));
    const gx = cAxis === 'ew' ? v : c;
    const gy = cAxis === 'ew' ? c : v;
    const tx = cAxis === 'ew' ? 1 : dcdv;
    const ty = cAxis === 'ew' ? dcdv : 1;
    const tl = Math.hypot(tx, ty) || 1;
    pts.push({ gx, gy, h: level, rx: -ty / tl, ry: tx / tl });
  }
  return pts;
}

// Planet-wide connected coastal highway network: pairs neighbouring highway terminations along every
// shoreline into continuous 4-lane Coastal Parkways (straight over ground streets or smooth S-curves
// following diagonal coasts) linking 3-way T-interchanges and 90-degree coastal corner curves across streets.
export function planetCoastalNetwork(base, civ, isOcean) {
  const cacheKey = `${base}:${isOcean ? 'ocean' : 'land'}:${civ}`;
  if (coastalNetworkCache.has(cacheKey)) return coastalNetworkCache.get(cacheKey);

  const rawPlanet = gen(1, base);
  const planetG = isOcean ? tintPlanet(rawPlanet, 'ocean') : rawPlanet;
  const wrap = W * W;
  const [minGy, maxGy] = [groundTop(base), groundEnd(base)];
  const noGround = noGroundFor(planetG, base);
  const seaGrid = new Uint8Array(wrap * (maxGy - minGy));

  const isMountainAt = (gx, gy) =>
    planetG[cellRow(base, gy) * W + Math.floor(mod(gx, wrap) / W)]?.n === NAMES.mtn;
  const isSeaAt = (gx, gy) => {
    if (gy < minGy || gy >= maxGy) return true;
    const wx = mod(gx, wrap);
    const idx = (gy - minGy) * wrap + wx;
    let v = seaGrid[idx];
    if (v === 0) {
      // mountains count as sea: the ground rises there (mountains.js), so highways end at their foot or go round it
      v = noGround(wx, gy) ? 2 : 1;
      seaGrid[idx] = v;
    }
    return v === 2;
  };

  // tiles under a detour round a mountain: nothing else is built over them
  const taken = new Set();
  const isTaken = (gx, gy) => taken.has(gy * wrap + mod(gx, wrap));

  const nearSeaAt = (gx, gy, rad) => {
    const x0 = Math.floor(gx - rad),
      x1 = Math.floor(gx + rad);
    const y0 = Math.floor(gy - rad),
      y1 = Math.floor(gy + rad);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (isSeaAt(tx, ty) || isTaken(tx, ty)) return true;
      }
    }
    return false;
  };

  const stackList = pickInterchanges(base, civ);
  const stems = [];

  // 1. Scan all 20 NS highway lines (gy = 0 .. H*H - 1)
  for (const roadX of highwaysBetween('ns', 0, wrap - 1)) {
    const isDryK = (gy) => roadIsDry(isSeaAt, true, roadX, gy);
    let cur = minGy;
    for (let gy = minGy; gy <= maxGy; gy++) {
      if (gy < maxGy && isDryK(gy)) continue;
      if (gy - cur >= 16) {
        stems.push({
          id: `ns:${roadX}:${cur}`,
          axis: 'ns',
          roadGlobal: roadX,
          centreGlobal: roadX + HALF,
          gStart: cur,
          gEnd: gy,
          terminatesStart: cur > minGy,
          terminatesEnd: gy < maxGy,
          fullRing: false,
          startTerm: null,
          endTerm: null,
        });
      }
      cur = gy + 1;
    }
  }

  // 2. Scan all 14 EW highway lines (gx = 0 .. W*W - 1, circularly wrapped)
  for (const roadY of highwaysBetween('ew', minGy, maxGy - MAIN_WIDTH)) {
    const isDryK = (gx) => roadIsDry(isSeaAt, false, roadY, gx);
    let firstSea = -1;
    for (let gx = 0; gx < wrap; gx++) {
      if (!isDryK(gx)) {
        firstSea = gx;
        break;
      }
    }
    if (firstSea < 0) {
      stems.push({
        id: `ew:${roadY}:ring`,
        axis: 'ew',
        roadGlobal: roadY,
        centreGlobal: roadY + HALF,
        gStart: 0,
        gEnd: wrap,
        terminatesStart: false,
        terminatesEnd: false,
        fullRing: true,
        startTerm: null,
        endTerm: null,
      });
      continue;
    }
    let runStart = null;
    for (let step = 1; step <= wrap; step++) {
      const k = firstSea + step;
      const dry = step < wrap && isDryK(k);
      if (dry) {
        if (runStart === null) runStart = k;
      } else if (runStart !== null) {
        const len = k - runStart;
        if (len >= 16) {
          const normStart = mod(runStart, wrap);
          stems.push({
            id: `ew:${roadY}:${normStart}`,
            axis: 'ew',
            roadGlobal: roadY,
            centreGlobal: roadY + HALF,
            gStart: normStart,
            gEnd: normStart + len,
            terminatesStart: true,
            terminatesEnd: true,
            fullRing: false,
            startTerm: null,
            endTerm: null,
          });
        }
        runStart = null;
      }
    }
  }

  // 3. Build coastal termination descriptors and candidate perpendicular ground-road alignments
  const terms = [];
  const makeTerm = (stem, isEnd) => {
    const ns = stem.axis === 'ns';
    const d = isEnd ? (ns ? DIRS.S : DIRS.E) : ns ? DIRS.N : DIRS.W;
    const r = right(d);
    const shore = nameOf(d);
    const sign = isEnd ? 1 : -1;
    const coastEdge = isEnd ? stem.gEnd : stem.gStart;
    const spanLen = stem.gEnd - stem.gStart;
    const otherTerminates = isEnd ? stem.terminatesStart : stem.terminatesEnd;
    let inlandLimit = otherTerminates ? spanLen / 2 - 1 : spanLen - 2;

    for (const c of stackList) {
      if (ns && c.nsRoad === stem.roadGlobal) {
        const dist = isEnd ? coastEdge - c.cy : c.cy - coastEdge;
        if (dist > 0) inlandLimit = Math.min(inlandLimit, dist - REACH - 2);
      } else if (!ns && c.ewRoad === stem.roadGlobal) {
        let cAlong = c.cx;
        while (cAlong < stem.gStart) cAlong += wrap;
        while (cAlong >= stem.gStart + wrap) cAlong -= wrap;
        const dist = isEnd ? coastEdge - cAlong : cAlong - coastEdge;
        if (dist > 0) inlandLimit = Math.min(inlandLimit, dist - REACH - 2);
      }
    }

    const perpEvery = ns ? ROAD_EVERY_Y : ROAD_EVERY_X;
    const maxInset = Math.min(20, inlandLimit - 4.5);
    const validCands = [];
    if (maxInset >= 3.3) {
      const cFrom = Math.min(coastEdge - sign * 3.3, coastEdge - sign * maxInset);
      const cTo = Math.max(coastEdge - sign * 3.3, coastEdge - sign * maxInset);
      const rIdx0 = roadFloor(cFrom, perpEvery) - 1;
      const rIdx1 = roadFloor(cTo, perpEvery) + 1;
      const roadCands = [];
      for (let rIdx = rIdx0; rIdx <= rIdx1; rIdx++) {
        const cRoad = roadStart(rIdx, perpEvery) + roadWidth(rIdx) / 2;
        const inset = sign * (coastEdge - cRoad);
        if (inset < 3.3 || inset > maxInset) continue;
        const ox = ns ? stem.centreGlobal : cRoad;
        const oy = ns ? cRoad : stem.centreGlobal;
        if (!nearSeaAt(ox, oy, 2.6)) roadCands.push({ c: cRoad, inset });
      }
      roadCands.sort((a, b) => a.inset - b.inset);
      for (const rc of roadCands) validCands.push(rc.c);

      if (!validCands.length) {
        for (let inset = 3.5; inset <= maxInset; inset += 1.0) {
          const cPos = coastEdge - sign * inset;
          const ox = ns ? stem.centreGlobal : cPos;
          const oy = ns ? cPos : stem.centreGlobal;
          if (!nearSeaAt(ox, oy, 2.3)) validCands.push(cPos);
        }
      }
    }

    const fallbackInset = Math.min(1.8, Math.max(0.6, Math.max(2, inlandLimit) * 0.2));
    const defaultCoast = validCands[0] ?? coastEdge - sign * fallbackInset;
    const term = {
      stem,
      isEnd,
      ns,
      d,
      r,
      shore,
      sign,
      coastEdge,
      posCoord: stem.centreGlobal,
      inlandLimit,
      validCands,
      coastGlobal: defaultCoast,
      lockedCoast: null,
      canConnect: validCands.length > 0 && inlandLimit >= 6.5,
      mode: 'boulevard',
      parkwayRoadId: null,
    };
    terms.push(term);
    return term;
  };

  for (const stem of stems) {
    if (stem.terminatesStart) stem.startTerm = makeTerm(stem, false);
    if (stem.terminatesEnd) stem.endTerm = makeTerm(stem, true);
  }

  // Helper: check if another parallel stem blocks a 2-period coastal bridge at perp coordinate cMid
  const blockedByIntermediateStem = (ns, midPos, cMid) => {
    const normMid = ns ? mod(midPos, wrap) : midPos;
    return stems.some((s) => {
      if ((s.axis === 'ns') !== ns || Math.abs(s.centreGlobal - normMid) > 1) return false;
      if (s.fullRing) return true;
      let cm = cMid;
      if (!ns) {
        while (cm < s.gStart - wrap / 2) cm += wrap;
        while (cm > s.gEnd + wrap / 2) cm -= wrap;
      }
      return cm >= s.gStart - 4 && cm <= s.gEnd + 4;
    });
  };

  const blockedByStack = (ns, pos0, pos1, c0, c1) => {
    const cMin = Math.min(c0, c1) - REACH,
      cMax = Math.max(c0, c1) + REACH;
    return stackList.some((st) => {
      if (ns) {
        if (st.cy < cMin || st.cy > cMax) return false;
        let sx = st.cx;
        while (sx < pos0 - wrap / 2) sx += wrap;
        while (sx > pos1 + wrap / 2) sx -= wrap;
        return sx >= pos0 - REACH && sx <= pos1 + REACH;
      }
      if (st.cy < pos0 - REACH || st.cy > pos1 + REACH) return false;
      let sx = st.cx;
      while (sx < cMin - wrap / 2) sx += wrap;
      while (sx > cMax + wrap / 2) sx -= wrap;
      return sx >= cMin && sx <= cMax;
    });
  };

  // 4. Pair consecutive terminations along each of the 4 shore orientations ('S', 'N', 'E', 'W')
  const links = [];
  for (const shore of ['S', 'N', 'E', 'W']) {
    const ns = shore === 'S' || shore === 'N';
    const hwAxis = ns ? 'ns' : 'ew';
    const kOf = (pos) => nearestHighwayK(hwAxis, pos - HALF);
    // Deduplicate at most one termination per posCoord closest to the open coast, sorted along posCoord
    const byPos = new Map();
    for (const t of terms) {
      if (t.shore !== shore || !t.canConnect) continue;
      const prev = byPos.get(t.posCoord);
      if (!prev || t.sign * (t.coastEdge - prev.coastEdge) > 0) byPos.set(t.posCoord, t);
    }
    const list = [...byPos.values()].sort((a, b) => a.posCoord - b.posCoord);
    if (list.length < 2) continue;

    const pairCount = ns ? list.length : list.length - 1;
    for (let idx = 0; idx < pairCount; idx++) {
      const A = list[idx];
      const B = list[(idx + 1) % list.length];
      if (A === B) continue;
      const wrapped = idx + 1 >= list.length;
      const posA = A.posCoord;
      const posB = wrapped ? B.posCoord + wrap : B.posCoord;
      // neighbouring highways, or one apart with nothing in between
      const kA = kOf(posA);
      const dk = kOf(B.posCoord) + (wrapped ? HIGHWAYS_PER_WRAP : 0) - kA;
      if (dk !== 1 && dk !== 2) continue;
      if (
        dk === 2 &&
        blockedByIntermediateStem(
          ns,
          highwayStart(hwAxis, kA + 1) + HALF,
          (A.coastGlobal + B.coastGlobal) / 2,
        )
      )
        continue;

      const isCandValidFor = (T, cVal) => {
        const inset = T.sign * (T.coastEdge - cVal);
        return inset >= 3.2 && inset <= Math.min(22, T.inlandLimit - 4.5);
      };

      // Option 1: Try straight shared Coastal Parkway coordinate cCommon
      const poolA = A.lockedCoast !== null ? [A.lockedCoast] : A.validCands;
      const poolB = B.lockedCoast !== null ? [B.lockedCoast] : B.validCands;
      const sharedSet = new Set();
      for (const c of poolA) if (isCandValidFor(B, c)) sharedSet.add(c);
      for (const c of poolB) if (A.lockedCoast === null && isCandValidFor(A, c)) sharedSet.add(c);
      const targetMid = (A.coastGlobal + B.coastGlobal) / 2;
      const sharedCands = [...sharedSet].sort((x, y) => Math.abs(x - targetMid) - Math.abs(y - targetMid));

      let connected = false;
      for (const cCommon of sharedCands) {
        if (B.lockedCoast !== null && Math.abs(B.lockedCoast - cCommon) > 1e-4) continue;
        if (blockedByStack(ns, posA, posB, cCommon, cCommon)) continue;
        let dryAll = true;
        for (let v = posA; v <= posB; v += 1.5) {
          if (nearSeaAt(ns ? v : cCommon, ns ? cCommon : v, 2.4)) {
            dryAll = false;
            break;
          }
        }
        if (dryAll) {
          A.coastGlobal = cCommon;
          A.lockedCoast = cCommon;
          B.coastGlobal = cCommon;
          B.lockedCoast = cCommon;
          links.push({ A, B, ns, posA, posB, kind: 'straight', cA: cCommon, cB: cCommon });
          connected = true;
          break;
        }
      }
      if (connected) continue;

      // Option 2: Try smooth 4-lane S-curve Coastal Parkway across diagonal shoreline
      const cA = A.lockedCoast ?? A.coastGlobal;
      const cB = B.lockedCoast ?? B.coastGlobal;
      if (Math.abs(cA - cB) > 34 || blockedByStack(ns, posA, posB, cA, cB)) continue;
      const throat = 11.5;
      const v0 = posA + throat;
      const v1 = posB - throat;
      if (v1 - v0 < 14) continue;

      let dryCurve = true;
      for (let v = posA; v <= v0 && dryCurve; v += 1.5) {
        if (nearSeaAt(ns ? v : cA, ns ? cA : v, 2.4)) dryCurve = false;
      }
      for (let v = v1; v <= posB && dryCurve; v += 1.5) {
        if (nearSeaAt(ns ? v : cB, ns ? cB : v, 2.4)) dryCurve = false;
      }
      const cAxis = ns ? 'ew' : 'ns';
      const samples = dryCurve ? buildSCurveSamples(cAxis, v0, v1, cA, cB, LEVEL[ns ? 'ns' : 'ew']) : [];
      for (const sp of samples) {
        if (nearSeaAt(sp.gx, sp.gy, 2.4)) {
          dryCurve = false;
          break;
        }
      }
      if (dryCurve) {
        A.coastGlobal = cA;
        A.lockedCoast = cA;
        B.coastGlobal = cB;
        B.lockedCoast = cB;
        links.push({ A, B, ns, posA, posB, kind: 'sCurve', cA, cB, v0, v1, samples });
      }
    }
  }

  // Where a highway meets a mountain, it goes round the foot and on along its own line where there is a way
  // (highwayDetours.js); both its ends there are then the detour's, not a coast's.
  const detours = [];
  const linked = (T) => links.some((l) => l.A === T || l.B === T); // it carries on along the shore
  const take = (points) => {
    for (const p of points)
      for (let dy = -DETOUR_CLEAR; dy <= DETOUR_CLEAR; dy++)
        for (let dx = -DETOUR_CLEAR; dx <= DETOUR_CLEAR; dx++)
          taken.add((Math.floor(p.gy) + dy) * wrap + mod(Math.floor(p.gx) + dx, wrap));
  };
  const airports = hasAirports(civ) ? planetAirports(base) : [];
  const decks = [
    ...stems.map((o) => ({
      stem: o,
      axis: o.axis,
      centre: o.centreGlobal,
      from: o.gStart,
      to: o.gEnd,
      ring: o.fullRing,
      level: LEVEL[o.axis],
    })),
    ...links
      .filter((l) => l.kind === 'straight')
      .map((l) => ({
        axis: l.ns ? 'ew' : 'ns',
        centre: l.cA,
        from: l.posA,
        to: l.posB,
        level: LEVEL[l.ns ? 'ns' : 'ew'],
      })),
  ];
  for (const l of links) if (l.kind === 'sCurve') take(l.samples);
  const clearFor = (own, level) => {
    const known = new Map();
    const apart = (a, b) => {
      const d = mod(a - b, wrap);
      return Math.min(d, wrap - d);
    };
    // `crossing`: the way a straight piece runs, or null on a curve
    const check = (gx, gy, crossing) => {
      if (gy < minGy + DETOUR_CLEAR || gy > maxGy - DETOUR_CLEAR) return false;
      // the middle and both sides: the points along a piece lie at most a tile apart, so together they see it all
      for (const dy of [-DETOUR_CLEAR, 0, DETOUR_CLEAR])
        for (const dx of [-DETOUR_CLEAR, 0, DETOUR_CLEAR])
          if (isSeaAt(gx + dx, gy + dy) || isTaken(gx + dx, gy + dy)) return false;
      const STACK = REACH + DETOUR_CLEAR;
      if (stackList.some((c) => apart(gx, c.cx) <= STACK && Math.abs(gy - c.cy) <= STACK)) return false;
      if (airports.length && inApproach(base, gx, gy)) return false;
      const inFence = (a) =>
        mod(gx - a.gx + DETOUR_CLEAR, wrap) < a.w + 2 * DETOUR_CLEAR &&
        gy > a.gy - DETOUR_CLEAR &&
        gy < a.gy + a.h + DETOUR_CLEAR;
      if (airports.some(inFence)) return false;
      return !decks.some((o) => {
        if (own.includes(o.stem)) return false;
        const ns = o.axis === 'ns';
        const across = ns ? apart(gx, o.centre) : Math.abs(gy - o.centre);
        if (across > 2 * DETOUR_CLEAR) return false;
        const along = ns ? gy - o.from : mod(gx - o.from + wrap / 2, wrap) - wrap / 2;
        const past = o.ring ? Infinity : Math.min(along, o.to - o.from - along); // how far in from its nearer end
        if (past < -2 * DETOUR_CLEAR) return false;
        // over or under it, as highways cross: straight across, on another level, clear of the ramps at its ends
        return !(crossing === (ns ? 'ew' : 'ns') && o.level !== level && past > NODE_REACH / 2);
      });
    };
    return (p, straightOn) => {
      const crossing = straightOn ? (p.rx ? 'ns' : 'ew') : null;
      const [gx, gy] = [Math.floor(p.gx), Math.floor(p.gy)];
      const key = (gy * 4 * wrap + gx) * 3 + (crossing === 'ns' ? 1 : crossing === 'ew' ? 2 : 0);
      if (!known.has(key)) known.set(key, check(gx, gy, crossing));
      return known.get(key);
    };
  };
  for (const from of stems) {
    if (!from.endTerm || linked(from.endTerm)) continue;
    const ns = from.axis === 'ns';
    // the next stretch of the same highway, round the globe for an east-west one
    const gapTo = (o) => (ns ? o.gStart - from.gEnd : mod(o.gStart - from.gEnd, wrap));
    const to = stems
      .filter((o) => o.axis === from.axis && o.roadGlobal === from.roadGlobal && o.startTerm && gapTo(o) > 0)
      .sort((a, b) => gapTo(a) - gapTo(b))[0];
    if (!to || linked(to.startTerm)) continue;
    const gap = gapTo(to);
    const mountain = Array.from({ length: Math.ceil(gap) }, (_, k) => from.gEnd + k).some((v) =>
      ns ? isMountainAt(from.centreGlobal, v) : isMountainAt(v, from.centreGlobal),
    );
    if (!mountain) continue;
    const way = wayRound({
      axis: from.axis,
      centre: from.centreGlobal,
      from: { edge: from.gEnd, room: from.endTerm.inlandLimit },
      to: { edge: from.gEnd + gap, room: to.startTerm.inlandLimit },
      level: LEVEL[from.axis],
      clear: clearFor([from, to], LEVEL[from.axis]),
    });
    if (!way) continue;
    const detour = { from, to, pieces: way.pieces };
    detours.push(detour);
    from.endTerm.stemCut = way.start;
    to.startTerm.stemCut = to.gStart + (way.end - from.gEnd - gap);
    for (const T of [from.endTerm, to.startTerm]) T.mode = 'detour';
    take(way.pieces.flatMap((piece) => piece.samples));
  }

  // In open country a highway bends (highwayBends.js): its stem is cut there and goes on past the bend as another one.
  const bends = [];
  const bendTerm = (stem, isEnd, stemCut) => ({
    stem,
    isEnd,
    ns: stem.axis === 'ns',
    mode: 'detour',
    isBend: true,
    stemCut,
  });
  const inPort = (gx, gy) =>
    ports.some(
      (p) =>
        mod(gx - p.gx + DETOUR_CLEAR, wrap) < p.w + 2 * DETOUR_CLEAR &&
        gy > p.gy - DETOUR_CLEAR &&
        gy < p.gy + p.h + DETOUR_CLEAR,
    );
  const ports = isWindow(base) && hasPorts(civ) ? planetPorts(base) : [];
  // a column's own place on the planet, whichever window it is seen from
  const colOf = (gx) => landCell(base, Math.floor(mod(gx, wrap) / W)).col * W + (mod(gx, wrap) % W);
  const bendStem = (whole) => {
    const { axis } = whole;
    const ns = axis === 'ns';
    const { slot } = BENDS[axis];
    const isClear = clearFor([whole], LEVEL[axis]);
    const isFree = (p, straightOn) => isClear(p, straightOn) && !inPort(Math.floor(p.gx), Math.floor(p.gy));
    // a highway of the other kind is crossed straight, wherever its line runs
    const isByLine = (p) => {
      const v = ns ? p.gy : p.gx;
      const other = ns ? 'ew' : 'ns';
      return Math.abs(highwayStart(other, nearestHighwayK(other, v)) + HALF - v) <= 2 * DETOUR_CLEAR + 1;
    };
    const isOpen = (p, straightOn) => {
      const [gx, gy] = [Math.floor(p.gx), Math.floor(p.gy)];
      if ((!straightOn && isByLine(p)) || isInTown(base, gx, gy)) return false;
      return [-DETOUR_CLEAR, 0, DETOUR_CLEAR].every((dy) =>
        [-DETOUR_CLEAR, 0, DETOUR_CLEAR].every((dx) => !isSeaAt(gx + dx, gy + dy)),
      );
    };
    let stem = whole; // the stretch that is left to bend
    let last = whole.fullRing ? whole.gStart + wrap : whole.gEnd;
    for (let at = Math.ceil(whole.gStart / slot) * slot; at + slot <= last; at += slot) {
      const name = ns ? `${colOf(whole.roadGlobal)}:${at}` : `${colOf(at)}:${whole.roadGlobal}`;
      const bend = bendIn({
        axis,
        centre: whole.centreGlobal,
        at,
        level: LEVEL[axis],
        seed: `${plainBase(base)}:bend:${axis}:${name}`,
        isOpen,
        isFree,
      });
      if (!bend) continue;
      const { startTerm, endTerm } = stem;
      // how much of its line is left on either side (an end of its own takes some for its ramps)
      const before = bend.start - (startTerm?.stemCut ?? stem.gStart);
      const after = (endTerm?.stemCut ?? stem.gEnd) - bend.end;
      if ((startTerm && before < BEND_ROOM) || (endTerm && after < BEND_ROOM)) continue;
      if (stem.fullRing) {
        // cut open at its first bend: one stretch from there all the way round
        Object.assign(stem, { fullRing: false, gStart: bend.end, gEnd: bend.start + wrap });
        Object.assign(stem, { terminatesStart: true, terminatesEnd: true });
        stem.startTerm = bendTerm(stem, false, bend.end);
        stem.endTerm = bendTerm(stem, true, bend.start + wrap);
        last = stem.gEnd;
        bends.push({ from: stem, to: stem, pieces: bend.pieces });
      } else {
        const next = { ...stem, id: `${stem.id}:${bend.end}`, gStart: bend.end, terminatesStart: true };
        next.startTerm = bendTerm(next, false, bend.end);
        if (endTerm) {
          endTerm.stem = next;
          endTerm.inlandLimit = Math.min(endTerm.inlandLimit ?? Infinity, after - 2);
        }
        if (startTerm) startTerm.inlandLimit = Math.min(startTerm.inlandLimit ?? Infinity, before - 2);
        Object.assign(stem, { gEnd: bend.start, terminatesEnd: true });
        stem.endTerm = bendTerm(stem, true, bend.start);
        for (const other of [...detours, ...bends]) if (other.from === stem) other.from = next;
        bends.push({ from: stem, to: next, pieces: bend.pieces });
        stems.push(next);
        stem = next;
      }
      take(bend.pieces.flatMap((piece) => piece.samples));
    }
  };
  if (isWindow(base)) for (const stem of [...stems]) bendStem(stem);

  // The outermost crossing on a stem's ground road that its waterfront street keeps, either curving 90° at elevated
  // height onto the coastal cross-road (followed by a straight 4-lane 20° flyover approach) or descending straight
  // along the 4-lane boulevard into the coastal ground road intersection.
  const dryTile = (gx, gy) =>
    !isTaken(gx, gy) &&
    !isSeaAt(gx, gy) &&
    !isSeaAt(gx + 1, gy) &&
    !isSeaAt(gx - 1, gy) &&
    !isSeaAt(gx, gy + 1) &&
    !isSeaAt(gx, gy - 1);
  // Whether a stretch of ground road is there, dry and public all the way: road `index` on `every` from crossing road m to m + 1.
  const stretches = new Map();
  const stretchId = (every, index, m) =>
    every === ROAD_EVERY_X ? `x${mod(index, ROAD_PERIOD)}:${m}` : `y${index}:${mod(m, ROAD_PERIOD)}`;
  // The ends that have come down: { node, under }, the crossing and the stretches of road their ramps take. No two share a crossing, and none
  // takes a road beside another's.
  const landings = [];
  const landingAt = (alongEvery, road, cross, under) => {
    const [i, j] = alongEvery === ROAD_EVERY_Y ? [road, cross] : [cross, road];
    const node = `${mod(i, ROAD_PERIOD)},${j}`;
    const beside = [
      stretchId(ROAD_EVERY_X, i, j - 1),
      stretchId(ROAD_EVERY_X, i, j),
      stretchId(ROAD_EVERY_Y, j, i - 1),
      stretchId(ROAD_EVERY_Y, j, i),
    ];
    if (landings.some((l) => l.node === node || l.beside.some((id) => under.includes(id)))) return null;
    return { node, beside, under };
  };
  const isStretchReal = (every, index, m) => {
    const id = stretchId(every, index, m);
    if (landings.some(({ under }) => under.includes(id))) return false;
    if (!stretches.has(id)) stretches.set(id, findStretch(every, index, m));
    return stretches.get(id);
  };
  const isFenced = (gx, gy) =>
    [...airports, ...ports].some((a) => mod(gx - a.gx, wrap) < a.w && gy >= a.gy && gy < a.gy + a.h);
  const findStretch = (every, index, m) => {
    if (!isRoadOpen(base, every, index, m)) return false;
    const other = every === ROAD_EVERY_X ? ROAD_EVERY_Y : ROAD_EVERY_X;
    const [from, to] = [roadStart(m, other), roadStart(m + 1, other) + roadWidth(m + 1)];
    const first = roadStart(index, every);
    for (let u = from; u < to; u++)
      for (let v = first; v < first + roadWidth(index); v++) {
        const [gx, gy] = every === ROAD_EVERY_X ? [v, u] : [u, v];
        if (!dryTile(gx, gy) || isFenced(gx, gy)) return false;
      }
    return true;
  };
  // Whether road `index` leaves crossing road c as the start of a winding road, one way or the other.
  const isWindingOff = (every, index, c) =>
    [-1, 1].some(
      (way) => hasArm(base, every, index, c, way) && !isRoadOpen(base, every, index, way > 0 ? c : c - 1),
    );
  // Whether a ramp that comes down at the crossing of `road` (running as the highway does, by `acrossEvery`) and `cross` meets a road that carries on: with
  // the roads that stop short taken away one after another (as realms.js trimRoadStubs does), some way on is left. `isUnder(road, m)`
  // / `isUnderCross(cross, m)`: stretches the ramp itself takes. What lies past LEADS_FAR crossings counts as carrying on.
  const LEADS_FAR = 4;
  const leadsSomewhere = (alongEvery, acrossEvery, road, cross, isUnder, isUnderCross) => {
    const id = (r, c) => r * 65536 + c;
    const arms = new Map();
    const onward = new Set();
    const join = (a, b) => {
      for (const [n, o] of [
        [a, b],
        [b, a],
      ]) {
        if (!arms.has(n)) arms.set(n, new Set());
        arms.get(n).add(o);
      }
    };
    for (let r = road - LEADS_FAR; r <= road + LEADS_FAR; r++)
      for (let c = cross - LEADS_FAR; c <= cross + LEADS_FAR; c++) {
        // a winding road starts there: it leads to another junction (countryRoads.js)
        if (isWindingOff(acrossEvery, r, c) || isWindingOff(alongEvery, c, r)) onward.add(id(r, c));
        if (c < cross + LEADS_FAR && !isUnder(r, c) && isStretchReal(acrossEvery, r, c))
          join(id(r, c), id(r, c + 1));
        if (r < road + LEADS_FAR && !isUnderCross(c, r) && isStretchReal(alongEvery, c, r))
          join(id(r, c), id(r + 1, c));
      }
    const foot = id(road, cross);
    const isEdge = (n) => {
      const c = ((((n - cross + LEADS_FAR) % 65536) + 65536) % 65536) + cross - LEADS_FAR;
      const r = (n - c) / 65536;
      return Math.abs(r - road) === LEADS_FAR || Math.abs(c - cross) === LEADS_FAR || onward.has(n);
    };
    const ends = [...arms.keys()];
    while (ends.length) {
      const n = ends.pop();
      if (n === foot || isEdge(n) || arms.get(n)?.size !== 1) continue;
      const [next] = arms.get(n);
      arms.delete(n);
      arms.get(next).delete(n);
      ends.push(next);
    }
    if (isWindingOff(alongEvery, cross, road)) return true;
    return [id(road - 1, cross), id(road + 1, cross)].some((n) => arms.get(foot)?.has(n));
  };
  const boulevardPlan = (T) => {
    const { stem, ns, sign, coastEdge, posCoord, rampLen } = T;
    const alongEvery = ns ? ROAD_EVERY_Y : ROAD_EVERY_X;
    const acrossEvery = ns ? ROAD_EVERY_X : ROAD_EVERY_Y;
    const dryBox = (a0, a1, c0, c1) => {
      for (let a = Math.floor(a0); a < Math.ceil(a1); a++)
        for (let c = Math.floor(c0); c < Math.ceil(c1); c++)
          if (!(ns ? dryTile(c, a) : dryTile(a, c))) return false;
      return true;
    };
    const seaScoreNear = (alongC, acrossC) => {
      const gx = ns ? acrossC : alongC;
      const gy = ns ? alongC : acrossC;
      let count = 0;
      for (let dAlong = -16; dAlong <= 16; dAlong += 4) {
        for (let dAcross = -16; dAcross <= 16; dAcross += 4) {
          if (isSeaAt(gx + (ns ? dAcross : dAlong), gy + (ns ? dAlong : dAcross))) count++;
        }
      }
      return count;
    };
    const nearStack = (gx, gy, margin) =>
      stackList.some((c) => {
        let dx = Math.abs(gx - c.cx);
        if (dx > wrap / 2) dx = wrap - dx;
        const dy = Math.abs(gy - c.cy);
        return dx <= margin && dy <= margin;
      });

    const road = stem.roadGlobal;
    const sIdx = roadIndexOf(road, acrossEvery);
    const rSign = T.r[0] + T.r[1];
    const R_mid = ELBOW_R;
    const minArc = (Math.PI / 2) * (R_mid - LANE.outer);

    const tryCurvedTo4Lane = (requireFlatCurve) => {
      let idx = roadIndexOf(coastEdge, alongEvery) + sign;
      for (let n = 0; n < 8; n++, idx -= sign) {
        const a0 = roadStart(idx, alongEvery),
          a1 = a0 + roadWidth(idx);
        if (sign > 0 ? a1 > coastEdge : a0 < coastEdge) continue;
        const cCross = (a0 + a1) / 2;
        const validSides = [];
        for (const turnSign of [-1, 1]) {
          const wStep = turnSign * rSign;
          for (let stepBlocks = 1; stepBlocks <= 4; stepBlocks++) {
            const pIdx = sIdx + wStep * stepBlocks;
            if (roadWidth(pIdx) !== MAIN_WIDTH) continue;
            const pStart = roadStart(pIdx, acrossEvery);
            const pEdge = wStep > 0 ? pStart + 0.5 : pStart + roadWidth(pIdx) - 0.5;
            const wFoot = Math.abs(pEdge - posCoord);
            const wLine = Math.max(2.0, wFoot - R_mid);
            if (requireFlatCurve && wLine < rampLen - 0.1) continue;
            const uPre = requireFlatCurve ? 0 : Math.max(0, Math.ceil(rampLen - (wLine + minArc) + 0.5));
            const L_stem = R_mid + uPre;
            if (T.sign * (T.coastEdge - cCross) + L_stem + 1 > T.inlandLimit) continue;
            const stemA0 = Math.min(a0, cCross - sign * (L_stem + 1));
            const stemA1 = Math.max(a1, cCross - sign * (L_stem + 1));
            if (!dryBox(stemA0, stemA1, road, road + MAIN_WIDTH)) continue;
            const endAcross = posCoord + wStep * (wFoot + MAIN_WIDTH);
            const c0 = Math.min(road, endAcross);
            const c1 = Math.max(road + MAIN_WIDTH, endAcross);
            if (!dryBox(cCross - HALF, cCross + HALF, c0, c1)) continue;
            const footGx = ns ? posCoord + wStep * wFoot : cCross;
            const footGy = ns ? cCross : posCoord + wStep * wFoot;
            const cornerGx = ns ? posCoord : cCross;
            const cornerGy = ns ? cCross : posCoord;
            if (nearStack(footGx, footGy, REACH + 10) || nearStack(cornerGx, cornerGy, REACH + 10)) continue;
            // the ramp runs over the cross-road, from the highway's own road to the one it comes down at
            const [near, far] = [Math.min(sIdx, pIdx), Math.max(sIdx, pIdx)];
            const between = Array.from({ length: far - near - 1 }, (_, n) => near + 1 + n);
            if (between.some((k) => isWindingOff(acrossEvery, k, idx))) continue; // over a winding road's junction
            const isRampOver = (c, m) => c === idx && m >= near && m < far;
            if (!leadsSomewhere(alongEvery, acrossEvery, pIdx, idx, () => false, isRampOver)) continue;
            const under = Array.from({ length: far - near }, (_, n) => stretchId(alongEvery, idx, near + n));
            const landing = landingAt(alongEvery, pIdx, idx, under);
            if (!landing) continue;
            const seaScore = seaScoreNear(cCross, posCoord + wStep * wFoot);
            validSides.push({ turnSign, wFoot, uPre, L_stem, seaScore, landing });
            break;
          }
        }
        if (validSides.length) {
          validSides.sort((a, b) => a.uPre - b.uPre || b.seaScore - a.seaScore || b.turnSign - a.turnSign);
          return {
            curved: true,
            foot: cCross,
            turnSign: validSides[0].turnSign,
            wFoot: validSides[0].wFoot,
            uPre: validSides[0].uPre,
            L_stem: validSides[0].L_stem,
            landing: validSides[0].landing,
          };
        }
      }
      return null;
    };

    const FAR = 40; // crossings looked at from the coast inland, as far as T has room
    // 1A. Try a level 90° elevated curve onto a coastal corridor followed by a 100% straight 4-lane 20° flyover
    // approach connecting to the empty 4th side of a T-intersection on the nearest 4-lane ground road.
    const flatCurved = tryCurvedTo4Lane(true);
    if (flatCurved) return flatCurved;

    // whether the road at cross-road `c` carries on, without the highway's own road back under the ramp
    const realAt = (c) => {
      const back = c - sign;
      const isRampOver = (r, m) => r === sIdx && (sign > 0 ? m <= back : m >= c);
      if (!leadsSomewhere(alongEvery, acrossEvery, sIdx, c, isRampOver, () => false)) return null;
      const under = [];
      const reach = rampLen + LEVEL_END;
      const middle = (m) => roadStart(m, alongEvery);
      for (
        let m = sign > 0 ? c - 1 : c;
        Math.abs(middle(sign > 0 ? m + 1 : m) - middle(c)) < reach;
        m -= sign
      ) {
        under.push(stretchId(acrossEvery, sIdx, m));
        // nor may the ramp take the junction a winding road comes to
        const next = sign > 0 ? m : m + 1;
        if (Math.abs(middle(next) - middle(c)) < reach + MAIN_WIDTH && isWindingOff(alongEvery, next, sIdx))
          return null;
      }
      return landingAt(alongEvery, sIdx, c, under);
    };

    // half a tile into the crossing road, on the side the ramp comes from (city roads are wider, world.js)
    const footAt = (road) => {
      // that road may be wider on one side of the ramp, or not be there: its lanes come down where it is road on both
      const sides = [-1, 1].map((side) => Math.floor(posCoord + side));
      const width = Math.min(...sides.map((u) => roadWidthAt(road, alongEvery, u, base)).filter(Boolean), MAX_WIDTH); // prettier-ignore
      const middle = roadStart(road, alongEvery) + roadWidth(road) / 2;
      return middle - sign * (width / 2 - 0.5);
    };

    // 2A. Try a straight 4-lane 20° flyover approach connecting directly to the nearest 4-lane cross-road
    let idx = roadIndexOf(coastEdge, alongEvery) + sign;
    for (let n = 0; n < FAR; n++, idx -= sign) {
      if (roadWidth(idx) !== MAIN_WIDTH) continue;
      const a0 = roadStart(idx, alongEvery),
        a1 = a0 + roadWidth(idx);
      if (sign > 0 ? a1 > coastEdge : a0 < coastEdge) continue;
      if (!dryBox(a0, a1, road, road + MAIN_WIDTH)) continue;
      const prevEnd = roadStart(sIdx - 1, acrossEvery) + roadWidth(sIdx - 1);
      const nextStart = roadStart(sIdx + 1, acrossEvery);
      if (!dryBox(a0, a1, prevEnd, road) && !dryBox(a0, a1, road + MAIN_WIDTH, nextStart)) continue;
      const landing = realAt(idx);
      if (!landing) continue;
      const foot = footAt(idx);
      const footGx = ns ? posCoord : foot;
      const footGy = ns ? foot : posCoord;
      if (nearStack(footGx, footGy, REACH + 10)) continue;
      if (T.sign * (T.coastEdge - foot) + rampLen + 1 <= T.inlandLimit) {
        return { curved: false, foot, turnSign: 1, wFoot: 0, uPre: 0, L_stem: rampLen, landing };
      }
    }

    // 1B. Try a 90° curve connecting to a closer 4-lane ground road (2 blocks away) with pre-curve 20° ramp run
    const slopedCurved = tryCurvedTo4Lane(false);
    if (slopedCurved) return slopedCurved;

    // 2B. Fallback: straight 4-lane 20° flyover approach to the nearest dry cross-road (widened to 4 lanes)
    idx = roadIndexOf(coastEdge, alongEvery) + sign;
    for (let n = 0; n < FAR; n++, idx -= sign) {
      const a0 = roadStart(idx, alongEvery),
        a1 = a0 + roadWidth(idx);
      if (sign > 0 ? a1 > coastEdge : a0 < coastEdge) continue;
      if (!dryBox(a0, a1, road, road + MAIN_WIDTH)) continue;
      const prevEnd = roadStart(sIdx - 1, acrossEvery) + roadWidth(sIdx - 1);
      const nextStart = roadStart(sIdx + 1, acrossEvery);
      if (!dryBox(a0, a1, prevEnd, road) && !dryBox(a0, a1, road + MAIN_WIDTH, nextStart)) continue;
      const landing = realAt(idx);
      if (!landing) continue;
      const foot = footAt(idx);
      if (T.sign * (T.coastEdge - foot) + rampLen + 1 <= T.inlandLimit) {
        return { curved: false, foot, turnSign: 1, wFoot: 0, uPre: 0, L_stem: rampLen, landing };
      }
    }

    return null; // nowhere real to come down
  };

  // How far T's end ramp runs level before its foot; the ramp is that much longer.
  const setLevelEnd = (T, tiles) => {
    T.rampLen += tiles - (T.levelEnd ?? 0);
    T.L_stem = T.rampLen;
    T.levelEnd = tiles;
    T.stemCut = T.coastGlobal - T.sign * T.L_stem;
  };

  // Brings a highway's end down to the road below: where, and how (boulevardPlan).
  const planEnd = (T) => {
    T.mode = 'boulevard';
    T.levelEnd = 0;
    T.rampLen = rampRun(LEVEL[T.ns ? 'ns' : 'ew']);
    const plan = boulevardPlan(T);
    T.noRoom = !plan;
    T.coastGlobal = plan?.foot ?? T.coastGlobal;
    T.curvedBoulevard = plan?.curved ?? false;
    T.turnSign = plan?.turnSign ?? 1;
    T.wFoot = plan?.wFoot ?? 0;
    T.uPre = plan?.uPre ?? 0;
    T.L_stem = plan?.L_stem ?? T.rampLen;
    if (plan) {
      const room = T.inlandLimit - T.sign * (T.coastEdge - plan.foot) - T.L_stem - 1;
      T.noRoom = room < 0;
      if (!plan.curved && room >= LEVEL_END) setLevelEnd(T, LEVEL_END);
      if (!T.noRoom) landings.push(plan.landing);
    }
    placeEnd(T);
  };
  const placeEnd = (T) => {
    T.Ox = T.ns ? T.posCoord : T.coastGlobal;
    T.Oy = T.ns ? T.coastGlobal : T.posCoord;
    T.stemCut = T.coastGlobal - T.sign * T.L_stem;
  };

  // 5. Assign exact intersection mode ('T', 'compactT', 'corner', or 'boulevard') to every termination
  for (const T of terms) {
    if (T.mode === 'detour') continue;
    const hasPos = links.some((l) => l.A === T);
    const hasNeg = links.some((l) => l.B === T);
    const rSign = T.r[0] + T.r[1];
    const connRight = rSign > 0 ? hasPos : hasNeg;
    const connLeft = rSign > 0 ? hasNeg : hasPos;
    const inset = T.sign * (T.coastEdge - T.coastGlobal);
    const availInland = T.inlandLimit - inset;

    if (connRight && connLeft) {
      if (availInland >= T_STEM + 1) {
        T.mode = 'T';
        T.R_R = Math.min(8, Math.max(RAMP_CURVE, availInland - 4.5));
        T.L_stem = T_STEM; // room for the left turns' flyover ramps at 20°
      } else {
        T.mode = 'compactT';
        T.R = Math.min(8, Math.max(RAMP_CURVE, availInland - 2));
        T.L_stem = T.R + 1.5;
      }
    } else if (connRight || connLeft) {
      T.mode = 'corner';
      T.turnSign = connRight ? 1 : -1;
      T.R_mid = Math.min(BEND_R, Math.max(ELBOW_R, availInland - 1.5));
      T.L_stem = T.R_mid;
    } else {
      // Either curves 90° at elevated height onto the coastal cross-road and descends at 20° as a straight 4-lane
      // flyover approach, or descends straight along the 4-lane boulevard into the coastal ground road intersection.
      planEnd(T);
      continue;
    }
    placeEnd(T);
  }

  // An end that finds no real road in its half of the highway looks along the rest of it, and failing that the highway ends one
  // stretch sooner, before the bend or the way round a mountain that led there.
  const otherEnd = (T) => (T.isEnd ? T.stem.startTerm : T.stem.endTerm);
  const stacksOn = (stem) =>
    stackList.filter((c) =>
      stem.axis === 'ns'
        ? c.nsRoad === stem.roadGlobal && c.cy > stem.gStart && c.cy < stem.gEnd
        : c.ewRoad === stem.roadGlobal && mod(c.cx - stem.gStart, wrap) < stem.gEnd - stem.gStart,
    );
  const hasStack = (stem) => stacksOn(stem).length > 0;
  const lookOn = (T) => {
    const other = otherEnd(T);
    if (!other || hasStack(T.stem)) return;
    const all = T.sign * (T.coastEdge - (other.noRoom ? other.coastEdge : other.stemCut)) - 6;
    if (all <= T.inlandLimit) return;
    T.inlandLimit = all;
    planEnd(T);
  };
  const lost = terms.filter((T) => T.mode === 'boulevard' && T.noRoom);
  while (lost.length) {
    const T = lost.pop();
    if (T.stem.grounded) continue;
    lookOn(T);
    if (!T.noRoom) continue;
    const { stem } = T;
    const other = otherEnd(T);
    if (hasStack(stem) || !other) continue;
    if (other.mode === 'boulevard') {
      stem.grounded = true;
      continue;
    }
    if (other.mode !== 'detour') continue;
    const joint = [detours, bends].find((list) => list.some((b) => (T.isEnd ? b.to : b.from) === stem));
    const at = joint?.findIndex((b) => (T.isEnd ? b.to : b.from) === stem) ?? -1;
    const before = joint?.[at][T.isEnd ? 'from' : 'to'];
    if (!before || before === stem) continue;
    joint.splice(at, 1);
    stem.grounded = true;
    // what is left ends where it left its line: on dry land, some way short of what it went round
    const cut = (T.isEnd ? before.endTerm : before.startTerm).stemCut;
    Object.assign(before, T.isEnd ? { gEnd: cut } : { gStart: cut });
    const end = makeTerm(before, T.isEnd);
    if (T.isEnd) before.endTerm = end;
    else before.startTerm = end;
    planEnd(end);
    if (end.noRoom) lost.push(end);
  }

  // A short coastal stem that has no room on either end to come down at 20° is left as a plain ground road.
  for (const stem of stems) {
    const ends = [stem.startTerm, stem.endTerm].filter(Boolean);
    stem.grounded ||=
      ends.length > 0 && ends.every((t) => t.mode === 'boulevard' && t.noRoom) && !hasStack(stem);
  }

  // An interchange between such an end and the rest of its highway goes, and all is planned again without it: the city has other ways
  // on and off its highways (highwayAccess.js).
  const inTheWay = stackList.filter((c) =>
    terms.some(
      (T) =>
        isWindow(base) &&
        T.mode === 'boulevard' &&
        T.noRoom &&
        !T.stem.grounded &&
        stacksOn(T.stem).includes(c),
    ),
  );
  if (inTheWay.length) {
    interchangeCache.set(
      `${base}:${civ}`,
      stackList.filter((c) => !inTheWay.includes(c)),
    );
    return planetCoastalNetwork(base, civ, isOcean);
  }

  for (const stem of stems) {
    // a highway too short for level ends at its ramps does without them
    const ramps = [stem.startTerm, stem.endTerm].filter((t) => t?.levelEnd);
    const [from, to] = [stem.startTerm?.stemCut ?? stem.gStart, stem.endTerm?.stemCut ?? stem.gEnd];
    if (to < from + 1) for (const t of ramps) setLevelEnd(t, 0);
    stem.stemStart = stem.startTerm ? stem.startTerm.stemCut : stem.gStart;
    stem.stemEnd = stem.endTerm ? stem.endTerm.stemCut : stem.gEnd;
    if (stem.stemEnd < stem.stemStart + 1) {
      const mid = (stem.stemStart + stem.stemEnd) / 2;
      stem.stemStart = mid - 0.5;
      stem.stemEnd = mid + 0.5;
    }
  }

  // Ways on and off along the highways, between interchanges (highwayAccess.js)
  const accesses = [];
  for (const stem of isWindow(base) ? stems : []) {
    if (stem.grounded) continue;
    stem.deck = deckLanes({
      axis: stem.axis,
      line: stem.centreGlobal,
      base,
      isPlain: (from, to) => isPlainDeck(stem, base, civ, from, to),
    });
    const { axis } = stem;
    const ns = axis === 'ns';
    const isClear = clearFor([stem], LEVEL[axis]);
    const onStem = stackList.filter((c) => (ns ? c.nsRoad : c.ewRoad) === stem.roadGlobal);
    const nearStack = (along) =>
      onStem.some((c) => {
        const far = Math.abs(along - (ns ? c.cy : c.cx));
        return (ns ? far : Math.min(mod(far, wrap), wrap - mod(far, wrap))) < CITY_CLEAR;
      });
    const found = accessesOn({
      axis,
      line: stem.centreGlobal,
      from: stem.stemStart,
      to: stem.stemEnd,
      level: LEVEL[axis],
      base,
      deck: stem.deck,
      nameOf: (i) =>
        ns
          ? `${plainBase(base)}:${colOf(stem.roadGlobal)}:${i}`
          : `${plainBase(base)}:${colOf(roadStart(i, ROAD_EVERY_X))}:${stem.roadGlobal}`,
      isGround: (p) => {
        const [x, y] = [Math.floor(p.gx), Math.floor(p.gy)];
        return (
          !isSeaAt(x, y) &&
          !isSeaAt(x + 1, y) &&
          !isSeaAt(x - 1, y) &&
          !isSeaAt(x, y + 1) &&
          !isSeaAt(x, y - 1)
        );
      },
      isFree: (p) =>
        isClear(p, true) && !inPort(Math.floor(p.gx), Math.floor(p.gy)) && !nearStack(ns ? p.gy : p.gx),
    });
    for (const access of found) accesses.push({ ...access, stem });
  }

  // 6. Emit straight Coastal Parkway segments (merging co-linear runs across T-interchanges) & 4-lane S-curves
  const rawParkways = [];
  const sCurves = [];
  for (const l of links) {
    const cAxis = l.ns ? 'ew' : 'ns';
    const level = LEVEL[l.ns ? 'ns' : 'ew'];
    const pStart = l.A.mode === 'corner' ? l.posA + l.A.R_mid : l.posA;
    const pEnd = l.B.mode === 'corner' ? l.posB - l.B.R_mid : l.posB;
    if (l.kind === 'straight') {
      rawParkways.push({ cAxis, level, centreGlobal: l.cA, gMin: pStart, gMax: pEnd, terms: [l.A, l.B] });
    } else {
      const pwA = { cAxis, level, centreGlobal: l.cA, gMin: pStart, gMax: l.v0, terms: [l.A] };
      const pwB = { cAxis, level, centreGlobal: l.cB, gMin: l.v1, gMax: pEnd, terms: [l.B] };
      rawParkways.push(pwA, pwB);
      sCurves.push({
        id: `scurve:${cAxis}:${l.posA}:${l.cA}`,
        dirA: cAxis === 'ew' ? DIRS.E : DIRS.S,
        dirB: cAxis === 'ew' ? DIRS.E : DIRS.S,
        level,
        samples: l.samples,
        pwA,
        pwB,
        nodeGlobal: {
          gx: cAxis === 'ew' ? (l.v0 + l.v1) / 2 : (l.cA + l.cB) / 2,
          gy: cAxis === 'ew' ? (l.cA + l.cB) / 2 : (l.v0 + l.v1) / 2,
        },
      });
    }
  }

  // A detour's straight pieces are parkways and its curves bend from one onto the next, or onto the highway's own line
  for (const { from, to, pieces } of [...detours, ...bends]) {
    const parts = pieces.map(({ kind, u, samples }) => {
      if (kind === 'curve') return null;
      const cAxis = axisOf(u);
      const [a, b] = [samples[0], samples.at(-1)].map((p) => (cAxis === 'ns' ? p.gy : p.gx));
      const pw = {
        cAxis,
        level: LEVEL[from.axis],
        centreGlobal: cAxis === 'ns' ? samples[0].gx : samples[0].gy,
        gMin: Math.min(a, b),
        gMax: Math.max(a, b),
        terms: [],
      };
      rawParkways.push(pw);
      return pw;
    });
    pieces.forEach(({ kind, u, v, samples }, i) => {
      if (kind !== 'curve') return;
      sCurves.push({
        id: `detour:${from.id}:${Math.round(pieces[0].samples[0].gx)}:${i}`,
        dirA: u,
        dirB: v,
        level: LEVEL[from.axis],
        samples,
        pwA: parts[i - 1] ?? null,
        pwB: parts[i + 1] ?? null,
        stemA: i === 0 ? from : null,
        stemB: i === pieces.length - 1 ? to : null,
        nodeGlobal: samples[Math.floor(samples.length / 2)],
      });
    });
  }

  // Merge adjacent co-linear straight Coastal Parkway pieces so through-lanes run unbroken across T-interchanges
  rawParkways.sort(
    (a, b) => a.cAxis.localeCompare(b.cAxis) || a.centreGlobal - b.centreGlobal || a.gMin - b.gMin,
  );
  const parkways = [];
  for (const seg of rawParkways) {
    if (seg.gMax - seg.gMin < 0.05) continue;
    const prev = parkways.at(-1);
    if (
      prev &&
      prev.cAxis === seg.cAxis &&
      Math.abs(prev.centreGlobal - seg.centreGlobal) < 1e-4 &&
      Math.abs(prev.gMax - seg.gMin) < 1e-3 &&
      seg.gMax - prev.gMin < wrap - 4
    ) {
      prev.gMax = seg.gMax;
      prev.terms.push(...seg.terms);
      seg.mergedInto = prev;
    } else {
      parkways.push(seg);
    }
  }

  parkways.forEach((pw, idx) => {
    pw.roadId = -100 - idx;
    for (const t of pw.terms) t.parkwayRoadId = pw.roadId;
  });
  for (const sc of sCurves) {
    sc.roadIdA = (sc.pwA?.mergedInto ?? sc.pwA)?.roadId;
    sc.roadIdB = (sc.pwB?.mergedInto ?? sc.pwB)?.roadId;
  }

  const hasSeaInBox = (gx0, gy0, rows) => {
    for (let y = 0; y < rows; y += 2) {
      for (let x = 0; x < W; x += 2) {
        // real sea only (not mountains): this tells a raw test map from a dressed street (getCoastalNetForGrid)
        if (isSeaAt(gx0 + x, gy0 + y) && !isMountainAt(gx0 + x, gy0 + y)) return true;
      }
    }
    return false;
  };

  const net = { stems, terms, parkways, sCurves, detours, bends, accesses, isSeaAt, hasSeaInBox };
  coastalNetworkCache.set(cacheKey, net);
  return net;
}

// A planned curve's points in a street's tiles, whichever copy round the globe is nearest.
function curveInStreet(sc, frame) {
  const shift = wrapShiftX(sc.nodeGlobal.gx, frame);
  return sc.samples.map((p) => ({ ...p, x: p.gx + shift - frame.gx0, y: p.gy - frame.gy0 }));
}

function getCoastalNetForGrid(g, frame, rows, civ, look = null) {
  if (!frame.base || !frame.wrap || civ === null || civ === undefined || civ < HIGHWAY_FROM) return null;
  const realmBase = frame.base.replace(/@[^/:]+/g, '');
  let pType = look?.typeName || planetType(realmBase);
  if (pType === 'ocean' && !look?.typeName && g.some((c) => c.label === 'open sea')) {
    pType = 'earthlike';
  }
  const net = planetCoastalNetwork(frame.base, civ, pType === 'ocean');
  // Detect raw undressed gen(0) test grids where sea water was never applied by dressStreet
  if (!g.some((c) => isSeaWaterCell(c) || c.label === 'beach') && net.hasSeaInBox(frame.gx0, frame.gy0, rows))
    return null;
  return net;
}

// The access ramps (highwayAccess.js) that reach a street, in its tiles: [{ id, stem, kind, dir, node, pts }], `node` the ramp's foot.
const BY_DECK = 2 * deckHalf(LANES.length); // tiles: the widest deck's whole width
function accessRampsIn(net, frame, rows) {
  const out = [];
  for (const { stem, at, ramps } of net.accesses) {
    const ns = stem.axis === 'ns';
    for (const { way, kind, foot, pts } of ramps) {
      const dir = ns ? [0, way] : [way, 0];
      const r = right(dir);
      const [gx, gy] = ns ? [stem.centreGlobal, foot] : [foot, stem.centreGlobal];
      const node = { x: localXOf(gx, frame), y: gy - frame.gy0 };
      if (
        node.x < -NODE_REACH ||
        node.x > W + NODE_REACH ||
        node.y < -NODE_REACH ||
        node.y > rows + NODE_REACH
      )
        continue;
      const local = pts.map((p) => ({
        x: node.x + p.u * dir[0] + p.w * r[0],
        y: node.y + p.u * dir[1] + p.w * r[1],
        h: p.h,
      }));
      // also just past the edge: the street may draw the deck they leave, and must open its wall for them
      const isNear = (p) => p.x >= -BY_DECK && p.x <= W + BY_DECK && p.y >= -BY_DECK && p.y <= rows + BY_DECK;
      if (!local.some(isNear)) continue;
      out.push({
        id: `${stem.id}:access:${at}:${way}:${kind}`,
        stem,
        kind,
        dir,
        node: kind === 'up' ? local[0] : local.at(-1),
        pts: local,
      });
    }
  }
  return out;
}

// The access ramps that reach a street, for those who walk there (crowd.js): as accessRampsIn, none off real land.
export function rampsBeside(seed, rows, civ) {
  const frame = streetFrame(seed);
  if (!(civ >= HIGHWAY_FROM) || !isWindow(frame.base)) return [];
  return accessRampsIn(planetCoastalNetwork(frame.base, civ, isOceanWorld(frame.base)), frame, rows);
}

// Localize all ramp polylines { pts, lowOnly } of a coastal node T for both interchangeLand and streetHighways
function coastalNodeGeometries(T, Ox, Oy) {
  const { d, r } = T;
  const baseH = LEVEL[T.ns ? 'ns' : 'ew'];
  const toMap = (pts) =>
    pts.map((p) => ({
      x: Ox + p.u * d[0] + p.w * r[0],
      y: Oy + p.u * d[1] + p.w * r[1],
      h: p.h,
    }));

  if (T.mode === 'boulevard') {
    const L = T.rampLen;
    const level = T.levelEnd ?? 0;
    const cityDir = [-d[0], -d[1]];
    if (T.curvedBoulevard) {
      const turnSign = T.turnSign ?? 1;
      const R = ELBOW_R;
      const uPre = T.uPre ?? 0;
      const wFoot = T.wFoot ?? R + L;
      const wLine = Math.max(2.0, wFoot - R);
      const rDir = turnSign > 0 ? r : [-r[0], -r[1]];
      const oppRDir = turnSign > 0 ? [-r[0], -r[1]] : r;
      const rOut = turnSign > 0 ? R - LANE.outer : R + LANE.outer;
      const rIn = turnSign > 0 ? R - LANE.inner : R + LANE.inner;
      const rOnIn = turnSign > 0 ? R + LANE.inner : R - LANE.inner;
      const rOnOut = turnSign > 0 ? R + LANE.outer : R - LANE.outer;
      const lenOf = (pts) =>
        pts.reduce((s, p, i) => (i ? s + Math.hypot(p.u - pts[i - 1].u, p.w - pts[i - 1].w) : 0), 0);

      const outRaw = pen(-(R + uPre), LANE.outer, 0)
        .line(uPre)
        .arc(rOut, turnSign * (Math.PI / 2))
        .line(wLine).pts;
      const inRaw = pen(-(R + uPre), LANE.inner, 0)
        .line(uPre)
        .arc(rIn, turnSign * (Math.PI / 2))
        .line(wLine).pts;
      const onInRaw = pen(turnSign * LANE.inner, turnSign * wFoot, -turnSign * (Math.PI / 2))
        .line(wLine)
        .arc(rOnIn, -turnSign * (Math.PI / 2))
        .line(uPre).pts;
      const onOutRaw = pen(turnSign * LANE.outer, turnSign * wFoot, -turnSign * (Math.PI / 2))
        .line(wLine)
        .arc(rOnOut, -turnSign * (Math.PI / 2))
        .line(uPre).pts;

      const totOut = lenOf(outRaw);
      const totIn = lenOf(inRaw);
      const totOnIn = lenOf(onInRaw);
      const totOnOut = lenOf(onOutRaw);

      return [
        {
          suffix: 'offOuter',
          dir: rDir,
          part: 'down',
          isDownGround: true,
          fromStem: 'oceanOuter',
          pts: toMap(
            withHeights(outRaw, [
              [0, baseH],
              [Math.max(0, totOut - L), baseH],
              [totOut, 0],
            ]),
          ),
        },
        {
          suffix: 'offInner',
          dir: rDir,
          part: 'down',
          isDownGround: true,
          fromStem: 'oceanInner',
          pts: toMap(
            withHeights(inRaw, [
              [0, baseH],
              [Math.max(0, totIn - L), baseH],
              [totIn, 0],
            ]),
          ),
        },
        {
          suffix: 'onInner',
          dir: cityDir,
          startDir: oppRDir,
          part: 'right',
          isUpGround: true,
          toStem: 'cityInner',
          pts: toMap(
            withHeights(onInRaw, [
              [0, 0],
              [L, baseH],
              [totOnIn, baseH],
            ]),
          ),
        },
        {
          suffix: 'onOuter',
          dir: cityDir,
          startDir: oppRDir,
          part: 'right',
          isUpGround: true,
          toStem: 'cityOuter',
          pts: toMap(
            withHeights(onOutRaw, [
              [0, 0],
              [L, baseH],
              [totOnOut, baseH],
            ]),
          ),
        },
      ];
    }

    return [
      {
        suffix: 'offOuter',
        dir: d,
        part: 'down',
        isDownGround: true,
        fromStem: 'oceanOuter',
        pts: toMap(
          withHeights(pen(-L, LANE.outer, 0).line(L).pts, [
            [0, baseH],
            [L - level, 0],
          ]),
        ),
      },
      {
        suffix: 'offInner',
        dir: d,
        part: 'down',
        isDownGround: true,
        fromStem: 'oceanInner',
        pts: toMap(
          withHeights(pen(-L, LANE.inner, 0).line(L).pts, [
            [0, baseH],
            [L - level, 0],
          ]),
        ),
      },
      {
        suffix: 'onInner',
        dir: cityDir,
        startDir: cityDir,
        part: 'right',
        isUpGround: true,
        toStem: 'cityInner',
        pts: toMap(
          withHeights(pen(0, -LANE.inner, Math.PI).line(L).pts, [
            [level, 0],
            [L, baseH],
          ]),
        ),
      },
      {
        suffix: 'onOuter',
        dir: cityDir,
        startDir: cityDir,
        part: 'right',
        isUpGround: true,
        toStem: 'cityOuter',
        pts: toMap(
          withHeights(pen(0, -LANE.outer, Math.PI).line(L).pts, [
            [level, 0],
            [L, baseH],
          ]),
        ),
      },
    ];
  }

  if (T.mode === 'corner') {
    const R = T.R_mid;
    const rMinus = [-r[0], -r[1]];
    if (T.turnSign > 0) {
      return [
        {
          suffix: 'arcOut',
          dir: d,
          part: 'right',
          fromStem: 'oceanOuter',
          toParkway: 'cPlusOuter',
          pts: toMap(withHeights(pen(-R, LANE.outer, 0).arc(R - LANE.outer, Math.PI / 2).pts, [[0, baseH]])),
        },
        {
          suffix: 'arcIn',
          dir: d,
          part: 'right',
          fromStem: 'oceanInner',
          toParkway: 'cPlusInner',
          pts: toMap(withHeights(pen(-R, LANE.inner, 0).arc(R - LANE.inner, Math.PI / 2).pts, [[0, baseH]])),
        },
        {
          suffix: 'retIn',
          dir: rMinus,
          part: 'right',
          fromParkway: 'cMinusInner',
          toStem: 'cityInner',
          pts: toMap(
            withHeights(pen(LANE.inner, R, -Math.PI / 2).arc(R + LANE.inner, -Math.PI / 2).pts, [[0, baseH]]),
          ),
        },
        {
          suffix: 'retOut',
          dir: rMinus,
          part: 'right',
          fromParkway: 'cMinusOuter',
          toStem: 'cityOuter',
          pts: toMap(
            withHeights(pen(LANE.outer, R, -Math.PI / 2).arc(R + LANE.outer, -Math.PI / 2).pts, [[0, baseH]]),
          ),
        },
      ];
    }
    return [
      {
        suffix: 'arcIn',
        dir: d,
        part: 'left',
        fromStem: 'oceanInner',
        toParkway: 'cMinusInner',
        pts: toMap(withHeights(pen(-R, LANE.inner, 0).arc(R + LANE.inner, -Math.PI / 2).pts, [[0, baseH]])),
      },
      {
        suffix: 'arcOut',
        dir: d,
        part: 'left',
        fromStem: 'oceanOuter',
        toParkway: 'cMinusOuter',
        pts: toMap(withHeights(pen(-R, LANE.outer, 0).arc(R + LANE.outer, -Math.PI / 2).pts, [[0, baseH]])),
      },
      {
        suffix: 'retIn',
        dir: r,
        part: 'left',
        fromParkway: 'cPlusInner',
        toStem: 'cityInner',
        pts: toMap(
          withHeights(pen(-LANE.inner, -R, Math.PI / 2).arc(R - LANE.inner, Math.PI / 2).pts, [[0, baseH]]),
        ),
      },
      {
        suffix: 'retOut',
        dir: r,
        part: 'left',
        fromParkway: 'cPlusOuter',
        toStem: 'cityOuter',
        pts: toMap(
          withHeights(pen(-LANE.outer, -R, Math.PI / 2).arc(R - LANE.outer, Math.PI / 2).pts, [[0, baseH]]),
        ),
      },
    ];
  }

  if (T.mode === 'compactT') {
    const { R, L_stem } = T;
    return [
      {
        suffix: 'stemRight',
        dir: d,
        part: 'right',
        fromStem: 'oceanOuter',
        mergeParkway: 'cPlusOuter',
        pts: toMap(withHeights(pen(-L_stem, LANE.outer, 0).arc(R, Math.PI / 2).pts, [[0, baseH]])),
      },
      {
        suffix: 'stemInner',
        dir: d,
        part: 'right',
        fromStem: 'oceanInner',
        mergeParkway: 'cPlusInner',
        pts: toMap(withHeights(pen(-L_stem, LANE.inner, 0).arc(R + 1, Math.PI / 2).pts, [[0, baseH]])),
      },
      {
        suffix: 'coastRight',
        dir: r,
        part: 'right',
        divergeParkway: 'cPlusOuter',
        toStem: 'cityOuter',
        pts: toMap(withHeights(pen(-LANE.outer, -L_stem, Math.PI / 2).arc(R, Math.PI / 2).pts, [[0, baseH]])),
      },
    ];
  }

  // Mode 'T': Full 3-Way Directional Coastal T-Interchange
  const { R_R, L_stem } = T;
  const rMinus = [-r[0], -r[1]];
  const R_L = T_TURN;
  const flyLow = baseH + T_FLY;
  const flyHigh = flyLow + T_FLY;
  const lowRun = rampRun(T_FLY); // 20° up to the lower flyover and down from it
  const highRun = rampRun(2 * T_FLY); // the same for the higher one
  const straightR = Math.max(0, L_stem - (R_R + 1.5) - JOIN.stem);
  const climbLineLen = L_stem - JOIN.stem - 0.6;
  const lenOf = (pts) =>
    pts.reduce((s, p, i) => (i ? s + Math.hypot(p.u - pts[i - 1].u, p.w - pts[i - 1].w) : 0), 0);

  // left off the stem: up to the lower flyover on the stem's own line, round over the parkway, down beside it
  const stemLeftPen = pen(-L_stem, LANE.inner, 0).shift(JOIN.stem, 0.25);
  const sClimb = lenOf(stemLeftPen.pts);
  stemLeftPen.line(climbLineLen).arc(R_L, -Math.PI / 2);
  const sArcEnd = lenOf(stemLeftPen.pts);
  // after the turn it is this far out beside the parkway's outer lane, and moves across into it
  const aside = R_L - 0.6 - LANE.outer;
  const stemLeftRaw = stemLeftPen.line(lowRun).shift(JOIN.parkway, -aside).pts;
  const sUp = sClimb + lowRun;

  // left off the parkway: out beside it and up to the higher flyover, round over everything, down onto the stem
  const coastLeftPen = pen(LANE.outer, R_L - 0.75 + highRun + JOIN.parkway, -Math.PI / 2).shift(
    JOIN.parkway,
    aside,
  );
  const cClimb = lenOf(coastLeftPen.pts);
  coastLeftPen.line(highRun).arc(R_L, -Math.PI / 2);
  const cOverEnd = lenOf(coastLeftPen.pts) + 2.3; // clear of the parkway's far side
  const coastLeftRaw = coastLeftPen.line(climbLineLen).shift(JOIN.stem, -0.25).pts;
  const cDownEnd = cOverEnd + highRun;

  return [
    {
      suffix: 'stemRight',
      dir: d,
      part: 'right',
      fromStem: 'oceanOuter',
      mergeParkway: 'cPlusOuter',
      pts: toMap(
        withHeights(
          pen(-L_stem, LANE.outer, 0)
            .shift(JOIN.stem, 0.55)
            .line(straightR)
            .arc(R_R, Math.PI / 2).pts,
          [[0, baseH]],
        ),
      ),
    },
    {
      suffix: 'coastRight',
      dir: r,
      part: 'right',
      divergeParkway: 'cPlusOuter',
      toStem: 'cityOuter',
      pts: toMap(
        withHeights(
          pen(-LANE.outer, -(2.05 + R_R), Math.PI / 2)
            .arc(R_R, Math.PI / 2)
            .line(straightR)
            .shift(JOIN.stem, -0.55).pts,
          [[0, baseH]],
        ),
      ),
    },
    {
      suffix: 'stemLeft',
      dir: d,
      part: 'left',
      fromStem: 'oceanInner',
      mergeParkway: 'cMinusOuter',
      pts: toMap(
        withHeights(stemLeftRaw, [
          [0, baseH],
          [sClimb, baseH],
          [sUp, flyLow],
          [sArcEnd, flyLow],
          [sArcEnd + lowRun, baseH],
        ]),
      ),
    },
    {
      suffix: 'coastLeft',
      dir: rMinus,
      part: 'left',
      divergeParkway: 'cMinusOuter',
      toStem: 'cityInner',
      pts: toMap(
        withHeights(coastLeftRaw, [
          [0, baseH],
          [cClimb, baseH],
          [cClimb + highRun, flyHigh],
          [cOverEnd, flyHigh],
          [cDownEnd, baseH],
        ]),
      ),
    },
  ];
}

// A street map with the land round an interchange cleared: building lots become park, and so does every road but
// the two main roads under the highways, close to the crossing (so the helix ramps come down onto open ground).
// Also grades small non-sea park ponds under spiral touchdowns and clears buildings under elevated Coastal Parkways.
export function interchangeLand(g, seed, look, civ = 1) {
  if (civ === null || civ === undefined || civ < HIGHWAY_FROM || isWaterStreet(g)) return g;
  const frame = streetFrame(seed);
  const rows = g.length / W;
  const centres = interchangeCentres(frame, rows, civ);
  const net = getCoastalNetForGrid(g, frame, rows, civ, look);

  // Gather Coastal Parkway footprints and coastal ramp points reaching this street so buildings never clip through decks
  const city = cityBase(frame);
  const kindOn = (x, y) => roadKind(frame.gx0 + x, frame.gy0 + y, city);
  const coastalDeckSegs = [];
  const coastalRampPts = [];
  const boulevardCorridors = [];
  const rampUnderClear = [];
  if (net) {
    for (const pw of net.parkways) {
      if (pw.cAxis === 'ew') {
        const cy = pw.centreGlobal - frame.gy0;
        if (cy < -5 || cy > rows + 5) continue;
        const shift = wrapShiftX((pw.gMin + pw.gMax) / 2, frame);
        const x0 = pw.gMin + shift - frame.gx0;
        const x1 = pw.gMax + shift - frame.gx0;
        if (x1 < -4 || x0 > W + 4) continue;
        coastalDeckSegs.push({ ax: x0, ay: cy, bx: x1, by: cy, rad: MAIN_HALF.plain + 1.35 });
      } else {
        const cx = localXOf(pw.centreGlobal, frame);
        if (cx < -5 || cx > W + 5) continue;
        const y0 = pw.gMin - frame.gy0;
        const y1 = pw.gMax - frame.gy0;
        if (y1 < -4 || y0 > rows + 4) continue;
        coastalDeckSegs.push({ ax: cx, ay: y0, bx: cx, by: y1, rad: MAIN_HALF.plain + 1.35 });
      }
    }
    for (const sc of net.sCurves) {
      const pts = curveInStreet(sc, frame);
      const overlaps = pts.some((p) => p.x >= -5 && p.x <= W + 5 && p.y >= -5 && p.y <= rows + 5);
      if (!overlaps) continue;
      for (let i = 1; i < pts.length; i++) {
        coastalDeckSegs.push({
          ax: pts[i - 1].x,
          ay: pts[i - 1].y,
          bx: pts[i].x,
          by: pts[i].y,
          rad: MAIN_HALF.plain + 1.35,
        });
      }
    }
    for (const T of net.terms) {
      if (T.stem.grounded || T.noRoom || T.mode === 'detour') continue;
      const Ox = localXOf(T.Ox, frame);
      const Oy = T.Oy - frame.gy0;
      if (Ox < -NODE_REACH || Ox > W + NODE_REACH || Oy < -NODE_REACH || Oy > rows + NODE_REACH) continue;
      if (T.mode === 'boulevard') {
        const alongFoot = T.ns ? Oy : Ox;
        const alongCut = alongFoot - T.sign * (T.L_stem ?? T.rampLen);
        if (T.curvedBoulevard) {
          const turnSign = T.turnSign ?? 1;
          const rSign = T.r[0] + T.r[1];
          const wStep = turnSign * rSign;
          const crossCentre = T.ns ? Ox : Oy;
          const wFoot = T.wFoot ?? ELBOW_R + T.rampLen;
          // Clear any existing ground road underneath the sloping ramp (so the ramp is not on top of an existing road
          // and connects into the empty 4th arm of the T-intersection to form a 4-way cross intersection).
          const clearStart = crossCentre + wStep * HALF;
          const clearEnd = crossCentre + wStep * (wFoot - 0.8);
          rampUnderClear.push({
            ns: !T.ns,
            centre: T.ns ? Oy : Ox,
            from: Math.min(clearStart, clearEnd),
            to: Math.max(clearStart, clearEnd),
          });
          // Pave the 4-lane ground road intersection at the ramp touchdown (the 3 ground arms of the cross intersection)
          const juncCentre = crossCentre + wStep * (wFoot + 1.5);
          boulevardCorridors.push({
            ns: !T.ns,
            centre: T.ns ? Oy : Ox,
            from: Math.min(crossCentre + wStep * (wFoot - 0.8), juncCentre + wStep * (HALF + 2)),
            to: Math.max(crossCentre + wStep * (wFoot - 0.8), juncCentre + wStep * (HALF + 2)),
          });
          boulevardCorridors.push({
            ns: T.ns,
            centre: juncCentre,
            from: (T.ns ? Oy : Ox) - 8,
            to: (T.ns ? Oy : Ox) + 8,
          });
        } else {
          // Straight flyover approach: clear ground road underneath the sloping ramp and pave the 4-lane cross-road at touchdown
          const clearFrom = alongFoot - T.sign * 0.8;
          const clearTo = alongCut + T.sign * 0.5;
          const [footX, footY] = T.ns ? [Ox, alongFoot] : [alongFoot, Oy];
          const isLevel = T.levelEnd > 0;
          const atJunction = kindOn(Math.floor(footX), Math.floor(footY))?.dir === 'junction';
          rampUnderClear.push({
            foot: atJunction && isLevel ? alongFoot : null,
            ns: T.ns,
            centre: T.ns ? Ox : Oy,
            from: Math.min(clearFrom, clearTo),
            to: Math.max(clearFrom, clearTo),
          });
          boulevardCorridors.push({
            atJunction,
            ns: T.ns,
            centre: T.ns ? Ox : Oy,
            from: Math.min(alongFoot - T.sign * 0.8, alongFoot + T.sign * (MAIN_WIDTH + 1)),
            to: Math.max(alongFoot - T.sign * 0.8, alongFoot + T.sign * (MAIN_WIDTH + 1)),
          });
          boulevardCorridors.push({
            atJunction,
            ns: !T.ns,
            centre: alongFoot + T.sign * 1.5,
            from: (T.ns ? Ox : Oy) - 8,
            to: (T.ns ? Ox : Oy) + 8,
          });
        }
      }
      for (const spec of coastalNodeGeometries(T, Ox, Oy)) {
        for (let i = 1; i < spec.pts.length; i++) {
          coastalDeckSegs.push({
            ax: spec.pts[i - 1].x,
            ay: spec.pts[i - 1].y,
            bx: spec.pts[i].x,
            by: spec.pts[i].y,
            rad: RAMP_W / 2 + (T.mode === 'boulevard' ? 2.4 : 1.35),
          });
        }
        for (const p of spec.pts) coastalRampPts.push(p);
      }
    }
  }

  for (const { pts } of net ? accessRampsIn(net, frame, rows) : []) {
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      coastalDeckSegs.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, rad: RAMP_W / 2 + 1.35 });
    }
    coastalRampPts.push(...pts);
  }

  if (!centres.length && !coastalDeckSegs.length) return g;

  // Gather stack ramp points to prevent trees, park clutter, and ponds from clipping through road decks
  const spiralPoints = [];
  const lowRampPoints = [];
  for (const c of centres) {
    for (const d of Object.values(DIRS)) {
      const r = right(d);
      const l = [-r[0], -r[1]];
      const set = stackRamps({
        from: LEVEL[axisOf(d)],
        right: LEVEL[axisOf(r)],
        left: LEVEL[axisOf(l)],
        flyover: FLYOVER[axisOf(d)],
      });
      const toMap = (pts) =>
        pts.map((p) => ({ x: c.x + p.u * d[0] + p.w * r[0], y: c.y + p.u * d[1] + p.w * r[1], h: p.h }));
      for (const p of toMap(set.down)) spiralPoints.push(p);
      for (const ramp of [set.branch, set.right, set.left]) {
        for (const p of toMap(ramp)) {
          if (p.h < 6.5) lowRampPoints.push(p);
        }
      }
    }
  }
  const allRampPoints = [...spiralPoints, ...lowRampPoints];

  return g.map((cell, i) => {
    const x = i % W,
      y = (i - x) / W;
    const cellX = x + 0.5;
    const cellY = y + 0.5;
    const park = { n: NAMES.grass, c: look.park[i % look.park.length], label: 'interchange green' };
    const near = centres.find((c) => Math.abs(cellX - c.x) <= REACH && Math.abs(cellY - c.y) <= REACH);

    if (near) {
      const dx = Math.abs(cellX - near.x);
      const dy = Math.abs(cellY - near.y);
      let res;
      if ((dx < HALF || dy < HALF) && !isSeaWaterCell(cell)) {
        // Ensure the 4-lane main road corridor under both highways inside the interchange is paved for slip-road merges
        res = cell.n === NAMES.road ? cell : { n: NAMES.road, c: P.road[i % P.road.length] };
      } else if (cell.n === NAMES.bld) res = park;
      else if (
        cell.n === NAMES.water &&
        !isSeaWaterCell(cell) &&
        allRampPoints.some((p) => p.h < 2.4 && Math.hypot(cellX - p.x, cellY - p.y) < 2.4)
      ) {
        // Culvert/grade non-sea park ponds directly under descending spiral touchdowns and ground slip roads
        res = park;
      } else if (cell.n !== NAMES.road || dx > ROAD_CLEAR || dy > ROAD_CLEAR) res = cell;
      else res = dx < HALF || dy < HALF ? cell : park; // the highways' own main roads stay

      if (res.n === NAMES.grass) {
        const isUnderLowDeck = allRampPoints.some(
          (p) => p.h < 3.8 && Math.hypot(cellX - p.x, cellY - p.y) < 2.8,
        );
        if (isUnderLowDeck) {
          return { ...res, noTree: true, noPlant: true, noFeature: true };
        }
        const isNearSpiral = spiralPoints.some((p) => Math.hypot(cellX - p.x, cellY - p.y) < 4.2);
        const isNearLowRamp = lowRampPoints.some((p) => Math.hypot(cellX - p.x, cellY - p.y) < 3.5);
        if (isNearSpiral || isNearLowRamp) {
          const isUnderMidDeck = allRampPoints.some(
            (p) => p.h < 5.2 && Math.hypot(cellX - p.x, cellY - p.y) < 2.2,
          );
          return { ...res, noTree: true, ...(isUnderMidDeck ? { noFeature: true } : {}) };
        }
      }
      return res;
    }

    if (
      boulevardCorridors.length &&
      !isSeaWaterCell(cell) &&
      cell.n !== NAMES.water &&
      boulevardCorridors.some((b) => {
        const across = b.ns ? cellX : cellY;
        const along = b.ns ? cellY : cellX;
        if (Math.abs(across - b.centre) >= HALF || along < b.from || along > b.to) return false;
        return !b.atJunction || Boolean(kindOn(x, y)); // where real roads meet the ramp, only those are paved
      })
    ) {
      return cell.n === NAMES.road ? cell : { n: NAMES.road, c: P.road[i % P.road.length] };
    }

    if (
      rampUnderClear.length &&
      !isSeaWaterCell(cell) &&
      rampUnderClear.some((rc) => {
        const across = rc.ns ? cellX : cellY;
        const along = rc.ns ? cellY : cellX;
        if (along < rc.from || along > rc.to) return false;
        const off = Math.abs(across - rc.centre);
        // the ramp's own footprint, and any tall building lot right beside it
        return off < HALF + 0.5 || (cell.n === NAMES.bld && off < HALF + 3.2);
      })
    ) {
      const arm = rampUnderClear.find((rc) => {
        const [across, along] = rc.ns ? [cellX, cellY] : [cellY, cellX];
        return rc.foot !== null && Math.abs(across - rc.centre) < HALF && Math.abs(along - rc.foot) < 1.5;
      });
      // the level end of the ramp beside its junction: an arm of that junction (roads.js kindOf)
      const rampArm = arm && { rampArm: arm.ns ? 'ns' : 'ew' };
      return { ...park, noTree: true, noPlant: true, noFeature: true, ...rampArm };
    }

    if (coastalDeckSegs.length) {
      const underCoastal = coastalDeckSegs.some(
        (s) => distSeg2D(cellX, cellY, s.ax, s.ay, s.bx, s.by) <= s.rad,
      );
      if (underCoastal) {
        const underLowCoastal = coastalRampPts.some(
          (p) => p.h < 3.8 && Math.hypot(cellX - p.x, cellY - p.y) < 2.3,
        );
        if (cell.n === NAMES.bld) {
          return {
            ...park,
            noTree: true,
            ...(underLowCoastal ? { noPlant: true, noFeature: true } : {}),
          };
        }
        if (
          cell.n === NAMES.water &&
          !isSeaWaterCell(cell) &&
          coastalRampPts.some((p) => p.h < 2.4 && Math.hypot(cellX - p.x, cellY - p.y) < 2.2)
        ) {
          return { ...park, noTree: true, noPlant: true, noFeature: true };
        }
        if (cell.n === NAMES.grass) {
          return {
            ...cell,
            noTree: true,
            ...(underLowCoastal ? { noPlant: true, noFeature: true } : {}),
          };
        }
      }
    }

    return cell;
  });
}

// The same map with the land under and beside every deck, ramp and pier kept clear of what would reach into it, from
// the boxes that are drawn: `headroom` on a tile is how high (blocks) the lowest deck over it, or over a tile
// beside it, hangs. Trees need TREE_ROOM, park lamps and fountains FEATURE_ROOM; where a ramp comes down to the
// ground, or a pier stands, nothing grows at all. Kerbs, street lamps (roads.js) and buildings (structures.js) keep
// clear by `headroom` too.
const TREE_ROOM = 6; // the tallest ordinary tree (5.3), and a little air
const FEATURE_ROOM = 3.6;
const CANOPY = 1.35; // tiles from its trunk an ordinary tree's crown may reach (as treeRoom.js CROWN)
export const WALK_ROOM = 0.8; // blocks: under a ramp lower than this nobody walks
const SLIVER = 0.07; // a deck or its wall this little over a tile's edge doesn't count as over the tile
export function clearUnderHighways(g, seed, civ) {
  const hw = streetHighways(g, seed, civ);
  if (!hw.roads.length && !hw.coastalRoads.length && !hw.ramps.length && !hw.coastalCurves.length) return g;
  const rows = g.length / W;
  const room = new Float32Array(g.length).fill(Infinity); // under a deck, right over the tile
  const touching = new Float32Array(g.length).fill(Infinity); // the same, slivers too: a plant reaches out to its edges
  const near = new Float32Array(g.length).fill(Infinity); // ...or within a canopy's reach of it
  const driven = new Float32Array(g.length).fill(Infinity); // ...of what vehicles drive on
  for (const b of highwayBoxes(hw, g, seed, 0, { detail: false }).boxes) {
    if (!['deck', 'asphalt', 'pylon', 'wall'].includes(b.kind)) continue;
    if (b.y === 0 && b.h === FLUSH) continue; // a ramp's level end, flush with the junction: kerbs go beside it
    if (b.cover) continue; // a slip road's end on the city road itself
    const [cos, sin] = [Math.cos(b.yaw ?? 0), Math.sin(b.yaw ?? 0)];
    const low = Math.max(0, b.y - (Math.abs(Math.sin(b.pitch ?? 0)) * b.w) / 2);
    const [rx, ry] = [
      (Math.abs(cos) * b.w + Math.abs(sin) * b.d) / 2,
      (Math.abs(sin) * b.w + Math.abs(cos) * b.d) / 2,
    ];
    const lower = (list, pad) => {
      for (let y = Math.max(0, Math.floor(b.z - ry - pad)); y < Math.min(rows, b.z + ry + pad); y++)
        for (let x = Math.max(0, Math.floor(b.x - rx - pad)); x < Math.min(W, b.x + rx + pad); x++)
          list[y * W + x] = Math.min(list[y * W + x], low);
    };
    lower(room, -SLIVER);
    lower(touching, 0);
    if (b.kind === 'deck' || b.kind === 'asphalt') lower(driven, 0);
    lower(near, CANOPY);
  }
  return g.map((cell, i) => {
    if (near[i] === Infinity) return cell;
    const out = room[i] === Infinity ? { ...cell } : { ...cell, headroom: room[i] };
    if (cell.n !== NAMES.road && driven[i] < WALK_ROOM) out.rampWay = true; // vehicles only (obstacles.js, crowd.js)
    if (cell.n !== NAMES.grass) return out;
    if (near[i] < TREE_ROOM) out.noTree = true;
    if (near[i] < FEATURE_ROOM) out.noFeature = true;
    if (touching[i] < KERB_ROOM) Object.assign(out, { noPlant: true, crop: undefined });
    return out;
  });
}

// A point along a polyline path at distance s, with its heading (map angle) and slope.
export function pathPoint(path, s) {
  const { pts, cum } = path;
  const at = Math.max(0, Math.min(path.length, s));
  let i = 1;
  while (i < pts.length - 1 && cum[i] < at) i++;
  const a = pts[i - 1],
    b = pts[i];
  const seg = cum[i] - cum[i - 1] || 1;
  const k = (at - cum[i - 1]) / seg;
  const flat = Math.hypot(b.x - a.x, b.y - a.y);
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    h: a.h + (b.h - a.h) * k,
    yaw: Math.atan2(b.y - a.y, b.x - a.x),
    pitch: Math.atan2(b.h - a.h, flat),
  };
}

function makePath(id, kind, pts, extra = {}) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++)
    cum.push(
      cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].h - pts[i - 1].h),
    );
  return {
    id,
    kind,
    pts,
    cum,
    length: cum.at(-1),
    speed: SPEED[kind],
    diverges: [], // main lanes: [{ at, ramp }]
    next: [], // ramps that split: the branches a driver picks from at the end
    merge: null, // ramps that join a lane: { lane, at }
    ground: null, // ramps down to the ground: { axis, dir, across, along } of the ground lane they join
    ...extra,
  };
}

// A path's points moved `off` tiles to the right of its way.
const besidePath = (pts, off) =>
  pts.map((p, i) => {
    const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]];
    const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: p.x - ((b.y - a.y) / long) * off, y: p.y + ((b.x - a.x) / long) * off, h: p.h };
  });

// Distance along a straight main lane to the point nearest map point p.
const laneS = (lane, p) =>
  lane.dir[0] === 0 ? (p.y - lane.pts[0].y) * lane.dir[1] : (p.x - lane.pts[0].x) * lane.dir[0];

// Where a highway's third lanes run on a small planet (see CITY_CLEAR): [[a, b]] along it in the street's tiles, taper ends
// included, from planet-wide places alone so every street agrees at its seams. A span covers whole city streets,
// minus CITY_CLEAR round every highway crossing and NODE_REACH from the stem's ends (rawMin, rawMax); a taper never
// crosses a street's edge, so its connectors are wholly one street's. An end past what is looked at is ±Infinity.
function citySpans(frame, axis, centre, rawMin, rawMax) {
  const base = cityBase(frame);
  if (!base) return [];
  const ns = axis === 'ns';
  const len = ns ? H : W;
  const g0 = ns ? frame.gy0 : frame.gx0;
  const across = (ns ? frame.gx0 : frame.gy0) + centre;
  const [from, to] = [-CITY_SCAN * len, (CITY_SCAN + 1) * len];
  let spans = [];
  for (let k = from; k < to; k += len) {
    const mid = g0 + k + len / 2;
    if (!(ns ? cityStreetAt(base, across, mid) : cityStreetAt(base, mid, across))) continue;
    const last = spans.at(-1);
    if (last && last[1] === k) last[1] = k + len;
    else spans.push([k, k + len]);
  }
  spans = spans.map(([a, b]) => [a <= from ? -Infinity : a, b >= to ? Infinity : b]);
  const other = ns ? 'ew' : 'ns';
  const cuts = highwaysBetween(other, g0 + from - CITY_CLEAR - HALF, g0 + to + CITY_CLEAR).map((start) => {
    const at = start + HALF - g0;
    return [at - CITY_CLEAR, at + CITY_CLEAR];
  });
  cuts.push([-Infinity, rawMin + NODE_REACH], [rawMax - NODE_REACH, Infinity]);
  for (const [c0, c1] of cuts)
    spans = spans.flatMap(([a, b]) =>
      [
        [a, Math.min(b, c0)],
        [Math.max(a, c1), b],
      ].filter(([x, y]) => y > x),
    );
  const street = (k) => Math.floor(k / len);
  return spans
    .map(([a, b]) => {
      if (a % len === 0) a += CITY_IN;
      else if (street(a) !== street(a + LANE_TAPER)) a = (street(a) + 1) * len + CITY_IN;
      if (b % len === 0) b -= CITY_IN;
      else if (street(b) !== street(b - LANE_TAPER)) b = street(b) * len - CITY_IN;
      return [a, b];
    })
    .filter(([a, b]) => b - a >= 2 * LANE_TAPER + 4);
}

// Whether a highway of real land keeps its plain four lanes on [from, to], planet-wide places along it: near its ends, and near a
// crossing with another that may be an interchange (pickInterchanges: outside a city, no more than BY_CITY cells from it). It asks the
// land, not which crossings became one, as streets far apart may not agree on that.
const BY_CITY = 5;
function isPlainDeck(stem, base, civ, from, to) {
  if (!stem.fullRing && (from < stem.stemStart + NODE_REACH || to > stem.stemEnd - NODE_REACH)) return true;
  const ns = stem.axis === 'ns';
  const inCity = (along, dx, dy) => {
    const [gx, gy] = ns ? [stem.centreGlobal, along] : [along, stem.centreGlobal];
    return cityStreetAt(base, gx + dx * W, gy + dy * H, civ);
  };
  const cells = Array.from({ length: 2 * BY_CITY + 1 }, (_, i) => i - BY_CITY);
  return highwaysBetween(ns ? 'ew' : 'ns', from - CITY_CLEAR - HALF, to + CITY_CLEAR - HALF).some((start) => {
    const at = start + HALF;
    return !inCity(at, 0, 0) && cells.some((dy) => cells.some((dx) => inCity(at, dx, dy)));
  });
}

// The spans of a highway of real land (highwayLanes.js) over a street and DECKS_NEAR tiles round it, in the street's tiles.
function spansNear(stem, frame, len) {
  const ns = stem.axis === 'ns';
  const middle = stem.fullRing ? frame.gx0 : (stem.stemStart + stem.stemEnd) / 2;
  const from = ns ? frame.gy0 : frame.gx0 - wrapShiftX(middle, frame);
  return stem.deck.spansIn(from - DECKS_NEAR, from + len + DECKS_NEAR).map(([a, b]) => [a - from, b - from]);
}

// Standalone non-planet fallback coastal planner (when frame.wrap === 0): descends cleanly to boulevard ground road.
function planStandaloneHighway(g, axis, road, crossings, rows) {
  const ns = axis === 'ns';
  const len = ns ? rows : W;
  const centre = road + HALF;
  const cellAt = (x, y) => {
    const tx = Math.floor(x),
      ty = Math.floor(y);
    return tx < 0 || ty < 0 || tx >= W || ty >= rows ? null : g[ty * W + tx];
  };
  const isDryTile = (k) => {
    for (let off = 0; off < SIDE_WIDTH; off++) {
      const tx = ns ? road + off : k;
      const ty = ns ? k : road + off;
      if (tx < 0 || tx >= W || ty < 0 || ty >= rows) continue;
      const cell = cellAt(tx, ty);
      if (!cell || cell.n !== NAMES.road) return false;
      if (
        isSeaWaterCell(cellAt(tx + 1, ty)) ||
        isSeaWaterCell(cellAt(tx - 1, ty)) ||
        isSeaWaterCell(cellAt(tx, ty + 1)) ||
        isSeaWaterCell(cellAt(tx, ty - 1))
      ) {
        return false;
      }
    }
    return true;
  };
  let landStart = 0,
    landEnd = 0,
    curStart = 0;
  for (let k = 0; k <= len; k++) {
    if (k < len && isDryTile(k)) continue;
    if (k - curStart > landEnd - landStart) {
      landStart = curStart;
      landEnd = k;
    }
    curStart = k + 1;
  }
  const terminatesStart = landStart > 0;
  const terminatesEnd = landEnd < len;
  if ((terminatesStart || terminatesEnd) && landEnd - landStart < 5) return { skipHighway: true };

  const roadCrossings = crossings
    .filter((c) => (ns ? c.nsRoad : c.ewRoad) === road)
    .map((c) => (ns ? c.y : c.x));
  const midLand = (landStart + landEnd) / 2;

  const makeBoulevard = (isEnd) => {
    const d = isEnd ? (ns ? DIRS.S : DIRS.E) : ns ? DIRS.N : DIRS.W;
    const r = right(d);
    const coastEdge = isEnd ? landEnd : landStart;
    const sign = isEnd ? 1 : -1;
    let inlandLimit = isEnd
      ? terminatesStart
        ? coastEdge - midLand - 0.5
        : coastEdge - landStart
      : terminatesEnd
        ? midLand - coastEdge - 0.5
        : landEnd - coastEdge;
    for (const cAt of roadCrossings) {
      const dist = isEnd ? coastEdge - (cAt + REACH + 1) : cAt - REACH - 1 - coastEdge;
      if (dist < inlandLimit) inlandLimit = dist;
    }
    const insetC = Math.min(1.5, Math.max(0.5, inlandLimit * 0.2));
    const coastAlong = coastEdge - sign * insetC;
    const rampLen = rampRun(LEVEL[axis]);
    const L_stem = rampLen;
    return {
      mode: 'boulevard',
      curvedBoulevard: false,
      ns,
      isEnd,
      d,
      r,
      rampLen,
      turnSign: 1,
      wFoot: 0,
      L_stem,
      Ox: ns ? centre : coastAlong,
      Oy: ns ? coastAlong : centre,
      stemCut: coastAlong - sign * L_stem,
    };
  };

  const startTerm = terminatesStart ? makeBoulevard(false) : null;
  const endTerm = terminatesEnd ? makeBoulevard(true) : null;
  let kMin = startTerm ? startTerm.stemCut : 0;
  let kMax = endTerm ? endTerm.stemCut : len;
  if (kMax < kMin + 1) {
    const mid = (kMin + kMax) / 2;
    kMin = mid - 0.5;
    kMax = mid + 0.5;
  }
  // the whole stretch lies in the next street (an end just past this one's edge): that street carries it
  if (kMax <= 0 || kMin >= len) return { skipHighway: true };
  return { skipHighway: false, kMin, kMax, terminatesStart, terminatesEnd, startTerm, endTerm };
}

// A street's highways: main lanes through the street (two each way per highway), connected Coastal Parkways
// running parallel to coastlines across streets, and the ramps of every stack or coastal interchange reaching it.
export function streetHighways(g, seed, civ) {
  const none = {
    lanes: [],
    ramps: [],
    links: [],
    crossings: [],
    roads: [],
    coastalRoads: [],
    coastalCurves: [],
    coastalNodes: [],
    around: [],
  };
  if (civ === null || civ === undefined || civ < HIGHWAY_FROM || isTrail(g) || isWaterStreet(g)) return none;
  const rows = g.length / W;
  const frame = streetFrame(seed);
  const lanes = [];
  const ramps = [];
  const links = []; // city lanes' connectors (pushMainLanes)
  const roads = [];
  const coastalRoads = [];
  const coastalCurves = [];
  const coastalNodes = [];

  const cellAt = (x, y) => {
    const tx = Math.floor(x),
      ty = Math.floor(y);
    return tx < 0 || ty < 0 || tx >= W || ty >= rows ? null : g[ty * W + tx];
  };
  const groundLinkFor = (endPt, dirVec) => {
    const cell = cellAt(endPt.x, endPt.y);
    if (cell && cell.n !== NAMES.road) return null;
    const gAxis = axisOf(dirVec);
    return {
      axis: gAxis,
      dir: dirVec[0] + dirVec[1],
      across: gAxis === 'ns' ? endPt.x : endPt.y,
      along: gAxis === 'ns' ? endPt.y : endPt.x,
    };
  };

  const pushMainLanes = (axis, roadId, centre, kMin, kMax, level, spans = []) => {
    const names = axis === 'ns' ? ['S', 'N'] : ['E', 'W'];
    for (const name of names) {
      const d = DIRS[name];
      const r = right(d);
      const len = axis === 'ns' ? rows : W;
      const isForward = d[0] + d[1] > 0;
      // a point at `k` along the highway, `off` lanes' centre from its centre line on this way's side
      const at = (k, off) => {
        const a = centre + off * (axis === 'ns' ? r[0] : r[1]);
        return axis === 'ns' ? { x: a, y: k, h: level } : { x: k, y: a, h: level };
      };
      for (const which of ['inner', 'outer']) {
        const off = LANE[which];
        const across = centre + off * (axis === 'ns' ? r[0] : r[1]);
        const from = isForward ? kMin : kMax;
        const to = isForward ? kMax : kMin;
        const a = axis === 'ns' ? { x: across, y: from } : { x: from, y: across };
        const b = axis === 'ns' ? { x: across, y: to } : { x: to, y: across };
        lanes.push(
          makePath(
            `${axis}:${roadId}:${name}:${which}`,
            'main',
            [
              { ...a, h: level },
              { ...b, h: level },
            ],
            { dir: d, road: roadId, which },
          ),
        );
      }
      // further lanes where the deck is wider (`spans`): each is entered by a diverge from the lane beside it and left by a merge into
      // it (`links`: paths at main speed on the deck, not ramps to draw); these lie wholly in one street
      const own = lanes.slice(-2);
      spans.forEach(([a, b], i) => {
        const lane = laneOf(spans, i);
        const [off, offBeside] = [LANE[LANES[lane]], LANE[LANES[lane - 1]]];
        const [enter, leave] = isForward ? [a, b] : [b, a];
        const sign = isForward ? 1 : -1;
        const [k0, k1] = [enter + sign * LANE_TAPER, leave - sign * LANE_TAPER]; // the lane itself, way's sense
        const [lo, hi] = [Math.max(Math.min(k0, k1), kMin), Math.min(Math.max(k0, k1), kMax)];
        if (hi - lo < 0.4) return;
        const inStreet = (k) => k >= 0 && k <= len;
        const path = makePath(
          `${axis}:${roadId}:${name}:${LANES[lane]}:${i}`,
          'main',
          isForward ? [at(lo, off), at(hi, off)] : [at(hi, off), at(lo, off)],
          { dir: d, road: roadId, which: LANES[lane], fromLink: inStreet(enter) },
        );
        lanes.push(path);
        const besideAt = (p) =>
          own.find((l) => l.which === LANES[lane - 1] && laneS(l, p) >= 0 && laneS(l, p) <= l.length);
        own.push(path);
        const link = (id, p0, p1, extra) =>
          makePath(`${axis}:${roadId}:${name}:${id}:${i}`, 'ramp', [p0, p1], {
            dir: d,
            road: roadId,
            city: true,
            speed: SPEED.main,
            ...extra,
          });
        if (inStreet(enter) && inStreet(enter + sign * LANE_TAPER)) {
          const ramp = link('diverge', at(enter, offBeside), at(k0, off), { next: [path] });
          const beside = besideAt(ramp.pts[0]);
          beside.diverges.push({ at: laneS(beside, ramp.pts[0]), ramp });
          links.push(ramp);
        }
        if (inStreet(leave) && inStreet(leave - sign * LANE_TAPER)) {
          const ramp = link('merge', at(k1, off), at(leave, offBeside));
          const beside = besideAt(ramp.pts[1]);
          ramp.merge = { lane: beside, at: laneS(beside, ramp.pts[1]) };
          path.next = [ramp];
          links.push(ramp);
        }
      });
    }
  };

  const crossings = interchangeCentres(frame, rows, civ);
  const net = getCoastalNetForGrid(g, frame, rows, civ);

  const attachCoastalNode = (T, Ox, Oy, stemRoadId, tagPrefix) => {
    const node = { x: Ox, y: Oy };
    coastalNodes.push(node);
    const { d, r } = T;
    const rMinus = [-r[0], -r[1]];
    const cityDir = [-d[0], -d[1]];
    const findLane = (roadId, dirVec, which) =>
      roadId === null || roadId === undefined
        ? null
        : lanes.find((l) => l.road === roadId && nameOf(l.dir) === nameOf(dirVec) && l.which === which);

    const stemMap = {
      oceanOuter: findLane(stemRoadId, d, 'outer'),
      oceanInner: findLane(stemRoadId, d, 'inner'),
      cityOuter: findLane(stemRoadId, cityDir, 'outer'),
      cityInner: findLane(stemRoadId, cityDir, 'inner'),
    };
    const pwMap = {
      cPlusOuter: findLane(T.parkwayRoadId, r, 'outer'),
      cPlusInner: findLane(T.parkwayRoadId, r, 'inner'),
      cMinusOuter: findLane(T.parkwayRoadId, rMinus, 'outer'),
      cMinusInner: findLane(T.parkwayRoadId, rMinus, 'inner'),
    };

    for (const spec of coastalNodeGeometries(T, Ox, Oy)) {
      const ramp = makePath(`${tagPrefix}:${spec.suffix}`, 'ramp', spec.pts, {
        dir: spec.dir,
        part: spec.part,
        // an end ramp's middle line, between the ways down and up: the highway's divider goes on along it to the ground
        ...(T.mode === 'boulevard' &&
          spec.suffix === 'offInner' && { divider: besidePath(spec.pts, -LANE.inner) }),
        bend: T.mode === 'corner', // the highway's own lanes going round a corner: they cross no other lane
        coastalNode: node,
        ...(spec.isDownGround ? { ground: groundLinkFor(spec.pts.at(-1), spec.dir) } : {}),
        ...(spec.isUpGround ? { fromGround: groundLinkFor(spec.pts[0], spec.startDir ?? spec.dir) } : {}),
      });
      if (spec.fromStem && stemMap[spec.fromStem]) {
        const fl = stemMap[spec.fromStem];
        if (Math.hypot(fl.pts.at(-1).x - ramp.pts[0].x, fl.pts.at(-1).y - ramp.pts[0].y) < 0.35) {
          fl.next = [ramp];
        }
      }
      if (spec.fromParkway && pwMap[spec.fromParkway]) {
        const fl = pwMap[spec.fromParkway];
        if (Math.hypot(fl.pts.at(-1).x - ramp.pts[0].x, fl.pts.at(-1).y - ramp.pts[0].y) < 0.35) {
          fl.next = [ramp];
        }
      }
      if (spec.divergeParkway && pwMap[spec.divergeParkway]) {
        const dl = pwMap[spec.divergeParkway];
        const at = laneS(dl, ramp.pts[0]);
        if (at >= 0 && at <= dl.length) dl.diverges.push({ at, ramp });
      }
      if (spec.toParkway && pwMap[spec.toParkway]) {
        const tl = pwMap[spec.toParkway];
        const at = laneS(tl, ramp.pts.at(-1));
        if (at >= -0.25 && at <= tl.length + 0.25) {
          ramp.merge = { lane: tl, at: Math.max(0, Math.min(tl.length, at)) };
        }
      }
      if (spec.mergeParkway && pwMap[spec.mergeParkway]) {
        const ml = pwMap[spec.mergeParkway];
        const at = laneS(ml, ramp.pts.at(-1));
        if (at >= 0 && at <= ml.length) ramp.merge = { lane: ml, at };
      }
      if (spec.toStem && stemMap[spec.toStem]) {
        const tl = stemMap[spec.toStem];
        const at = laneS(tl, ramp.pts.at(-1));
        if (at >= -0.25 && at <= tl.length + 0.25) {
          ramp.merge = { lane: tl, at: Math.max(0, Math.min(tl.length, at)) };
        }
      }
      ramps.push(ramp);
    }
  };

  if (net) {
    // 1. Project planet-wide highway stems onto this street
    const stemRoadMap = new Map();
    for (const stem of net.stems) {
      if (stem.grounded) continue;
      const ns = stem.axis === 'ns';
      const len = ns ? rows : W;
      const centre = ns ? localXOf(stem.centreGlobal, frame) : stem.centreGlobal - frame.gy0;
      const road = centre - HALF;
      const wide = ns ? W : rows;
      if (centre < -BY_DECK || centre > wide + BY_DECK) continue;
      const isBeside = road <= -MAIN_WIDTH || road >= wide; // the next street's, whose wide deck may reach over this one
      if (isBeside && !stem.deck) continue;

      let rawMin, rawMax;
      if (ns) {
        rawMin = stem.stemStart - frame.gy0;
        rawMax = stem.stemEnd - frame.gy0;
      } else if (stem.fullRing) {
        rawMin = -Infinity;
        rawMax = Infinity;
      } else {
        const shift = wrapShiftX((stem.stemStart + stem.stemEnd) / 2, frame);
        rawMin = stem.stemStart + shift - frame.gx0;
        rawMax = stem.stemEnd + shift - frame.gx0;
      }

      if (rawMax < -NODE_REACH || rawMin > len + NODE_REACH) continue;
      const kMin = Math.max(0, rawMin);
      const kMax = Math.min(len, rawMax);
      if (kMax - kMin >= 0.4) {
        const spans = stem.deck
          ? spansNear(stem, frame, len)
          : citySpans(frame, stem.axis, centre, rawMin, rawMax);
        const half = Math.max(...[0, len / 2, len].map((k) => deckHalfAt(spans, k)));
        if (isBeside && (centre + half <= 0 || centre - half >= wide)) continue;
        roads.push({
          spans,
          isBeside,
          axis: stem.axis,
          road,
          centre,
          kMin,
          kMax,
          rawMin,
          rawMax,
          terminatesStart: rawMin >= 0,
          terminatesEnd: rawMax <= len,
        });
        if (isBeside) continue; // its lanes are the next street's
        stemRoadMap.set(stem, road);
        const laneMin = rawMin < 0 && rawMax < 8 ? Math.min(kMin, rawMax - 8) : kMin;
        const laneMax = rawMax > len && rawMin > len - 8 ? Math.max(kMax, rawMin + 8) : kMax;
        pushMainLanes(stem.axis, road, centre, laneMin, laneMax, LEVEL[stem.axis], spans);
      } else if (!isBeside && rawMax > -NODE_REACH && rawMin < len + NODE_REACH) {
        // Stem ended just across the street seam; keep deck overhang info in coastalRoads so past > 0 draws seamlessly
        stemRoadMap.set(stem, road);
        if (rawMax > -DRAWN_PAST && rawMin < len + DRAWN_PAST) {
          coastalRoads.push({
            axis: stem.axis,
            road: -5000 - roads.length - coastalRoads.length,
            centre,
            kMin: Math.max(0, rawMin),
            kMax: Math.max(0, Math.min(len, rawMax)),
            rawMin,
            rawMax,
            terminatesStart: true,
            terminatesEnd: true,
            level: LEVEL[stem.axis],
          });
        }
        const laneMin = rawMax <= 0.4 ? rawMax - 8 : rawMin;
        const laneMax = rawMax <= 0.4 ? rawMax : rawMin + 8;
        pushMainLanes(stem.axis, road, centre, laneMin, laneMax, LEVEL[stem.axis]);
      }
    }

    // 2. Project continuous straight Coastal Parkways across all intermediate and terminal coastal streets
    for (const pw of net.parkways) {
      const ns = pw.cAxis === 'ns';
      const len = ns ? rows : W;
      const crossLen = ns ? W : rows;
      const centre = ns ? localXOf(pw.centreGlobal, frame) : pw.centreGlobal - frame.gy0;
      if (centre < -COASTAL_REACH || centre > crossLen + COASTAL_REACH) continue;

      let rawMin, rawMax;
      if (ns) {
        rawMin = pw.gMin - frame.gy0;
        rawMax = pw.gMax - frame.gy0;
      } else {
        const shift = wrapShiftX((pw.gMin + pw.gMax) / 2, frame);
        rawMin = pw.gMin + shift - frame.gx0;
        rawMax = pw.gMax + shift - frame.gx0;
      }
      if (rawMax < -DRAWN_PAST || rawMin > len + DRAWN_PAST) continue;

      const kMin = Math.max(0, rawMin);
      const kMax = Math.min(len, rawMax);
      coastalRoads.push({
        axis: pw.cAxis,
        road: pw.roadId,
        centre,
        kMin,
        kMax,
        rawMin,
        rawMax,
        terminatesStart: rawMin >= 0,
        terminatesEnd: rawMax <= len,
        level: pw.level,
      });
      if (kMax - kMin >= 0.4 && centre >= -MAIN_HALF.plain - 1 && centre <= crossLen + MAIN_HALF.plain + 1) {
        pushMainLanes(pw.cAxis, pw.roadId, centre, kMin, kMax, pw.level);
      }
    }

    // 3. Project 4-lane curved Coastal Parkway S-bends connecting diagonally offset coastal stems
    for (const sc of net.sCurves) {
      const node = { x: localXOf(sc.nodeGlobal.gx, frame), y: sc.nodeGlobal.gy - frame.gy0 };
      const localSamples = curveInStreet(sc, frame);
      const inRange = localSamples.some(
        (p) => p.x >= -DRAWN_PAST && p.x <= W + DRAWN_PAST && p.y >= -DRAWN_PAST && p.y <= rows + DRAWN_PAST,
      );
      if (!inRange) continue;

      coastalNodes.push(node);
      coastalCurves.push({ id: sc.id, pts: localSamples, level: sc.level, coastalNode: node });

      // the road at each end: a parkway, or the highway's own where a detour leaves or rejoins it
      const roadA = sc.stemA ? stemRoadMap.get(sc.stemA) : sc.roadIdA;
      const roadB = sc.stemB ? stemRoadMap.get(sc.stemB) : sc.roadIdB;
      const turned = ([dx, dy]) => [-dx, -dy];
      for (const [dirIn, dirOut, signSide, roadFrom, roadTo, tag] of [
        [sc.dirA, sc.dirB, 1, roadA, roadB, 'pos'],
        [turned(sc.dirB), turned(sc.dirA), -1, roadB, roadA, 'neg'],
      ]) {
        const ordered = signSide > 0 ? localSamples : [...localSamples].reverse();
        for (const which of ['inner', 'outer']) {
          const off = signSide * LANE[which];
          const lanePts = ordered.map((p) => ({
            x: p.x + p.rx * off,
            y: p.y + p.ry * off,
            h: p.h,
          }));
          const sRamp = makePath(`${sc.id}:${tag}:${which}`, 'main', lanePts, {
            dir: dirIn,
            part: 'parkwayCurve',
            inCoastalCurve: true,
            coastalNode: node,
          });
          const fromLane = lanes.find(
            (l) => l.road === roadFrom && nameOf(l.dir) === nameOf(dirIn) && l.which === which,
          );
          if (
            fromLane &&
            Math.hypot(fromLane.pts.at(-1).x - lanePts[0].x, fromLane.pts.at(-1).y - lanePts[0].y) < 0.35
          ) {
            fromLane.next = [sRamp];
          }
          const toLane = lanes.find(
            (l) => l.road === roadTo && nameOf(l.dir) === nameOf(dirOut) && l.which === which,
          );
          if (
            toLane &&
            Math.hypot(toLane.pts[0].x - lanePts.at(-1).x, toLane.pts[0].y - lanePts.at(-1).y) < 0.35
          ) {
            sRamp.merge = { lane: toLane, at: 0 };
          }
          ramps.push(sRamp);
        }
      }
    }

    // 4. Project coastal intersection nodes (T-interchanges, 90° corner curves, and boulevard transitions)
    for (const T of net.terms) {
      if (T.stem.grounded || T.noRoom || T.mode === 'detour') continue;
      const Ox = localXOf(T.Ox, frame);
      const Oy = T.Oy - frame.gy0;
      if (Ox < -NODE_REACH || Ox > W + NODE_REACH || Oy < -NODE_REACH || Oy > rows + NODE_REACH) continue;
      // only nodes whose ramps actually reach over this street (a long curved boulevard ramp can cross a seam)
      const reaches =
        Math.abs(Ox - W / 2) <= W / 2 + 18 && Math.abs(Oy - rows / 2) <= rows / 2 + 18
          ? true
          : coastalNodeGeometries(T, Ox, Oy).some((spec) =>
              spec.pts.some((p) => p.x >= -2 && p.x <= W + 2 && p.y >= -2 && p.y <= rows + 2),
            );
      if (!reaches) continue;
      const stemRoadId = stemRoadMap.get(T.stem) ?? null;
      attachCoastalNode(T, Ox, Oy, stemRoadId, `${T.stem.id}:coastal:${T.isEnd ? 'end' : 'start'}`);
    }

    // 5. The ramps on and off along the way: from the highway's outer lane down to the ground road's, and back up
    for (const { id, stem, kind, dir, node, pts } of accessRampsIn(net, frame, rows)) {
      const isDown = kind === 'down';
      const link = groundLinkFor(isDown ? pts.at(-1) : pts[0], dir);
      const ramp = makePath(id, 'ramp', pts, {
        dir,
        part: 'access',
        coastalNode: node,
        ...(isDown ? { ground: link } : { fromGround: link && { ...link, isAside: true } }),
      });
      const joint = isDown ? pts[0] : pts.at(-1);
      const road = stemRoadMap.get(stem);
      const lane = lanes // the outermost there
        .filter((l) => {
          if (l.road !== road || nameOf(l.dir) !== nameOf(dir)) return false;
          const at = laneS(l, joint);
          return at >= 0 && at <= l.length;
        })
        .sort((p, q) => LANE[q.which] - LANE[p.which])[0];
      if (lane && isDown) lane.diverges.push({ at: laneS(lane, joint), ramp });
      else if (lane) ramp.merge = { lane, at: laneS(lane, joint) };
      coastalNodes.push(node);
      ramps.push(ramp);
    }
  } else {
    // Non-planet standalone street fallback
    const addStandalone = (axis, road) => {
      const plan = planStandaloneHighway(g, axis, road, crossings, rows);
      if (plan.skipHighway) return;
      const centre = road + HALF;
      roads.push({
        axis,
        road,
        centre,
        kMin: plan.kMin,
        kMax: plan.kMax,
        rawMin: plan.terminatesStart ? plan.kMin : -Infinity,
        rawMax: plan.terminatesEnd ? plan.kMax : Infinity,
        terminatesStart: plan.terminatesStart,
        terminatesEnd: plan.terminatesEnd,
      });
      pushMainLanes(axis, road, centre, plan.kMin, plan.kMax, LEVEL[axis]);
      if (plan.startTerm) {
        attachCoastalNode(
          plan.startTerm,
          plan.startTerm.Ox,
          plan.startTerm.Oy,
          road,
          `${axis}:${road}:start`,
        );
      }
      if (plan.endTerm) {
        attachCoastalNode(plan.endTerm, plan.endTerm.Ox, plan.endTerm.Oy, road, `${axis}:${road}:end`);
      }
    };
    for (let c = 1 - MAIN_WIDTH; c < W; c++)
      if (roadLane(frame.gx0 + c, ROAD_EVERY_X) === 0 && hasHighway('ns', frame.gx0 + c))
        addStandalone('ns', c);
    for (let r = 1 - MAIN_WIDTH; r < rows; r++)
      if (roadLane(frame.gy0 + r, ROAD_EVERY_Y) === 0 && hasHighway('ew', frame.gy0 + r))
        addStandalone('ew', r);
  }

  const outerLane = (c, d) =>
    lanes.find(
      (l) =>
        l.which === 'outer' &&
        nameOf(l.dir) === nameOf(d) &&
        l.road === (axisOf(d) === 'ns' ? c.nsRoad : c.ewRoad),
    );
  for (const c of crossings)
    for (const d of Object.values(DIRS)) {
      const r = right(d),
        l = [-r[0], -r[1]];
      const set = stackRamps({
        from: LEVEL[axisOf(d)],
        right: LEVEL[axisOf(r)],
        left: LEVEL[axisOf(l)],
        flyover: FLYOVER[axisOf(d)],
      });
      const toMap = (pts) =>
        pts.map((p) => ({ x: c.x + p.u * d[0] + p.w * r[0], y: c.y + p.u * d[1] + p.w * r[1], h: p.h }));
      const id = `${c.x},${c.y}:${nameOf(d)}`;
      const path = (kind, extra) =>
        makePath(`${id}:${kind}`, 'ramp', toMap(set[kind]), { dir: d, crossing: c, part: kind, ...extra });
      const trunk = path('trunk');
      const branch = path('branch');
      const rightTurn = path('right', { to: r });
      const down = path('down');
      const leftTurn = path('left', { to: l });
      trunk.next = [branch, leftTurn];
      branch.next = [rightTurn, down];
      const end = down.pts.at(-1);
      down.ground = {
        axis: axisOf(d),
        dir: d[0] + d[1],
        across: axisOf(d) === 'ns' ? end.x : end.y,
        along: axisOf(d) === 'ns' ? end.y : end.x,
      };
      const from = outerLane(c, d);
      if (from) {
        const at = laneS(from, trunk.pts[0]);
        if (at >= 0 && at <= from.length) from.diverges.push({ at, ramp: trunk });
      }
      for (const [ramp, to] of [
        [rightTurn, r],
        [leftTurn, l],
      ]) {
        const into = outerLane(c, to);
        if (!into) continue;
        const at = laneS(into, ramp.pts.at(-1));
        if (at >= 0 && at <= into.length) ramp.merge = { lane: into, at };
      }
      ramps.push(trunk, branch, rightTurn, down, leftTurn);
    }
  for (const lane of lanes) lane.diverges.sort((a, b) => a.at - b.at);
  const around = net ? decksAround(net, frame, rows, roads) : roads;
  return { lanes, ramps, links, crossings, roads, coastalRoads, coastalCurves, coastalNodes, around };
}

// Every main deck within DECKS_NEAR tiles of a street, at its full length: an interchange's ramps are drawn by one
// street but lie over several, so they must know the decks next door too (highwayBoxes).
const DECKS_NEAR = 60;
function decksAround(net, frame, rows, roads) {
  const out = [];
  const add = (axis, centreGlobal, from, to, level, stem = null) => {
    const coastal = !stem;
    const ns = axis === 'ns';
    const centre = ns ? localXOf(centreGlobal, frame) : centreGlobal - frame.gy0;
    const middle = Number.isFinite(from) ? (from + to) / 2 : frame.gx0;
    const shift = ns ? -frame.gy0 : wrapShiftX(middle, frame) - frame.gx0;
    const [rawMin, rawMax] = [from + shift, to + shift];
    const [across, along] = ns ? [W, rows] : [rows, W];
    if (centre < -DECKS_NEAR || centre > across + DECKS_NEAR) return;
    if (rawMax < -DECKS_NEAR || rawMin > along + DECKS_NEAR) return;
    const own = coastal ? null : roads.find((rd) => rd.axis === axis && Math.abs(rd.centre - centre) < 0.01);
    const spans = own?.spans ?? (stem?.deck ? spansNear(stem, frame, along) : []);
    out.push({ axis, coastal, centre, rawMin, rawMax, level, road: centre - HALF, spans });
  };
  for (const s of net.stems) {
    if (s.grounded) continue;
    const [from, to] = s.fullRing ? [-Infinity, Infinity] : [s.stemStart, s.stemEnd];
    add(s.axis, s.centreGlobal, from, to, LEVEL[s.axis], s);
  }
  for (const pw of net.parkways) add(pw.cAxis, pw.centreGlobal, pw.gMin, pw.gMax, pw.level);
  return out;
}

export const HIGHWAY_COLOURS = {
  deck: '#a7a49c', // concrete
  asphalt: '#45474c',
  parapet: '#c9c6be',
  barrier: '#d2cfc6', // the median's concrete barrier
  pylon: '#b3b0a8',
  line: '#f2f2ee',
  edge: '#e8b030', // the yellow edge line by the median
  noise: '#7fb08a', // noise barrier panels
  gantry: '#5d6670',
  wall: '#8d8b86', // retaining walls
  pole: '#5d6670',
  lamp: LAMP_GLASS, // lit after dark (ui/three/windows.js)
};

// How wide the main deck is at a distance `along` from a crossing (planet-wide places don't matter here): six lanes
// inside the interchange, widening over TAPER tiles from four outside it.
const halfAt = (dist) => {
  if (dist <= REACH) return MAIN_HALF.zone;
  if (dist >= REACH + TAPER) return MAIN_HALF.plain;
  return MAIN_HALF.zone + ((MAIN_HALF.plain - MAIN_HALF.zone) * (dist - REACH)) / TAPER;
};

// Realistic directional carriageway half-width at signed distance `u` from crossing centre along traffic heading:
// widens to 3 lanes for the exit deceleration lane (u: -33..-25.8), tapers back to 2 lanes across the bridge throat
// (u: -21..+13.5), widens to 3 lanes for the incoming flyover & right-turn auxiliary merge lane (u: +13.5..+28),
// and tapers smoothly back to 2 lanes (u: +28..+32).
const directionalHalfForU = (u) => {
  const plain = MAIN_HALF.plain;
  const zone = MAIN_HALF.zone;
  if (u <= -REACH - TAPER || u >= 32) return plain;
  if (u < -REACH) return plain + ((zone - plain) * (u - (-REACH - TAPER))) / TAPER;
  if (u <= -25.8) return zone;
  if (u < -21.0) return zone - ((zone - plain) * (u - -25.8)) / 4.8;
  if (u <= 13.5) return plain;
  if (u < 16.5) return plain + ((zone - plain) * (u - 13.5)) / 3.0;
  if (u <= 28.0) return zone;
  return zone - ((zone - plain) * (u - 28.0)) / 4.0;
};

// A crossing's planet-wide name, so a view drawing several streets draws each interchange once.
export const crossingKey = (seed, c) => {
  if (!c) return '';
  const frame = streetFrame(seed);
  const rawGx = Math.round((frame.gx0 + c.x) * 100) / 100;
  const gx = frame.wrap ? mod(rawGx, frame.wrap) : rawGx;
  const gy = Math.round((frame.gy0 + c.y) * 100) / 100;
  return `${gx},${gy}`;
};

// Decks, barriers, markings, pylons, noise barriers, gantries and retaining walls as boxes
// { x, y, z, w, h, d, kind, c, yaw?, pitch? } (as subway.js; a box with a yaw is turned to that map heading, `w`
// running along it), plus the gantries' signs: { boxes, signs }.
// Options: `past` = how far main decks run on past the street's edges (0 when the neighbours draw their own),
// `detail` = markings, noise barriers and gantries (off for far streets), `skip` = crossing keys already drawn.
export function highwayBoxes(
  hw,
  g,
  seed,
  ground,
  { past = DRAWN_PAST, detail = true, skip = new Set() } = {},
) {
  const rows = g.length / W;
  const frame = streetFrame(seed);
  const boxes = [];
  const signs = [];
  const push = (b) => boxes.push({ c: HIGHWAY_COLOURS[b.kind], ...b });

  const cellAt = (x, y) => {
    const tx = Math.floor(x),
      ty = Math.floor(y);
    return tx < 0 || ty < 0 || tx >= W || ty >= rows ? null : g[ty * W + tx];
  };

  // a road or a building: no pier stands there
  const isBuilt = (x, y) => [NAMES.road, NAMES.bld].includes(cellAt(x, y)?.n);

  const isIslandAt = (x, y) => Boolean(cellAt(x, y)?.isMedian);

  const planetG = frame.base ? gen(1, frame.base) : null;
  const coastalNet = getCoastalNetForGrid(g, frame, rows, HIGHWAY_FROM);
  const lowTouchdownPts = hw.ramps.flatMap((r) => r.pts.filter((p) => p.h < 2.4));

  const isPlanetRoadTile = (tx, ty) => {
    if (tx >= 0 && ty >= 0 && tx < W && ty < rows) return g[ty * W + tx].n === NAMES.road;
    const cx = tx + 0.5,
      cy = ty + 0.5;
    const near = hw.crossings.find(
      (c) => Math.abs(cx - c.x) <= ROAD_CLEAR && Math.abs(cy - c.y) <= ROAD_CLEAR,
    );
    if (near) return Math.abs(cx - near.x) < HALF || Math.abs(cy - near.y) < HALF;
    const gx = frame.gx0 + tx,
      gy = frame.gy0 + ty;
    return roadLane(gx, ROAD_EVERY_X) >= 0 || roadLane(gy, ROAD_EVERY_Y) >= 0;
  };

  const isPlanetWaterTile = (tx, ty) => {
    if (tx >= 0 && ty >= 0 && tx < W && ty < rows) return g[ty * W + tx].n === NAMES.water;
    if (isPlanetRoadTile(tx, ty)) return false;
    const gx = frame.gx0 + tx,
      gy = frame.gy0 + ty;
    if (coastalNet && coastalNet.isSeaAt(gx, gy)) return true;
    if (planetG) {
      const px = ((Math.floor(gx / W) % W) + W) % W,
        py = cellRow(frame.base, gy);
      if (py < 0 || py >= rowCount(frame.base) || planetG[py * W + px]?.n === NAMES.ocean) return true;
    }
    const cx = tx + 0.5,
      cy = ty + 0.5;
    // Neighbouring streets culvert/grade non-sea park ponds under low ramp touchdowns in interchangeLand
    if (lowTouchdownPts.some((p) => Math.hypot(cx - p.x, cy - p.y) < 2.4)) return false;
    return frame.base ? wildLayout(frame, gx, gy) === 'water' : false;
  };

  const isNearRoad = (x, y, rad = 0.8) => {
    for (const dx of [-rad, 0, rad]) {
      for (const dy of [-rad, 0, rad]) {
        if (isPlanetRoadTile(Math.floor(x + dx), Math.floor(y + dy))) return true;
      }
    }
    return false;
  };
  const isNearWater = (x, y, rad = 0.5) => {
    for (const dx of [-rad, 0, rad]) {
      for (const dy of [-rad, 0, rad]) {
        if (isPlanetWaterTile(Math.floor(x + dx), Math.floor(y + dy))) return true;
      }
    }
    return false;
  };

  const wrapAngle = (a) => {
    let t = a;
    while (t > Math.PI) t -= 2 * Math.PI;
    while (t < -Math.PI) t += 2 * Math.PI;
    return t;
  };

  const distToSeg2D = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax,
      dy = by - ay;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-9) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  };

  const drawnHere = (ramp) =>
    (!ramp.crossing || !skip.has(crossingKey(seed, ramp.crossing))) &&
    (!ramp.coastalNode || !skip.has(crossingKey(seed, ramp.coastalNode)));
  const ramps = hw.ramps.filter(drawnHere);
  const coastalCurves = (hw.coastalCurves ?? []).filter(
    (sc) => !sc.coastalNode || !skip.has(crossingKey(seed, sc.coastalNode)),
  );

  // Precompute ramp segment geometry and smooth vertex normals for gap-free curved decks and parapets: of every ramp
  // near the street, also those another street draws, so this one's decks still open where they leave and join.
  const rampSegsByRamp = new Map();
  const allRampSegs = [];
  for (const ramp of hw.ramps) {
    if (ramp.part === 'trunk' || ramp.inCoastalCurve) continue;
    const { pts } = ramp;
    if (pts.length < 2) continue;
    const segYaws = [];
    const segNorms = [];
    for (let i = 1; i < pts.length; i++) {
      const yaw = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
      segYaws.push(yaw);
      segNorms.push([-Math.sin(yaw), Math.cos(yaw)]);
    }
    const vNorms = pts.map((_, idx) => {
      if (idx === 0) return segNorms[0];
      if (idx === pts.length - 1) return segNorms.at(-1);
      const [n0x, n0y] = segNorms[idx - 1];
      const [n1x, n1y] = segNorms[idx];
      let vx = n0x + n1x,
        vy = n0y + n1y;
      const vl = Math.hypot(vx, vy);
      if (vl < 1e-4) return [n1x, n1y];
      vx /= vl;
      vy /= vl;
      const scale = 1 / Math.max(0.78, vx * n1x + vy * n1y);
      return [vx * scale, vy * scale];
    });
    const list = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const yaw = segYaws[i - 1];
      const pitch = Math.atan2(b.h - a.h, Math.max(1e-4, len));
      const prevYaw = i > 1 ? Math.abs(wrapAngle(yaw - segYaws[i - 2])) : 0;
      const nextYaw = i < segYaws.length ? Math.abs(wrapAngle(segYaws[i] - yaw)) : 0;
      const dYaw = Math.max(prevYaw, nextYaw);
      const segLen = len + Math.min(0.26, 0.06 + (RAMP_W / 2 + 0.08) * Math.sin(Math.min(0.6, dYaw)));
      const avgH = (a.h + b.h) / 2;
      const seg = {
        ramp,
        i,
        a,
        b,
        len,
        segLen,
        yaw,
        pitch,
        mx: (a.x + b.x) / 2,
        my: (a.y + b.y) / 2,
        avgH,
        mh: ground + avgH,
        nx: segNorms[i - 1][0],
        ny: segNorms[i - 1][1],
        nA: vNorms[i - 1],
        nB: vNorms[i],
      };
      list.push(seg);
      allRampSegs.push(seg);
    }
    rampSegsByRamp.set(ramp, list);
  }

  // Unified main decks across straight highways and perpendicular coastal parkways.
  const deckOf = (past) => (rd) => {
    const isCoastal = rd.coastal;
    const ns = rd.axis === 'ns';
    const level = rd.level ?? LEVEL[rd.axis];
    const top = ground + level;
    const len = ns ? rows : W;
    const kStart =
      rd.rawMin !== undefined
        ? Math.max(-past, rd.rawMin)
        : rd.terminatesStart && rd.kMin !== undefined
          ? rd.kMin
          : -past;
    const kEnd =
      rd.rawMax !== undefined
        ? Math.min(len + past, rd.rawMax)
        : rd.terminatesEnd && rd.kMax !== undefined
          ? rd.kMax
          : len + past;
    const crossAt = isCoastal
      ? []
      : hw.crossings
          .filter((c) => Math.abs((ns ? c.nsRoad : c.ewRoad) - rd.road) < 0.01)
          .map((c) => (ns ? c.y : c.x));
    const distTo = (a) => Math.min(Infinity, ...crossAt.map((c) => Math.abs(a - c)));
    const spans = rd.spans ?? [];
    const halfAtAlong = (a) =>
      isCoastal ? MAIN_HALF.plain : Math.max(halfAt(distTo(a)), deckHalfAt(spans, a));
    const sideHalfAt = (a, side) => {
      if (isCoastal) return MAIN_HALF.plain;
      const alongSign = ns ? -side : side;
      let h = deckHalfAt(spans, a);
      for (const cPos of crossAt) {
        h = Math.max(h, directionalHalfForU((a - cPos) * alongSign));
      }
      return h;
    };
    return { ...rd, spans, isCoastal, ns, level, top, len, kStart, kEnd, distTo, halfAtAlong, sideHalfAt };
  };
  const roadDecks = [...hw.roads, ...(hw.coastalRoads ?? []).map((rd) => ({ ...rd, coastal: true }))];
  const longEnough = (d) => d.kEnd - d.kStart >= 0.04;
  const mainDecks = roadDecks.map(deckOf(past)).filter(longEnough); // drawn here
  const allDecks = (hw.around ?? roadDecks).map(deckOf(DECKS_NEAR)).filter(longEnough); // the neighbours' too

  for (const deck of mainDecks) {
    const {
      road,
      centre,
      isCoastal,
      isBeside,
      ns,
      level,
      top,
      kStart,
      kEnd,
      distTo,
      halfAtAlong,
      sideHalfAt,
    } = deck;
    const along = (a, across, y, l, h, wide, kind) =>
      push(
        ns ? { x: across, z: a, y, w: wide, h, d: l, kind } : { x: a, z: across, y, w: l, h, d: wide, kind },
      );

    const kFloor = Math.floor(kStart);
    const kCeil = Math.ceil(kEnd);
    for (let k = kFloor; k < kCeil; k++) {
      const a0 = Math.max(kStart, k);
      const a1 = Math.min(kEnd, k + 1);
      const span = a1 - a0;
      if (span < 0.02) continue;
      const mid = (a0 + a1) / 2;
      const tapering =
        detail &&
        !isCoastal &&
        (Math.abs(sideHalfAt(a0, -1) - sideHalfAt(a1, -1)) > 1e-4 ||
          Math.abs(sideHalfAt(a0, 1) - sideHalfAt(a1, 1)) > 1e-4);
      const deckSlices = tapering ? 4 : 1;

      for (let sIdx = 0; sIdx < deckSlices; sIdx++) {
        const s0 = a0 + (span * sIdx) / deckSlices;
        const s1 = a0 + (span * (sIdx + 1)) / deckSlices;
        const sMid = (s0 + s1) / 2;
        const sLen = s1 - s0;
        const hNeg = sideHalfAt(sMid, -1);
        const hPos = sideHalfAt(sMid, 1);
        const deckCenter = centre + (hPos - hNeg) / 2;
        const totalW = hNeg + hPos;
        along(sMid, deckCenter, top - DECK.slab, sLen, DECK.slab - DECK.asphalt, totalW + 0.1, 'deck');
        along(sMid, deckCenter, top - DECK.asphalt, sLen, DECK.asphalt, totalW - 0.1, 'asphalt');
      }

      if (!isBeside) along(mid, centre, top, span, DECK.barrier, 0.12, 'barrier'); // median barrier

      for (const side of detail && !isBeside ? [-1, 1] : []) {
        const sHalf = sideHalfAt(mid, side);
        along(mid, centre + side * 0.1, top, span, 0.005, 0.03, 'edge');
        if (span > 0.6) {
          for (let off = 1; off === 1 || sHalf > off + 0.65; off++) {
            const dashAt = k + (mod(k, 2) ? 0.25 : 0.75);
            if (dashAt - 0.2 >= a0 && dashAt + 0.2 <= a1) {
              along(dashAt, centre + side * off, top, 0.4, 0.005, 0.04, 'line');
            }
          }
        }
      }

      // Outer parapets and outer white edge lines (opened cleanly across exit/entrance ramp mouths)
      const pSlices = detail ? 4 : 1;
      for (const side of [-1, 1]) {
        for (let pIdx = 0; pIdx < pSlices; pIdx++) {
          const p0 = a0 + (span * pIdx) / pSlices;
          const p1 = a0 + (span * (pIdx + 1)) / pSlices;
          const pMid = (p0 + p1) / 2;
          const pLen = p1 - p0;
          const pHalf = sideHalfAt(pMid, side);
          const outer = centre + side * (pHalf + 0.03);
          // a strip along the edge, `off` in from it, turned to follow the deck where it widens
          const spread = (sideHalfAt(p1, side) - sideHalfAt(p0, side)) * side;
          const edge = (off, y, h, wide, kind) => {
            if (Math.abs(spread) < 1e-4)
              return along(pMid, centre + side * (pHalf - off), y, pLen, h, wide, kind);
            const [x, z] = ns ? [centre + side * (pHalf - off), pMid] : [pMid, centre + side * (pHalf - off)];
            const yaw = ns ? Math.atan2(pLen, spread) : Math.atan2(spread, pLen);
            push({ x, z, y, w: Math.hypot(pLen, spread) + 0.01, h, d: wide, kind, yaw, pitch: 0 });
          };
          const px = ns ? outer : pMid;
          const pz = ns ? pMid : outer;
          const gap = allRampSegs.some(
            (seg) =>
              Math.abs(seg.avgH - level) < 0.28 &&
              (ns ? seg.mx - centre : seg.my - centre) * side > pHalf - RAMP_W - 0.35 &&
              distToSeg2D(px, pz, seg.a.x, seg.a.y, seg.b.x, seg.b.y) < RAMP_W / 2 + 0.18,
          );
          if (!gap) {
            edge(-0.03, top, DECK.parapet, 0.06, 'parapet');
            if (detail) edge(0.12, top, 0.005, 0.04, 'line');
            const dist = distTo(pMid);
            if (detail && !isCoastal && dist >= NOISE.from && dist <= NOISE.to) {
              edge(-0.03, top + DECK.parapet, NOISE.h, 0.04, 'noise');
            }
          } else if (
            detail &&
            pIdx % 2 === 0 &&
            pLen >= 0.16 &&
            pHalf <= deckHalfAt(deck.spans, pMid) + 0.45
          ) {
            // Dotted white highway continuity guide dashes across ramp exit/entrance throats
            along(
              pMid,
              centre + side * (deckHalfAt(deck.spans, pMid) - 0.06),
              top,
              pLen * 0.58,
              0.005,
              0.04,
              'line',
            );
          }
        }
      }

      // Piers: twin portal columns outside road lanes on sidewalks, or single central hammerhead pier on open land.
      if (span < 0.5 || isBeside) continue;
      const gAlong = (ns ? frame.gy0 : frame.gx0) + k;
      if (mod(gAlong, PYLON_EVERY) !== 1) continue;
      if (!isCoastal) {
        const kindAt = (j) =>
          ns
            ? roadKind(frame.gx0 + road, frame.gy0 + j, cityBase(frame))?.dir
            : roadKind(frame.gx0 + j, frame.gy0 + road, cityBase(frame))?.dir;
        if ([k - 1, k, k + 1].some((j) => kindAt(j) === 'junction')) continue;
        // nor on a big junction's crossings, or where long vehicles sweep round in front of them (corners.js)
        if ((ns ? cellAt(centre, mid) : cellAt(mid, centre))?.big <= BIG_CROSS) continue;
      }

      // no pier through a deck that passes underneath
      const [pierX, pierY] = ns ? [centre, mid] : [mid, centre];
      const passesOver = (d) => {
        if (d.level >= level) return false;
        const [u, v] = d.ns ? [pierY, pierX] : [pierX, pierY];
        const half = Math.max(MAIN_HALF.zone, d.halfAtAlong(u));
        const reach = half + Math.max(MAIN_HALF.plain, halfAtAlong(mid)) + 0.5; // its half width and the portal's
        return (
          u >= d.kStart - 1 && u <= d.kEnd + 1 && Math.abs(v - d.centre) <= (d.ns === ns ? reach : half + 0.5)
        );
      };
      if (allDecks.some(passesOver)) continue;

      const hNegMid = sideHalfAt(mid, -1);
      const hPosMid = sideHalfAt(mid, 1);
      const maxSideHalf = Math.max(hNegMid, hPosMid, halfAtAlong(mid));
      const midX = ns ? centre : mid;
      const midY = ns ? mid : centre;
      if (!isCoastal) {
        // over its own main road: a slim hammerhead on the double yellow line, where no lane or building is in its way
        if (isNearWater(midX, midY, 0.5)) continue;
        const thick = isIslandAt(midX, midY) ? ISLAND_PIER : MEDIAN_PIER;
        along(mid, centre, 0, 0.4, top - DECK.slab, thick, 'pylon');
        along(mid, centre, top - DECK.slab - 0.25, 0.35, 0.25, hNegMid + hPosMid, 'pylon');
        continue;
      }
      const roadBelow = isNearRoad(midX, midY, 1.2);

      if (roadBelow) {
        const colSpan = Math.max(maxSideHalf + 0.35, MAIN_WIDTH / 2 + 0.45);
        const leftX = ns ? centre - colSpan : mid;
        const leftY = ns ? mid : centre - colSpan;
        const rightX = ns ? centre + colSpan : mid;
        const rightY = ns ? mid : centre + colSpan;
        if (
          isNearRoad(leftX, leftY, 0.35) ||
          isNearRoad(rightX, rightY, 0.35) ||
          isBuilt(leftX, leftY) ||
          isBuilt(rightX, rightY) ||
          isNearWater(leftX, leftY, 0.4) ||
          isNearWater(rightX, rightY, 0.4)
        ) {
          continue;
        }
        along(mid, centre - colSpan, 0, PYLON, top - DECK.slab, PYLON, 'pylon');
        along(mid, centre + colSpan, 0, PYLON, top - DECK.slab, PYLON, 'pylon');
        along(mid, centre, top - DECK.slab - 0.25, 0.35, 0.25, 2 * colSpan + PYLON, 'pylon');
      } else {
        if (isNearRoad(midX, midY, 0.75) || isBuilt(midX, midY) || isNearWater(midX, midY, 0.5)) continue;
        along(mid, centre, 0, PYLON, top - DECK.slab, PYLON, 'pylon');
        along(mid, centre, top - DECK.slab - 0.25, 0.35, 0.25, hNegMid + hPosMid, 'pylon');
      }
    }

    // Sign gantries before each stack interchange exit
    for (const c of detail && !isCoastal && !isBeside ? hw.crossings : []) {
      if ((ns ? c.nsRoad : c.ewRoad) !== road || skip.has(crossingKey(seed, c))) continue;
      for (const name of ns ? ['S', 'N'] : ['E', 'W']) {
        const d = DIRS[name];
        const sign = ns ? d[1] : d[0];
        const a = (ns ? c.y : c.x) - sign * GANTRY_AT;
        if (a < kStart + 0.5 || a > kEnd - 0.5) continue;
        const side = ns ? right(d)[0] : right(d)[1];
        const half = sideHalfAt(a, side);
        for (const off of [0.25, half - 0.1]) along(a, centre + side * off, top, 0.08, 1.7, 0.08, 'gantry');
        along(a, centre + side * (half / 2 + 0.07), top + 1.6, 0.1, 0.12, half - 0.1, 'gantry');
        const facing = Math.atan2(-d[1], -d[0]);
        const at = (off) =>
          ns
            ? { x: centre + side * off, z: a + sign * -0.06 }
            : { x: a + sign * -0.06, z: centre + side * off };
        signs.push({
          ...at(LANE.inner),
          y: top + 1.15,
          w: 0.9,
          h: 0.45,
          yaw: facing,
          text: ['CITY', '↑'],
          bg: '#1f6b3a',
        });
        signs.push({
          ...at(LANE.outer),
          y: top + 1.15,
          w: 0.9,
          h: 0.45,
          yaw: facing,
          text: ['EXIT', '↗ RAMPS'],
          bg: '#1f6b3a',
        });
        const vms = (ns ? c.y : c.x) - sign * (GANTRY_AT - 6);
        if (vms < kStart + 0.5 || vms > kEnd - 0.5) continue;
        const vHalf = sideHalfAt(vms, side);
        for (const off of [0.25, vHalf - 0.1])
          along(vms, centre + side * off, top, 0.08, 1.7, 0.08, 'gantry');
        along(vms, centre + side * (vHalf / 2 + 0.07), top + 1.6, 0.1, 0.12, vHalf - 0.1, 'gantry');
        const vAt = ns
          ? { x: centre + side * (vHalf / 2), z: vms - sign * 0.06 }
          : { x: vms - sign * 0.06, z: centre + side * (vHalf / 2) };
        signs.push({
          ...vAt,
          y: top + 1.15,
          w: 1.6,
          h: 0.4,
          yaw: facing,
          text: ['DRIVE', 'SAFELY'],
          bg: '#111214',
          fg: '#ffb020',
        });
      }
    }
  }

  // Lamps along the highway: posts with an arm over either way on the divider, or one over a single lane from its right edge. None where
  // another deck or ramp passes just over it (the same ramp further up its slope is no more than 0.9 higher).
  const isUnderDeck = (x, y, h) =>
    allDecks.some((d) => {
      const [u, v] = d.ns ? [y, x] : [x, y];
      return (
        d.level > h + 0.3 &&
        d.level < h + LAMP_AIR &&
        u > d.kStart - 1 &&
        u < d.kEnd + 1 &&
        Math.abs(v - d.centre) < Math.max(MAIN_HALF.zone, d.halfAtAlong(u)) + 1
      );
    }) ||
    allRampSegs.some((seg) => {
      const over = seg.avgH - h;
      return over > 0.9 && over < LAMP_AIR && Math.hypot(seg.mx - x, seg.my - y) < RAMP_W / 2 + 1;
    });
  const pushLamp = (x, y, h, yaw, arms) => {
    if (isUnderDeck(x, y, h)) return;
    const [ax, ay] = [-Math.sin(yaw), Math.cos(yaw)]; // to the right of the way
    push({ x, z: y, y: ground + h, w: 0.06, h: LAMP_H, d: 0.06, kind: 'pole' });
    for (const side of arms) {
      const out = (far) => ({ x: x + ax * side * far, z: y + ay * side * far, yaw, pitch: 0 });
      push({
        ...out(LAMP_ARM / 2),
        y: ground + h + LAMP_H - 0.04,
        w: 0.05,
        h: 0.04,
        d: LAMP_ARM,
        kind: 'pole',
      });
      push({ ...out(LAMP_ARM), y: ground + h + LAMP_H - 0.09, w: 0.24, h: 0.05, d: 0.12, kind: 'lamp' });
    }
  };
  const isLampAt = (k) => mod(Math.floor(k), LAMP_EVERY) === LAMP_EVERY / 2;
  for (const { ns, centre, level, kStart, kEnd } of mainDecks.filter((d) => !d.isBeside))
    for (let k = Math.ceil(kStart); k < kEnd; k++) {
      if (!isLampAt((ns ? frame.gy0 : frame.gx0) + k) || k + 0.5 > kEnd) continue;
      const [x, y] = ns ? [centre, k + 0.5] : [k + 0.5, centre];
      pushLamp(x, y, level, ns ? Math.PI / 2 : 0, [-1, 1]);
    }
  // …on along curves, end ramps and access ramps, evenly from their start
  const alongPath = (pts, visit) => {
    let far = LAMP_EVERY / 2;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      far += Math.hypot(b.x - a.x, b.y - a.y);
      if (far < LAMP_EVERY) continue;
      far -= LAMP_EVERY;
      visit(b, Math.atan2(b.y - a.y, b.x - a.x));
    }
  };
  for (const { pts, level } of coastalCurves)
    alongPath(pts, (p, yaw) => pushLamp(p.x, p.y, level, yaw, [-1, 1]));
  for (const { divider } of ramps) {
    if (!divider) continue;
    alongPath(divider, (p, yaw) => p.h > 0.3 && pushLamp(p.x, p.y, p.h, yaw, [-1, 1]));
    for (let i = 1; i < divider.length; i++) {
      const [a, b] = [divider[i - 1], divider[i]];
      const [x, y] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      if ((a.h + b.h) / 2 < 0.04 && isPlanetRoadTile(Math.floor(b.x), Math.floor(b.y))) continue; // open in the junction
      const long = Math.hypot(b.x - a.x, b.y - a.y);
      push({
        x,
        z: y,
        y: ground + Math.min(a.h, b.h),
        w: long + 0.05,
        h: DECK.barrier,
        d: 0.12,
        kind: 'barrier',
        yaw: Math.atan2(b.y - a.y, b.x - a.x),
        pitch: Math.atan2(b.h - a.h, long),
      });
    }
  }
  // Which way an access ramp goes (Rex took a way up for a way down that faces back): arrows on it, and a sign where it begins.
  const pushArrow = ({ x, y, h, yaw, pitch }) => {
    const slope = Math.tan(pitch);
    const stroke = (from, side, turn, long) => {
      const dir = yaw + turn;
      const middle = from + (Math.cos(turn) * long) / 2; // along the ramp from the arrow's middle
      const off = side + (Math.sin(turn) * long) / 2; // and to the right of its line
      push({
        x: x + Math.cos(yaw) * middle - Math.sin(yaw) * off,
        z: y + Math.sin(yaw) * middle + Math.cos(yaw) * off,
        y: ground + h + slope * middle + ARROW.up,
        w: long,
        h: 0.006,
        d: ARROW.wide,
        kind: 'line',
        yaw: dir,
        pitch: Math.atan(slope * Math.cos(turn)),
      });
    };
    stroke(-ARROW.long / 2, 0, 0, ARROW.long);
    for (const side of [-1, 1])
      stroke(
        ARROW.long / 2 - Math.cos(ARROW.turn) * ARROW.head,
        side * Math.sin(ARROW.turn) * ARROW.head,
        -side * ARROW.turn,
        ARROW.head,
      );
  };
  for (const ramp of detail ? ramps : []) {
    if (ramp.part !== 'access') continue;
    for (const share of ARROW.at) pushArrow(pathPoint(ramp, ramp.length * share));
    // a way down: between it and the highway, where they part; a way up: on its right, where it leaves the road
    const isDown = Boolean(ramp.ground);
    const p = pathPoint(ramp, ramp.length * SIGN.at);
    if (isDown && isUnderDeck(p.x, p.y, p.h)) continue;
    const off = (RAMP_W / 2 + SIGN.post) * (isDown ? -1 : 1);
    const spot = (far) => ({ x: p.x - Math.sin(p.yaw) * far, z: p.y + Math.cos(p.yaw) * far });
    push({ ...spot(off), y: ground + p.h, w: 0.07, h: SIGN.y + SIGN.h / 2, d: 0.07, kind: 'gantry' });
    signs.push({
      ...spot(off),
      y: ground + p.h + SIGN.y,
      w: SIGN.w,
      h: SIGN.h,
      yaw: p.yaw + Math.PI,
      text: isDown ? ['EXIT', '↗'] : ['SKYWAY ↑', 'ENTRANCE'],
      bg: isDown ? '#1f6b3a' : '#1d4f91',
    });
  }
  for (const ramp of ramps)
    if (ramp.part === 'access')
      alongPath(
        besidePath(ramp.pts, RAMP_W / 2 + 0.05),
        (p, yaw) => p.h > 0.3 && pushLamp(p.x, p.y, p.h, yaw, [-1]),
      );

  // Render 4-lane curved Coastal Parkway S-bends connecting diagonally offset coastal highway intersections
  for (const sc of coastalCurves) {
    const { pts, level } = sc;
    const top = ground + level;
    const half = MAIN_HALF.plain;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i];
      const mx = (a.x + b.x) / 2,
        my = (a.y + b.y) / 2;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const yaw = Math.atan2(b.y - a.y, b.x - a.x);
      const segLen = len + 0.14;
      push({
        x: mx,
        z: my,
        y: top - DECK.slab,
        w: segLen,
        h: DECK.slab - DECK.asphalt,
        d: 2 * half + 0.1,
        kind: 'deck',
        yaw,
        pitch: 0,
      });
      push({
        x: mx,
        z: my,
        y: top - DECK.asphalt,
        w: segLen,
        h: DECK.asphalt,
        d: 2 * half - 0.1,
        kind: 'asphalt',
        yaw,
        pitch: 0,
      });
      push({
        x: mx,
        z: my,
        y: top,
        w: len + 0.05,
        h: DECK.barrier,
        d: 0.12,
        kind: 'barrier',
        yaw,
        pitch: 0,
      });
      const rmx = (a.rx + b.rx) / 2,
        rmy = (a.ry + b.ry) / 2;
      for (const s of [-1, 1]) {
        const ax = a.x + a.rx * s * (half + 0.03),
          ay = a.y + a.ry * s * (half + 0.03);
        const bx = b.x + b.rx * s * (half + 0.03),
          by = b.y + b.ry * s * (half + 0.03);
        const eLen = Math.hypot(bx - ax, by - ay);
        const eYaw = Math.atan2(by - ay, bx - ax);
        push({
          x: (ax + bx) / 2,
          z: (ay + by) / 2,
          y: top,
          w: eLen + 0.05,
          h: DECK.parapet,
          d: 0.06,
          kind: 'parapet',
          yaw: eYaw,
          pitch: 0,
        });
        if (detail) {
          push({
            x: mx + rmx * s * 0.1,
            z: my + rmy * s * 0.1,
            y: top,
            w: len + 0.03,
            h: 0.005,
            d: 0.03,
            kind: 'edge',
            yaw,
            pitch: 0,
          });
          push({
            x: mx + rmx * s * (half - 0.12),
            z: my + rmy * s * (half - 0.12),
            y: top,
            w: len + 0.03,
            h: 0.005,
            d: 0.04,
            kind: 'line',
            yaw,
            pitch: 0,
          });
          if (i % 2 === 0) {
            push({
              x: mx + rmx * s * 1.0,
              z: my + rmy * s * 1.0,
              y: top,
              w: Math.min(len * 0.8, 0.38),
              h: 0.005,
              d: 0.04,
              kind: 'line',
              yaw,
              pitch: 0,
            });
          }
        }
      }
      if (i % 6 === 3) {
        const roadBelow = isNearRoad(mx, my, 1.1);
        if (roadBelow) {
          const colSpan = half + 0.4;
          const lx = mx - rmx * colSpan,
            ly = my - rmy * colSpan;
          const rx = mx + rmx * colSpan,
            ry = my + rmy * colSpan;
          if (
            !isNearRoad(lx, ly, 0.35) &&
            !isNearRoad(rx, ry, 0.35) &&
            !isBuilt(lx, ly) &&
            !isBuilt(rx, ry) &&
            !isNearWater(lx, ly, 0.4) &&
            !isNearWater(rx, ry, 0.4)
          ) {
            push({ x: lx, z: ly, y: 0, w: PYLON, h: top - DECK.slab, d: PYLON, kind: 'pylon' });
            push({ x: rx, z: ry, y: 0, w: PYLON, h: top - DECK.slab, d: PYLON, kind: 'pylon' });
            push({
              x: mx,
              z: my,
              y: top - DECK.slab - 0.25,
              w: 0.35,
              h: 0.25,
              d: 2 * colSpan + PYLON,
              kind: 'pylon',
              yaw,
              pitch: 0,
            });
          }
        } else if (!isNearRoad(mx, my, 0.75) && !isBuilt(mx, my) && !isNearWater(mx, my, 0.5)) {
          push({ x: mx, z: my, y: 0, w: PYLON, h: top - DECK.slab, d: PYLON, kind: 'pylon' });
          push({
            x: mx,
            z: my,
            y: top - DECK.slab - 0.25,
            w: 0.35,
            h: 0.25,
            d: 2 * half,
            kind: 'pylon',
            yaw,
            pitch: 0,
          });
        }
      }
    }
  }

  // Whether (x, y) at height h is on a main deck's carriageway.
  const onMainDeck = (x, y, h) =>
    allDecks.some((d) => {
      if (Math.abs(h - d.level) >= 0.26) return false;
      const [u, v] = d.ns ? [y, x] : [x, y];
      if (u < d.kStart + 0.08 || u > d.kEnd - 0.08) return false;
      return Math.abs(v - d.centre) <= d.sideHalfAt(u, Math.sign(v - d.centre) || 1) + 0.05;
    });

  // Whether (x, y) lies on this piece of a ramp's deck. Past either end of the ramp there is no deck: a ramp that
  // carries on from another must not count as beside it, or both lose their walls at the joint.
  const onRampPiece = (x, y, { ramp, i, a, b }) => {
    const t =
      ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1);
    if ((i === 1 && t < 0) || (i === ramp.pts.length - 1 && t > 1)) return false;
    return distToSeg2D(x, y, a.x, a.y, b.x, b.y) < RAMP_W / 2;
  };

  // The ramp pieces near a spot, by squares of the map: a junction has hundreds.
  const NEAR = 2; // tiles
  const segsBySquare = new Map();
  for (const seg of allRampSegs) {
    const [x0, x1] = [Math.min(seg.a.x, seg.b.x), Math.max(seg.a.x, seg.b.x)];
    const [y0, y1] = [Math.min(seg.a.y, seg.b.y), Math.max(seg.a.y, seg.b.y)];
    const square = (v) => Math.floor(v / NEAR);
    for (let sy = square(y0 - RAMP_W); sy <= square(y1 + RAMP_W); sy++)
      for (let sx = square(x0 - RAMP_W); sx <= square(x1 + RAMP_W); sx++) {
        const key = sx + ',' + sy;
        if (!segsBySquare.has(key)) segsBySquare.set(key, []);
        segsBySquare.get(key).push(seg);
      }
  }
  const segsNear = (x, y) => segsBySquare.get(Math.floor(x / NEAR) + ',' + Math.floor(y / NEAR)) ?? [];
  // The other ramp whose deck, at height h, carries on at a spot just outside `seg`'s edge, or undefined.
  const sisterBeside = (seg, x, y, h) =>
    segsNear(x, y).find(
      (other) => other.ramp !== seg.ramp && Math.abs(other.avgH - h) < 0.24 && onRampPiece(x, y, other),
    )?.ramp;

  // Push sub-stepped vertex-aligned parapet ribbons (and white ramp edge markings) along side s (+1 or -1) of a ramp.
  const pushEdgeParapet = (seg, s) => {
    const { a, b, nA, nB } = seg;
    const ax0 = a.x + nA[0] * s * (RAMP_W / 2),
      ay0 = a.y + nA[1] * s * (RAMP_W / 2);
    const bx0 = b.x + nB[0] * s * (RAMP_W / 2),
      by0 = b.y + nB[1] * s * (RAMP_W / 2);
    const subCount = detail ? 3 : 1;

    for (let u = 0; u < subCount; u++) {
      const t0 = u / subCount;
      const t1 = (u + 1) / subCount;
      const tMid = (t0 + t1) / 2;
      const sx0 = ax0 + (bx0 - ax0) * t0,
        sy0 = ay0 + (by0 - ay0) * t0;
      const sx1 = ax0 + (bx0 - ax0) * t1,
        sy1 = ay0 + (by0 - ay0) * t1;
      const ex = (sx0 + sx1) / 2,
        ey = (sy0 + sy1) / 2;
      const eh = a.h + (b.h - a.h) * tMid;

      // Suppress sub-piece where it would stand on a main carriageway
      if (onMainDeck(ex, ey, eh)) continue;

      const outX = (nA[0] + (nB[0] - nA[0]) * tMid) * s;
      const outY = (nA[1] + (nB[1] - nA[1]) * tMid) * s;
      const nLen = Math.hypot(outX, outY) || 1;

      // Suppress sub-piece where a coplanar sister ramp's deck carries on just outside this edge (a Y-split, merge or
      // concentric curve). Two ramps still on one line both keep their outer walls.
      const px = ex + (outX / nLen) * 0.05,
        py = ey + (outY / nLen) * 0.05;
      const sister = sisterBeside(seg, px, py, eh);
      const eLen = Math.hypot(sx1 - sx0, sy1 - sy0);
      const eYaw = Math.atan2(sy1 - sy0, sx1 - sx0);
      if (sister) {
        // round a highway's corner the lanes go on as they were: a barrier between the two ways, dashes between lanes
        if (!seg.ramp.bend || !sister.bend || seg.ramp.id > sister.id) continue; // (each line once)
        const line = { x: ex, z: ey, y: ground + eh, yaw: eYaw, pitch: 0 };
        if (nameOf(seg.ramp.dir) !== nameOf(sister.dir))
          push({ ...line, w: eLen + 0.04, h: DECK.barrier, d: 0.12, kind: 'barrier' });
        else if (detail && u === 1) push({ ...line, w: 0.3, h: 0.005, d: 0.04, kind: 'line' });
        continue;
      }

      const ePitch = Math.atan2((b.h - a.h) / subCount, Math.max(1e-4, eLen));
      push({
        x: ex,
        z: ey,
        y: ground + eh,
        w: eLen + 0.04,
        h: DECK.parapet,
        d: 0.06,
        kind: 'parapet',
        yaw: eYaw,
        pitch: ePitch,
      });
      if (detail) {
        push({
          x: ex - (outX / nLen) * 0.09,
          z: ey - (outY / nLen) * 0.09,
          y: ground + eh,
          w: eLen + 0.02,
          h: 0.005,
          d: 0.035,
          kind: 'line',
          yaw: eYaw,
          pitch: ePitch,
        });
      }
    }
  };

  const downRamps = hw.ramps.filter((r) => r.part === 'down');
  const clearOfDownDecks = (colX, colY) =>
    !downRamps.some((dr) => dr.pts.some((q) => Math.hypot(colX - q.x, colY - q.y) < RAMP_W / 2 + 0.16));
  const clearOfMainDecks = (colX, colY) =>
    !allDecks.some((d) => {
      const along = d.ns ? colY : colX;
      const across = d.ns ? colX : colY;
      const dSide = Math.sign(across - d.centre) || 1;
      return (
        along >= d.kStart - 0.7 &&
        along <= d.kEnd + 0.7 &&
        Math.abs(across - d.centre) < d.sideHalfAt(along, dSide) + 0.65
      );
    });

  // Both edges of a piece of slip road on the ground, corner to corner with the next piece's, and whether each is on the
  // city road (but for a sliver).
  const slipEdges = (seg) => {
    const { a, b, nx, ny } = seg;
    return [-1, 1].map((s) => {
      const [x0, y0] = [a.x + seg.nA[0] * s * (RAMP_W / 2), a.y + seg.nA[1] * s * (RAMP_W / 2)];
      const [x1, y1] = [b.x + seg.nB[0] * s * (RAMP_W / 2), b.y + seg.nB[1] * s * (RAMP_W / 2)];
      const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
      const onRoad = cellAt(x - nx * s * 0.12, y - ny * s * 0.12)?.n === NAMES.road;
      return { s, x, y, onRoad, len: Math.hypot(x1 - x0, y1 - y0), yaw: Math.atan2(y1 - y0, x1 - x0) };
    });
  };
  const isGroundSeg = (seg) => seg && seg.avgH < 0.04;
  // Whether a piece wholly on the road lies next to one that is not: it is drawn too, to close the slip road's end.
  const besideSlip = (segs, seg) =>
    [segs[seg.i - 2], segs[seg.i]].some(
      (other) => isGroundSeg(other) && !slipEdges(other).every((e) => e.onRoad),
    );
  // How high a slip road's asphalt is at a point of its middle line: level with the city road over it, a little over the land.
  const slipTop = (p) => {
    const cell = cellAt(p.x, p.y);
    return cell?.n === NAMES.road || cell?.rampArm ? FLUSH : SLIP_TOP;
  };

  for (const ramp of ramps) {
    if (ramp.part === 'trunk' || ramp.inCoastalCurve) continue;
    const segs = rampSegsByRamp.get(ramp) ?? [];
    for (const seg of segs) {
      const { a, b, len, segLen, yaw, pitch, mx, my, avgH, mh, nx, ny } = seg;
      const atGround = avgH < 0.04;

      if (atGround) {
        const midCell = cellAt(mx, my);
        const onWater = Boolean(midCell && midCell.n === NAMES.water);
        const edges = slipEdges(seg);
        // on the city road: its own asphalt and markings carry on. The piece that crosses the road's edge is drawn
        // whole, and so is the first one wholly on the road, so the slip road ends inside the road, not at a cut across it
        const isCover = edges.every((e) => e.onRoad);
        if (isCover && !besideSlip(segs, seg)) continue;

        if (onWater) {
          // Low culvert slab so slip roads never suffer missing chunks over canals or ungraded water edges
          push({
            x: mx,
            z: my,
            y: ground - DECK.slab,
            w: len + 0.1,
            h: DECK.slab,
            d: RAMP_W + 0.12,
            kind: 'deck',
            yaw,
            pitch: 0,
          });
        }

        const onArm = Boolean(midCell?.rampArm); // the junction's round corners join it there, level with it
        // flush with the city road wherever it is over the road, a little over the land beside it, sloping between
        // the two along a piece: no step where it meets the road. In the road's own grey, so the two are one surface
        const [topA, topB] = onArm ? [FLUSH, FLUSH] : [slipTop(a), slipTop(b)];
        const top = (topA + topB) / 2;
        const tilt = Math.atan2(topB - topA, Math.max(1e-4, len));
        push({
          x: mx,
          z: my,
          y: ground,
          w: segLen,
          h: top,
          d: RAMP_W,
          kind: 'asphalt',
          c: SLIP_GREY,
          yaw,
          pitch: tilt,
          ...(isCover ? { cover: true } : {}),
        });

        for (const e of edges) {
          if (e.onRoad || onArm || sisterBeside(seg, e.x + nx * e.s * 0.05, e.y + ny * e.s * 0.05, 0))
            continue;
          if (detail)
            push({
              x: e.x - nx * e.s * 0.09,
              z: e.y - ny * e.s * 0.09,
              y: ground + top,
              w: e.len + 0.02,
              h: 0.005,
              d: 0.035,
              kind: 'line',
              yaw: e.yaw,
              pitch: tilt,
            });
          if (onWater || isNearRoad(e.x, e.y, 0.45)) continue;
          push({
            x: e.x,
            z: e.y,
            y: ground,
            w: e.len + 0.06,
            h: 0.2,
            d: 0.08,
            kind: 'wall',
            yaw: e.yaw,
            pitch: 0,
          });
        }
        continue;
      }

      // Low touchdown abutment skirt so descending/ascending ramps meet ground level solidly without hovering.
      if (avgH < 0.65 && !isNearRoad(mx, my, 0.45) && cellAt(mx, my)?.n !== NAMES.road) {
        const skirtH = Math.max(0.01, Math.min(a.h, b.h) - DECK.asphalt); // no higher than its lower end, or it shows
        push({
          x: mx,
          z: my,
          y: ground,
          w: segLen,
          h: skirtH,
          d: RAMP_W + 0.04,
          kind: 'wall',
          yaw,
          pitch: 0,
        });
      }

      // Match ONLY a main deck that is at the same height, within along bounds, AND horizontally adjacent.
      let nearMain = null;
      let bestLatDist = Infinity;
      for (const d of allDecks) {
        if (Math.abs(avgH - d.level) >= 0.26) continue;
        const alongPos = d.ns ? my : mx;
        if (alongPos < d.kStart - 0.55 || alongPos > d.kEnd + 0.55) continue;
        const acrossPos = d.ns ? mx : my;
        const dSide = Math.sign(acrossPos - d.centre) || 1;
        const dHalf = d.sideHalfAt(alongPos, dSide);
        const latDist = Math.abs(acrossPos - d.centre) - dHalf;
        if (latDist <= RAMP_W + 1.0 && latDist < bestLatDist) {
          bestLatDist = latDist;
          nearMain = d;
        }
      }

      if (nearMain) {
        const mns = nearMain.ns;
        const alongPos = mns ? my : mx;
        const rampAcross = mns ? mx : my;
        const side = Math.sign(rampAcross - nearMain.centre) || 1;
        const mainHalf = nearMain.sideHalfAt(alongPos, side);
        const mainDeckEdge = nearMain.centre + side * mainHalf;

        const pPlus = { x: mx + nx * (RAMP_W / 2), y: my + ny * (RAMP_W / 2) };
        const pMinus = { x: mx - nx * (RAMP_W / 2), y: my - ny * (RAMP_W / 2) };
        const distPlus = Math.abs((mns ? pPlus.x : pPlus.y) - nearMain.centre);
        const distMinus = Math.abs((mns ? pMinus.x : pMinus.y) - nearMain.centre);
        const outerS = distPlus >= distMinus ? 1 : -1;
        const innerS = -outerS;
        const rampOuter = outerS === 1 ? pPlus : pMinus;
        const rampInner = innerS === 1 ? pPlus : pMinus;
        const rampInnerCoord = mns ? rampInner.x : rampInner.y;
        const rampOuterCoord = mns ? rampOuter.x : rampOuter.y;
        const dOuter = Math.abs(rampOuterCoord - nearMain.centre);

        const insideAlong = alongPos >= nearMain.kStart + 0.15 && alongPos <= nearMain.kEnd - 0.15;
        if (insideAlong && dOuter <= mainHalf + 0.05) continue;

        push({
          x: mx,
          z: my,
          y: mh - DECK.slab,
          w: segLen,
          h: DECK.slab - DECK.asphalt,
          d: RAMP_W + 0.1,
          kind: 'deck',
          yaw,
          pitch,
        });
        push({
          x: mx,
          z: my,
          y: mh - DECK.asphalt,
          w: segLen,
          h: DECK.asphalt,
          d: RAMP_W - 0.08,
          kind: 'asphalt',
          yaw,
          pitch,
        });

        // Axis-aligned infill gore wedge bridging main deck edge and diverging/merging ramp edge.
        if (alongPos >= nearMain.kStart - 0.1 && alongPos <= nearMain.kEnd + 0.1) {
          const gapW = side > 0 ? rampInnerCoord - mainDeckEdge : mainDeckEdge - rampInnerCoord;
          if (gapW > -0.18 && gapW < 1.6 && dOuter > mainHalf - 0.2) {
            const wedgeCenter = (mainDeckEdge + rampInnerCoord) / 2;
            const wedgeW = Math.max(0.1, Math.abs(gapW) + 0.2);
            const alongSpan = Math.max(0.25, Math.abs(mns ? b.y - a.y : b.x - a.x) + 0.1);
            push(
              mns
                ? {
                    x: wedgeCenter,
                    z: alongPos,
                    y: mh - DECK.slab,
                    w: wedgeW,
                    h: DECK.slab - DECK.asphalt,
                    d: alongSpan,
                    kind: 'deck',
                  }
                : {
                    x: alongPos,
                    z: wedgeCenter,
                    y: mh - DECK.slab,
                    w: alongSpan,
                    h: DECK.slab - DECK.asphalt,
                    d: wedgeW,
                    kind: 'deck',
                  },
            );
            push(
              mns
                ? {
                    x: wedgeCenter,
                    z: alongPos,
                    y: mh - DECK.asphalt,
                    w: wedgeW,
                    h: DECK.asphalt,
                    d: alongSpan,
                    kind: 'asphalt',
                  }
                : {
                    x: alongPos,
                    z: wedgeCenter,
                    y: mh - DECK.asphalt,
                    w: alongSpan,
                    h: DECK.asphalt,
                    d: wedgeW,
                    kind: 'asphalt',
                  },
            );
          }
        }

        pushEdgeParapet(seg, outerS);
        pushEdgeParapet(seg, innerS);
      } else {
        push({
          x: mx,
          z: my,
          y: mh - DECK.slab,
          w: segLen,
          h: DECK.slab - DECK.asphalt,
          d: RAMP_W + 0.1,
          kind: 'deck',
          yaw,
          pitch,
        });
        push({
          x: mx,
          z: my,
          y: mh - DECK.asphalt,
          w: segLen,
          h: DECK.asphalt,
          d: RAMP_W - 0.08,
          kind: 'asphalt',
          yaw,
          pitch,
        });
        pushEdgeParapet(seg, -1);
        pushEdgeParapet(seg, 1);
      }
    }

    // Supporting pillars for ALL 4 stack interchange spirals (even when overhanging neighbouring streets) and ramps.
    const isStackSpiral = Boolean(ramp.crossing && ramp.part === 'down');
    if (isStackSpiral) {
      // Exact helix circle centre from 16 uniform samples around one full 2*pi loop of the helix.
      const loopTurnLen = 2 * Math.PI * LAYOUT.down.helixR;
      let sumX = 0,
        sumY = 0;
      const N_SAMPLES = 16;
      for (let m = 0; m < N_SAMPLES; m++) {
        const sp = pathPoint(ramp, HELIX_FROM + (m / N_SAMPLES) * loopTurnLen);
        sumX += sp.x;
        sumY += sp.y;
      }
      const hx = sumX / N_SAMPLES;
      const hy = sumY / N_SAMPLES;
      const baseAngle = Math.atan2(hy - ramp.crossing.y, hx - ramp.crossing.x);
      const baseColR = LAYOUT.down.helixR + RAMP_W / 2 + 0.44;

      // 6 radial outer perimeter piers around the helix, each with multi-tier cantilever arms under every turn.
      // Prefer dry ground first; if a quadrant sits over a park pond or lagoon, use a submerged caisson footing.
      for (let station = 0; station < 6; station++) {
        const targetTheta = baseAngle + (station * Math.PI) / 3;
        let placed = false;
        for (const allowCaisson of [false, true]) {
          if (placed) break;
          for (const dTheta of [0, 0.2, -0.2, 0.36, -0.36]) {
            if (placed) break;
            const theta = targetTheta + dTheta;
            for (const dR of [0, 0.38]) {
              const colR = baseColR + dR;
              const colX = hx + colR * Math.cos(theta);
              const colY = hy + colR * Math.sin(theta);

              if (isBuilt(colX, colY) || isNearRoad(colX, colY, 0.72)) continue;
              const overWater = isNearWater(colX, colY, 0.45);
              if (overWater && !allowCaisson) continue;
              if (!clearOfMainDecks(colX, colY) || !clearOfDownDecks(colX, colY)) continue;

              // Collect every helix turn passing this azimuth
              const candidates = ramp.pts.filter(
                (p) =>
                  p.h >= 0.65 &&
                  Math.abs(Math.hypot(p.x - hx, p.y - hy) - LAYOUT.down.helixR) < 0.38 &&
                  Math.abs(wrapAngle(Math.atan2(p.y - hy, p.x - hx) - theta)) < 0.26,
              );
              if (!candidates.length) continue;

              candidates.sort((p, q) => p.h - q.h);
              const tiers = [];
              for (const cand of candidates) {
                const last = tiers.at(-1);
                if (!last || cand.h - last.h > 0.75) {
                  tiers.push(cand);
                } else if (
                  Math.abs(wrapAngle(Math.atan2(cand.y - hy, cand.x - hx) - theta)) <
                  Math.abs(wrapAngle(Math.atan2(last.y - hy, last.x - hx) - theta))
                ) {
                  tiers[tiers.length - 1] = cand;
                }
              }

              const topH = tiers.at(-1).h;
              const piercesOther = hw.ramps.some(
                (o) =>
                  o !== ramp &&
                  o.pts.some(
                    (q) =>
                      q.h > 0.4 && Math.hypot(q.x - colX, q.y - colY) < RAMP_W / 2 + 0.25 && q.h < topH + 0.3,
                  ),
              );
              if (piercesOther) continue;

              if (overWater) {
                push({
                  x: colX,
                  z: colY,
                  y: -1,
                  w: PYLON * 2.3,
                  h: ground + 1,
                  d: PYLON * 2.3,
                  kind: 'wall',
                });
              }
              push({
                x: colX,
                z: colY,
                y: 0,
                w: PYLON * 1.7,
                h: ground + topH - DECK.slab,
                d: PYLON * 1.7,
                kind: 'pylon',
              });
              for (const tp of tiers) {
                const armSpan = Math.hypot(tp.x - colX, tp.y - colY);
                const armYaw = Math.atan2(tp.y - colY, tp.x - colX);
                push({
                  x: (colX + tp.x) / 2,
                  z: (colY + tp.y) / 2,
                  y: ground + tp.h - DECK.slab - 0.18,
                  w: armSpan + 0.32,
                  h: 0.18,
                  d: 0.34,
                  kind: 'pylon',
                  yaw: armYaw,
                  pitch: 0,
                });
              }
              placed = true;
              break;
            }
          }
        }
      }

      // Upper spiral approach piers before the helix loop begins
      for (let s = PYLON_EVERY; s < Math.min(HELIX_FROM, ramp.length - 1); s += PYLON_EVERY) {
        const p = pathPoint(ramp, s);
        if (p.h < 0.7) continue;
        const [nx, ny] = [-Math.sin(p.yaw), Math.cos(p.yaw)];
        const colOff = RAMP_W / 2 + 0.42;
        const colX = p.x - nx * colOff;
        const colY = p.y - ny * colOff;
        if (isBuilt(colX, colY) || isNearRoad(colX, colY, 0.72)) continue;
        if (isNearWater(colX, colY, 0.45)) continue;
        if (!clearOfMainDecks(colX, colY) || !clearOfDownDecks(colX, colY)) continue;
        const piercesDeck = hw.ramps.some((o) =>
          o.pts.some((q) => Math.hypot(q.x - colX, q.y - colY) < RAMP_W / 2 + 0.25 && q.h < p.h - 0.3),
        );
        if (piercesDeck) continue;
        push({
          x: colX,
          z: colY,
          y: 0,
          w: PYLON * 1.6,
          h: ground + p.h - DECK.slab,
          d: PYLON * 1.6,
          kind: 'pylon',
        });
        const armYaw = Math.atan2(p.y - colY, p.x - colX);
        push({
          x: (colX + p.x) / 2,
          z: (colY + p.y) / 2,
          y: ground + p.h - DECK.slab - 0.18,
          w: colOff + 0.32,
          h: 0.18,
          d: 0.34,
          kind: 'pylon',
          yaw: armYaw,
          pitch: 0,
        });
      }
      continue;
    }

    // Standard elevated ramp & coastal ramp piers
    const isDownRamp = ramp.part === 'down';
    for (let s = PYLON_EVERY; s < ramp.length - 1; s += PYLON_EVERY) {
      const p = pathPoint(ramp, s);
      if (p.h < 0.65) continue;
      if (!clearOfMainDecks(p.x, p.y)) continue;
      const [nx, ny] = [-Math.sin(p.yaw), Math.cos(p.yaw)];
      const colOff = isDownRamp ? RAMP_W / 2 + 0.4 : 0;
      const colX = p.x - nx * colOff;
      const colY = p.y - ny * colOff;

      if (
        !ramp.crossing &&
        !ramp.coastalNode &&
        (colX < 0.3 || colY < 0.3 || colX >= W - 0.3 || colY >= rows - 0.3)
      )
        continue;
      if (isBuilt(colX, colY) || isNearRoad(colX, colY, 0.75)) continue;
      if (isNearWater(colX, colY, 0.45)) continue;
      if (!clearOfMainDecks(colX, colY) || !clearOfDownDecks(colX, colY)) continue;

      const piercesDeck = hw.ramps.some((o) =>
        o.pts.some((q) => Math.hypot(q.x - colX, q.y - colY) < RAMP_W / 2 + 0.25 && q.h < p.h - 0.3),
      );
      if (piercesDeck) continue;

      push({
        x: colX,
        z: colY,
        y: 0,
        w: PYLON * 1.6,
        h: ground + p.h - DECK.slab,
        d: PYLON * 1.6,
        kind: 'pylon',
      });
      if (isDownRamp) {
        const armYaw = Math.atan2(p.y - colY, p.x - colX);
        push({
          x: (colX + p.x) / 2,
          z: (colY + p.y) / 2,
          y: ground + p.h - DECK.slab - 0.16,
          w: colOff + 0.3,
          h: 0.16,
          d: 0.32,
          kind: 'pylon',
          yaw: armYaw,
          pitch: 0,
        });
      } else {
        push({
          x: colX,
          z: colY,
          y: ground + p.h - DECK.slab - 0.15,
          w: 0.3,
          h: 0.15,
          d: RAMP_W,
          kind: 'pylon',
          yaw: p.yaw,
          pitch: 0,
        });
      }
    }
  }
  return { boxes, signs };
}
