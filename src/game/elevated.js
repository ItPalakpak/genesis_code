// Elevated railways over Type I and higher cities, kept out of the highway interchanges: a monorail riding on twin
// beams above one north-south road in every sixteen, and a suspended train hanging under twin beams above one
// east-west road in every sixteen (halfway between the highways). Slim pylons stand on the road's centre line, between the lanes,
// never in a junction or on a zebra crossing; everything else is high enough to clear trucks, lamps and lights.
// Stations are covered platforms over the road on both sides, carried by wide cross-heads on their pylons.
// Trains keep the same kind of planet-wide timetable as the subway (game/subway.js trainsAt), so neighbouring
// streets see the same trains. Units as in subway.js: tiles along the street, blocks up from the bottom of the
// ground (the street's surface is `ground`). Nothing here is saved.
import { BIG_CROSS } from './cornerShape.js';
import {
  hs,
  W,
  NAMES,
  streetFrame,
  cityBase,
  roadLane,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  MAIN_WIDTH,
  roadIndexOf,
  roadWidth,
  roadWidthAt,
  plainBase,
} from './world.js';
import { roadKind } from './roads.js';
import { LINE_COLOURS, SUBWAY_PERIOD, ELEVATED_EVERY, ELEVATED_AT } from './subway.js';
import { planLineSpan, streetSea, trackPose } from './coastalLine.js';
import { hasAirports } from './airports.js';
import { hasPorts } from './ports.js';

export const ELEVATED_FROM = 1; // Type I: a planetary civilization builds over its roads
export const ELEVATED_TRAIN = { cars: 3, carLen: 2.6, gap: 0.1, height: 0.95, width: 0.8 };
export const ELEVATED_TRAIN_LEN =
  ELEVATED_TRAIN.cars * ELEVATED_TRAIN.carLen + (ELEVATED_TRAIN.cars - 1) * ELEVATED_TRAIN.gap;
// Heights above the street (blocks of 3 m). Monorail: cars ride on top of the beams. Suspended: cars hang below.
// The two cross at junctions, so each keeps its own height band: the suspended cars hang above the monorail's
// roofs (BANDS lists every layer's band; a test keeps them apart).
export const LEVELS = {
  // `head`: top of the pylons' cross-head the beams rest on (monorail) or hang from (suspended)
  monorail: { beam: 2.6, beamH: 0.45, head: 2.6, floor: 3.05 }, // beam 7.8–9.2 m, cars 9.2–12 m
  hanging: { beam: 5.8, beamH: 0.35, head: 6.3, floor: 4.7 }, // cars 14.1–17 m, beam 17.4–18.5 m
};
// The lowest and highest point of each elevated line, cars and stations included (station roofs: floor + 1.21).
export const BANDS = {
  monorail: [LEVELS.monorail.beam - 0.15, LEVELS.monorail.floor + 1.21],
  hanging: [LEVELS.hanging.floor - 0.25, LEVELS.hanging.head],
};
export const PYLON = 0.16; // 48 cm square: fits between two buses passing on the centre line
const PYLON_EVERY = 4;
export const STATION_HALF = 4; // 24 m platforms
// The deck runs from just inside the sidewalk's kerb strip (so it stays clear of the buildings) to the cars' side.
export const PLATFORM = { out: 0.3, in: 0.1, deck: 0.1, roof: 1.15, rail: 0.3 };
const SPACING = { ns: 24, ew: 30 };
const STATION_AT = { ns: 13, ew: 26 }; // halfway between the subway's stations, so the two don't stack up
const BEAM_W = 0.35;
const TRACK_OFF = 0.5; // each beam runs over a lane's centre

const mod = (v, n) => ((v % n) + n) % n;
const isTrail = (g) => g.some((cell) => cell.n === NAMES.road && cell.label === 'trail');
const isWaterStreet = (g) => g.filter((cell) => cell.n === NAMES.water).length > g.length * 0.45;

// Which roads carry an elevated line: one road in every sixteen each way, halfway between two highways, so the lines
// never run through an interchange: a monorail over north-south roads 8, 24, 40 … (highways on 0, 16, 32 …), and a
// suspended line over east-west roads 4, 20, 36 … (highways on 0, 8, 16 …).
export { ELEVATED_EVERY, ELEVATED_AT };
const kindFor = (axis, start) => {
  const index = roadIndexOf(start, axis === 'ns' ? ROAD_EVERY_X : ROAD_EVERY_Y);
  if (mod(index, ELEVATED_EVERY) !== ELEVATED_AT[axis]) return null;
  return axis === 'ns' ? 'monorail' : 'hanging';
};

// Where a pylon may stand along a line: every few tiles, never in a junction or on the crossing next to one.
function pylonSpots(line, frame, g) {
  const spots = [];
  const kindAt = (k) =>
    line.axis === 'ns'
      ? roadKind(frame.gx0 + line.road, frame.gy0 + k, cityBase(frame))?.dir
      : roadKind(frame.gx0 + k, frame.gy0 + line.road, cityBase(frame))?.dir;
  for (let k = 0; k < line.length; k++) {
    if (mod(line.first + k, PYLON_EVERY) !== 2) continue;
    if ([k - 1, k, k + 1].some((j) => kindAt(j) === 'junction')) continue;
    const [x, y] = line.axis === 'ns' ? [line.road, k] : [k, line.road];
    if (g[y * W + x]?.big <= BIG_CROSS) continue; // a big junction's crossings lie further back (corners.js)
    spots.push(k);
  }
  return spots;
}

export { trackPose as elevatedTrackPose };

export function elevatedLines(g, seed, civ) {
  if (civ === null || civ === undefined || civ < ELEVATED_FROM || isTrail(g) || isWaterStreet(g)) return [];
  const rows = g.length / W;
  const frame = streetFrame(seed);
  const sea = streetSea(g, frame);
  const cellAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= rows ? null : g[y * W + x]);

  const lines = [];
  const add = (axis, road, first, across, length) => {
    const start = across + road;
    const kind = kindFor(axis, start);
    if (!kind) return;
    const ns = axis === 'ns';
    const index = roadIndexOf(start, ns ? ROAD_EVERY_X : ROAD_EVERY_Y);
    const width = roadWidth(index);

    // how many tiles the road reaches past its plain width on either side, `k` along this street
    const outAt = (k) =>
      Math.max(0, roadWidthAt(index, ns ? ROAD_EVERY_X : ROAD_EVERY_Y, first + Math.floor(k), cityBase(frame)) - width) / 2; // prettier-ignore

    const isJunctionGlobal = (gAlong) =>
      (ns ? roadKind(start, gAlong, cityBase(frame)) : roadKind(gAlong, start, cityBase(frame)))?.dir ===
      'junction';

    // A station centred at gCentre would stand where the other kind of elevated line crosses over.
    const crossesPerp = (gCentre) => {
      const kMin = Math.floor(gCentre - STATION_HALF - 0.5);
      const kMax = Math.ceil(gCentre + STATION_HALF + 0.5);
      for (let gk = kMin; gk <= kMax; gk++) {
        if (roadLane(gk, ns ? ROAD_EVERY_Y : ROAD_EVERY_X) === 0) {
          if (kindFor(ns ? 'ew' : 'ns', gk)) return true;
        }
      }
      return false;
    };

    const span = planLineSpan({
      g,
      airports: hasAirports(civ), // lines end at an airport's fence
      ports: hasPorts(civ), // and at a port's
      rows,
      frame,
      axis,
      road,
      start,
      width,
      index,
      first,
      length,
      ...sea,
      spacing: SPACING[axis],
      stationAt: STATION_AT[axis],
      half: STATION_HALF,
      crossesPerp,
    });
    if (!span) return;
    const {
      fromK,
      toK,
      terminatesStart,
      terminatesEnd,
      isShuttle,
      planetStations,
      startCrossover,
      endCrossover,
      stations,
    } = span;

    // Attach ground-to-station building wings on adjacent dry non-road block tiles for every station.
    for (const s of stations) {
      const pFrom = Math.max(0, fromK, s.centre - STATION_HALF);
      const pTo = Math.min(length, toK, s.centre + STATION_HALF);
      const k0 = Math.max(0, Math.floor(pFrom + 0.15));
      const k1 = Math.min(length, Math.ceil(pTo - 0.15));
      s.wings = [];
      if (k1 - k0 < 2) continue;
      for (const side of [-1, 1]) {
        const out = outAt(Math.min(k1 - 1, Math.max(k0, s.centre)));
        const adj = side < 0 ? road - 1 - out : road + width + out;
        if (adj < 0 || adj >= (ns ? W : rows)) continue;
        const canUse = (col, k) => {
          const tx = ns ? col : k;
          const ty = ns ? k : col;
          const cell = cellAt(tx, ty);
          if (!cell || cell.n === NAMES.road || cell.n === NAMES.water) return false;
          return roadKind(frame.gx0 + tx, frame.gy0 + ty, cityBase(frame)) === null;
        };
        let wBest0 = 0,
          wBest1 = 0,
          wCur = k0;
        for (let k = k0; k <= k1; k++) {
          if (k < k1 && canUse(adj, k)) continue;
          if (k - wCur > wBest1 - wBest0) {
            wBest0 = wCur;
            wBest1 = k;
          }
          wCur = k + 1;
        }
        if (wBest1 - wBest0 < 2) continue;
        const adj2 = adj + side;
        let depth = 1;
        if (s.terminal && adj2 >= 0 && adj2 < (ns ? W : rows)) {
          let allSecond = true;
          for (let k = wBest0; k < wBest1 && allSecond; k++) {
            const tx = ns ? adj2 : k;
            const ty = ns ? k : adj2;
            if (!canUse(adj2, k) || cellAt(tx, ty)?.n !== NAMES.bld) allSecond = false;
          }
          if (allSecond) depth = 2;
        }
        const tiles = [];
        for (let d = 0; d < depth; d++) {
          const col = adj + side * d;
          for (let k = wBest0; k < wBest1; k++) {
            const tx = ns ? col : k;
            const ty = ns ? k : col;
            tiles.push({ x: tx, y: ty, index: ty * W + tx });
          }
        }
        s.wings.push({ side, adj, out, depth, from: wBest0, to: wBest1, tiles });
      }
    }

    const line = {
      axis,
      kind,
      road,
      width,
      first,
      length,
      startK: fromK,
      endK: toK,
      terminatesStart,
      terminatesEnd,
      isShuttle,
      planetStations,
      startCrossover,
      endCrossover,
      colour: LINE_COLOURS[hs(`${plainBase(frame.base)}:sky:${axis}:${index}`) % LINE_COLOURS.length],
      name: `${kind === 'monorail' ? 'Monorail' : 'Skytrain'} ${mod(index, 100)}`,
      phase: hs(`${plainBase(frame.base)}:skytable:${axis}:${index}`) % SUBWAY_PERIOD,
      spacing: SPACING[axis],
      stationAt: STATION_AT[axis],
      trainLen: ELEVATED_TRAIN_LEN,
      stations,
    };
    line.pylons = pylonSpots(line, frame, g).filter((k) => k >= fromK && k < toK);
    if (!line.pylons.length) {
      const k0 = Math.max(0, Math.ceil(fromK));
      const k1 = Math.min(length - 1, Math.floor(toK) - 1);
      for (let k = k0; k <= k1; k++) {
        if (![k - 1, k, k + 1].some((j) => isJunctionGlobal(first + j))) {
          line.pylons.push(k);
          break;
        }
      }
    }
    // on a road wider than plain they stand in its middle, on the island or the double yellow line, not in its lanes
    line.inMiddle = new Set(line.pylons.filter((k) => outAt(k) > 0));
    if (!line.pylons.length && !stations.length) return;
    lines.push(line);
  };
  for (let c = 1 - MAIN_WIDTH; c < W; c++)
    if (roadLane(frame.gx0 + c, ROAD_EVERY_X) === 0) add('ns', c, frame.gy0, frame.gx0, rows);
  for (let r = 1 - MAIN_WIDTH; r < rows; r++)
    if (roadLane(frame.gy0 + r, ROAD_EVERY_Y) === 0) add('ew', r, frame.gx0, frame.gy0, W);
  return lines;
}

export const ELEVATED_COLOURS = {
  concrete: '#b3b0a8',
  beam: '#c9c6be',
  deck: '#8d8b86',
  roof: '#3a3f48',
  metal: '#3a3f48',
  glass: '#7fb8d8',
  light: '#ffe8a3',
  plaza: '#9c9990',
  hazard: '#d32f2f',
  beacon: '#ff3333',
};

const stationOf = (line, along) => line.stations.find((s) => Math.abs(along - s.centre) < STATION_HALF);

// Pylons, cross-heads, twin beams, buffer stops and stations as boxes { x, y, z, w, h, d, kind, c } (as subwayBoxes).
export function elevatedBoxes(lines, ground) {
  const boxes = [];
  for (const line of lines) {
    const ns = line.axis === 'ns';
    const put = (along, across, y, alongLen, h, acrossLen, kind) =>
      boxes.push({
        x: ns ? across : along,
        z: ns ? along : across,
        y,
        w: ns ? acrossLen : alongLen,
        h,
        d: ns ? alongLen : acrossLen,
        kind,
        c: ELEVATED_COLOURS[kind] ?? line.colour,
      });
    const lv = LEVELS[line.kind];
    const centre = line.road + line.width / 2;
    const fromK = line.startK ?? 0;
    const toK = line.endK ?? line.length;
    const beamLen = toK - fromK;
    const beamMid = (fromK + toK) / 2;
    for (const dir of [-1, 1])
      put(beamMid, centre + dir * TRACK_OFF, ground + lv.beam, beamLen, lv.beamH, BEAM_W, 'beam');

    // Concrete S-curve crossover switch beams just inland of coastal terminal stations for track reversal
    for (const [sw, swDir] of [
      [line.startCrossover, 1],
      [line.endCrossover, -1],
    ]) {
      if (!sw) continue;
      const [sw0, sw1] = sw;
      if (sw1 <= fromK + 0.1 || sw0 >= toK - 0.1) continue;
      const SLICES = 4;
      for (let i = 0; i < SLICES; i++) {
        const a0 = sw0 + ((sw1 - sw0) * i) / SLICES;
        const a1 = sw0 + ((sw1 - sw0) * (i + 1)) / SLICES;
        if (a1 <= fromK || a0 >= toK) continue;
        const ca0 = Math.max(fromK, a0);
        const ca1 = Math.min(toK, a1);
        if (ca1 - ca0 < 0.08) continue;
        const c0 = trackPose(line, swDir, ca0).across;
        const c1 = trackPose(line, swDir, ca1).across;
        const x0 = ns ? c0 : ca0,
          z0 = ns ? ca0 : c0;
        const x1 = ns ? c1 : ca1,
          z1 = ns ? ca1 : c1;
        const segLen = Math.hypot(x1 - x0, z1 - z0);
        boxes.push({
          x: (x0 + x1) / 2,
          z: (z0 + z1) / 2,
          y: ground + lv.beam,
          w: segLen + 0.08,
          h: lv.beamH,
          d: BEAM_W,
          kind: 'beam',
          c: ELEVATED_COLOURS.beam,
          yaw: Math.atan2(z1 - z0, x1 - x0),
        });
      }
    }

    // Terminal buffer stops at terminating ends
    if (line.terminatesStart && beamLen > 2) {
      const at = fromK + 0.5;
      const leftCol = line.road - PYLON / 2 - 0.05;
      const rightCol = line.road + line.width + PYLON / 2 + 0.05;
      put(at, leftCol, 0, PYLON, ground + lv.head, PYLON, 'concrete');
      put(at, rightCol, 0, PYLON, ground + lv.head, PYLON, 'concrete');
      put(at, centre, ground + lv.head - 0.15, 0.3, 0.15, rightCol - leftCol, 'concrete');
      put(at, centre, ground + lv.beam, 0.3, lv.beamH + 0.2, line.width + 0.2, 'metal');
      for (const dir of [-1, 1]) {
        put(
          at + 0.1,
          centre + dir * TRACK_OFF,
          ground + lv.beam + 0.04,
          0.2,
          lv.beamH + 0.2,
          BEAM_W + 0.06,
          'metal',
        );
        put(at + 0.21, centre + dir * TRACK_OFF, ground + lv.beam + 0.08, 0.02, 0.25, 0.25, 'hazard');
        put(
          at + 0.1,
          centre + dir * TRACK_OFF,
          ground + lv.beam + lv.beamH + 0.3,
          0.08,
          0.08,
          0.08,
          'beacon',
        );
      }
    }
    if (line.terminatesEnd && beamLen > 2) {
      const at = toK - 0.5;
      const leftCol = line.road - PYLON / 2 - 0.05;
      const rightCol = line.road + line.width + PYLON / 2 + 0.05;
      put(at, leftCol, 0, PYLON, ground + lv.head, PYLON, 'concrete');
      put(at, rightCol, 0, PYLON, ground + lv.head, PYLON, 'concrete');
      put(at, centre, ground + lv.head - 0.15, 0.3, 0.15, rightCol - leftCol, 'concrete');
      put(at, centre, ground + lv.beam, 0.3, lv.beamH + 0.2, line.width + 0.2, 'metal');
      for (const dir of [-1, 1]) {
        put(
          at - 0.1,
          centre + dir * TRACK_OFF,
          ground + lv.beam + 0.04,
          0.2,
          lv.beamH + 0.2,
          BEAM_W + 0.06,
          'metal',
        );
        put(at - 0.21, centre + dir * TRACK_OFF, ground + lv.beam + 0.08, 0.02, 0.25, 0.25, 'hazard');
        put(
          at - 0.1,
          centre + dir * TRACK_OFF,
          ground + lv.beam + lv.beamH + 0.3,
          0.08,
          0.08,
          0.08,
          'beacon',
        );
      }
    }

    const decks = [
      [line.road - PLATFORM.out, line.road + PLATFORM.in],
      [line.road + line.width - PLATFORM.in, line.road + line.width + PLATFORM.out],
    ];
    for (const k of line.pylons) {
      const at = k + 0.5;
      const leftCol = line.road - PYLON / 2 - 0.05;
      const rightCol = line.road + line.width + PYLON / 2 + 0.05;
      if (line.inMiddle.has(k)) put(at, centre, 0, PYLON, ground + lv.head, PYLON, 'concrete');
      else {
        put(at, leftCol, 0, PYLON, ground + lv.head, PYLON, 'concrete');
        put(at, rightCol, 0, PYLON, ground + lv.head, PYLON, 'concrete');
      }
      put(at, centre, ground + lv.head - 0.15, 0.3, 0.15, rightCol - leftCol, 'concrete');
      if (stationOf(line, at)) {
        // a second, wider cross-head under the platforms
        const top = lv.floor - PLATFORM.deck;
        put(at, centre, ground + top - 0.15, 0.3, 0.15, line.width + 2 * PLATFORM.out, 'concrete');
      }
    }
    for (const s of line.stations) {
      const from = Math.max(fromK, s.centre - STATION_HALF),
        to = Math.min(toK, s.centre + STATION_HALF);
      if (to <= from) continue;
      const mid = (from + to) / 2,
        len = to - from;
      for (const [a, b] of decks) {
        const across = (a + b) / 2,
          width = b - a;
        const side = a < line.road ? -1 : 1;
        const outer = side < 0 ? a + 0.03 : b - 0.03;
        const wing = s.wings?.find((w) => w.side === side);
        put(mid, across, ground + lv.floor - PLATFORM.deck, len, PLATFORM.deck, width, 'deck');
        if (wing) {
          const open0 = Math.max(from, wing.from + 0.15);
          const open1 = Math.min(to, wing.to - 0.15);
          if (open0 - from > 0.12)
            put((from + open0) / 2, outer, ground + lv.floor, open0 - from, PLATFORM.rail, 0.04, 'metal');
          if (to - open1 > 0.12)
            put((open1 + to) / 2, outer, ground + lv.floor, to - open1, PLATFORM.rail, 0.04, 'metal');
        } else {
          put(mid, outer, ground + lv.floor, len, PLATFORM.rail, 0.04, 'metal');
        }
        put(mid, across, ground + lv.floor + PLATFORM.roof, len, 0.06, width + 0.1, 'roof');
        for (let k = Math.ceil(from); k < to; k += 2)
          put(k + 0.5, outer, ground + lv.floor, 0.05, PLATFORM.roof, 0.05, 'metal');
        put(mid, outer, ground + lv.floor + PLATFORM.roof - 0.25, Math.min(1.6, len), 0.2, 0.05, 'sign');
      }
      if (s.terminal) {
        // Grand terminal canopy spanning across both tracks and platforms
        put(
          mid,
          centre,
          ground + lv.floor + PLATFORM.roof + 0.06,
          len,
          0.06,
          line.width + 2 * PLATFORM.out + 0.2,
          'roof',
        );
        // Terminal end wall capping the seaward end of the station
        const atEnd = s.terminalEnd ? s.terminalEnd === 'end' : line.terminatesEnd;
        const wallK = atEnd ? to - 0.12 : from + 0.12;
        put(
          wallK,
          centre,
          ground + lv.floor,
          0.12,
          PLATFORM.roof,
          line.width + 2 * PLATFORM.out + 0.1,
          'roof',
        );
      }
    }
  }
  return boxes;
}

// Ground-to-station transit buildings rising from street level on the adjacent dry block tiles right up into
// every monorail and skytrain station platform: glazed ground lobby behind a sheltered sidewalk arcade, glowing
// interior, visible vertical glass elevator & stair core, and cantilevered upper concourse flush with the platform.
export function stationBuildingBoxes(lines, ground) {
  const boxes = [];
  for (const line of lines) {
    const ns = line.axis === 'ns';
    const lv = LEVELS[line.kind];
    const concourseY = ground + lv.floor - PLATFORM.deck;
    const roofY = ground + lv.floor + PLATFORM.roof;
    const put = (along, across, y, alongLen, h, acrossLen, kind, tile = null) =>
      boxes.push({
        x: ns ? across : along,
        z: ns ? along : across,
        y,
        w: ns ? acrossLen : alongLen,
        h,
        d: ns ? alongLen : acrossLen,
        kind,
        c: ELEVATED_COLOURS[kind] ?? line.colour,
        ...(tile ? { tile } : {}),
      });

    for (const s of line.stations) {
      if (!s.wings?.length) continue;
      for (const wing of s.wings) {
        const { side, out = 0, depth, from, to, tiles } = wing;
        const wLen = to - from;
        const wMid = (from + to) / 2;
        const pickTile = tiles[Math.floor(tiles.length / 2)];
        const tile = pickTile ? { x: pickTile.x, y: pickTile.y } : null;
        const roadEdge = side < 0 ? line.road - out : line.road + line.width + out;

        // Keep ground hall set back 0.36 behind roadEdge so the 1/3-tile sidewalk remains completely open.
        const frontOff = 0.36;
        const backOff = depth === 2 ? 1.88 : 0.96;
        const hallW = backOff - frontOff;
        const hallMid = roadEdge + side * ((frontOff + backOff) / 2);

        // 1. Stone/concrete foundation plinth
        const plinthH = 0.22;
        put(wMid, hallMid, ground, wLen - 0.08, plinthH, hallW, 'concrete', tile);

        // 2. Ground-floor glazed entrance lobby, warm interior glow, portal doorway & sidewalk marquee
        const lobbyY = ground + plinthH;
        const lobbyH = 1.05;
        put(wMid, hallMid, lobbyY, wLen - 0.14, lobbyH, hallW - 0.04, 'glass', tile);
        if (wLen > 0.6 && hallW > 0.3) {
          put(wMid, hallMid, lobbyY + 0.06, wLen - 0.44, lobbyH - 0.14, hallW - 0.22, 'light');
        }
        // Entrance door frame facing the sidewalk
        const doorW = Math.min(1.6, wLen * 0.55);
        const frontFace = roadEdge + side * (frontOff + 0.02);
        put(wMid, frontFace, lobbyY, doorW, 0.88, 0.05, 'metal', tile);
        // Line-coloured cantilevered entrance canopy sheltering the sidewalk at 3.8 m height
        const canopyMid = roadEdge + side * ((0.18 + frontOff + 0.08) / 2);
        const canopyW = frontOff + 0.08 - 0.18;
        put(
          wMid,
          canopyMid,
          lobbyY + lobbyH - 0.06,
          Math.min(wLen - 0.1, doorW + 0.8),
          0.08,
          canopyW,
          'sign',
        );
        put(
          wMid,
          roadEdge + side * 0.2,
          lobbyY + lobbyH - 0.1,
          Math.min(wLen - 0.2, doorW + 0.6),
          0.04,
          0.06,
          'light',
        );

        // 3. Vertical glazed circulation shaft (stairs/escalators & elevator core) up to concourse
        const shaftY = lobbyY + lobbyH;
        const shaftH = concourseY - shaftY;
        if (shaftH > 0.1) {
          put(wMid, hallMid, shaftY, wLen - 0.18, shaftH, hallW - 0.06, 'glass', tile);
          // Central concrete elevator core + visible ascending stair flights inside the glass shaft
          const coreLen = Math.min(1.1, wLen * 0.35);
          put(
            wMid,
            roadEdge + side * (backOff - 0.18),
            ground + plinthH,
            coreLen,
            concourseY - ground - plinthH,
            0.28,
            'concrete',
            tile,
          );
          const steps = 5;
          for (let step = 0; step < steps; step++) {
            const frac = (step + 0.5) / steps;
            const stepAlong = from + 0.35 + frac * (wLen - 0.7);
            const stepY = ground + plinthH + 0.2 + frac * (concourseY - ground - plinthH - 0.3);
            put(stepAlong, hallMid, stepY, Math.max(0.35, (wLen - 0.6) / steps), 0.12, hallW * 0.52, 'deck');
          }
          // Horizontal architectural metal mullion bands
          for (let my = shaftY + 0.9; my < concourseY - 0.3; my += 1.05) {
            put(wMid, hallMid, my, wLen - 0.12, 0.06, hallW, 'metal');
          }
        }

        // 4. Full-height structural concrete pilasters framing the bays from ground to roof
        const pierSpan = wLen - 0.16;
        const nBays = Math.max(1, Math.round(pierSpan / 2));
        for (let b = 0; b <= nBays; b++) {
          const kAt = from + 0.08 + (pierSpan * b) / nBays;
          put(kAt, roadEdge + side * (frontOff + 0.07), ground, 0.16, roofY - ground, 0.14, 'concrete', tile);
          put(kAt, roadEdge + side * (backOff - 0.07), ground, 0.16, roofY - ground, 0.14, 'concrete', tile);
        }

        // 5. Cantilevered upper station concourse meeting the elevated platform deck flush at PLATFORM.out
        const upperInner = PLATFORM.out;
        const upperOuter = backOff + 0.02;
        const upperW = upperOuter - upperInner;
        const upperMid = roadEdge + side * ((upperInner + upperOuter) / 2);

        // over the lanes of a wider road a footbridge leads from the platform to the concourse
        if (out) {
          const bridge = roadEdge + side * (upperInner - out / 2);
          const wide = Math.min(1.6, wLen - 0.4);
          put(wMid, bridge, concourseY, wide, PLATFORM.deck, out, 'deck');
          for (const end of [-1, 1])
            put(wMid + (end * wide) / 2, bridge, ground + lv.floor, 0.04, PLATFORM.rail, out, 'metal');
          put(wMid, bridge, roofY, wide + 0.2, 0.06, out, 'roof');
        }

        // Concourse floor slab & cantilever soffit beam
        put(wMid, upperMid, concourseY, wLen - 0.04, PLATFORM.deck, upperW, 'deck', tile);
        put(wMid, hallMid, concourseY - 0.14, wLen - 0.1, 0.14, hallW, 'concrete');

        // Upper concourse glazed hall, interior ceiling light, line-colour fascia & unified roof
        const hallTopH = PLATFORM.roof;
        put(
          wMid,
          roadEdge + side * (upperOuter - 0.04),
          ground + lv.floor,
          wLen - 0.08,
          hallTopH,
          0.08,
          'glass',
          tile,
        );
        for (const endK of [from + 0.06, to - 0.06]) {
          put(endK, upperMid, ground + lv.floor, 0.08, hallTopH, upperW - 0.04, 'glass', tile);
        }
        put(
          wMid,
          upperMid,
          roofY - 0.08,
          Math.max(0.4, wLen - 0.5),
          0.05,
          Math.max(0.2, upperW - 0.25),
          'light',
        );
        put(wMid, roadEdge + side * (upperOuter + 0.01), roofY - 0.22, wLen, 0.18, 0.05, 'sign');
        put(wMid, upperMid, roofY, wLen + 0.08, 0.08, upperW + 0.12, 'roof', tile);
      }
    }
  }
  return boxes;
}

// Map of tileIndex -> roof height (in blocks above street ground) for every tile occupied by an elevated
// station building, so random street structures and trees keep clear of stations.
export function stationFootprints(g, seed, civ) {
  const map = new Map();
  for (const line of elevatedLines(g, seed, civ)) {
    const lv = LEVELS[line.kind];
    const roofH = lv.floor + PLATFORM.roof + 0.08;
    for (const s of line.stations) {
      if (!s.wings) continue;
      for (const wing of s.wings) {
        for (const t of wing.tiles) {
          map.set(t.index, Math.max(map.get(t.index) ?? 0, roofH));
        }
      }
    }
  }
  return map;
}

// A train's cars hang this far under (or ride this far over) its beam; the views draw them from these levels.
export const carBottom = (line) => LEVELS[line.kind].floor;
