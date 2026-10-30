// Elevated railways over Type I and higher cities, kept out of the highway interchanges: a monorail riding on twin
// beams above one north-south road in every sixteen, and a suspended train hanging under twin beams above one
// east-west road in every sixteen (halfway between the highways). Slim pylons stand on the road's centre line, between the lanes,
// never in a junction or on a zebra crossing; everything else is high enough to clear trucks, lamps and lights.
// Stations are covered platforms over the road on both sides, carried by wide cross-heads on their pylons.
// Trains keep the same kind of planet-wide timetable as the subway (game/subway.js trainsAt), so neighbouring
// streets see the same trains. Units as in subway.js: tiles along the street, blocks up from the bottom of the
// ground (the street's surface is `ground`). Nothing here is saved.
import {
  hs,
  gen,
  W,
  H,
  NAMES,
  streetFrame,
  roadLane,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  MAIN_WIDTH,
  roadIndexOf,
  roadStart,
  roadWidth,
} from './world.js';
import { roadKind } from './roads.js';
import {
  stationCentres,
  trackAt,
  LINE_COLOURS,
  SUBWAY_PERIOD,
  ELEVATED_EVERY,
  ELEVATED_AT,
} from './subway.js';
import { seaField, isPlanetSeaWater } from './streetLook.js';
import { planetType, tintPlanet } from './planetTypes.js';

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
function pylonSpots(line, frame) {
  const spots = [];
  const kindAt = (k) =>
    line.axis === 'ns'
      ? roadKind(frame.gx0 + line.road, frame.gy0 + k)?.dir
      : roadKind(frame.gx0 + k, frame.gy0 + line.road)?.dir;
  for (let k = 0; k < line.length; k++) {
    if (mod(line.first + k, PYLON_EVERY) !== 2) continue;
    if ([k - 1, k, k + 1].some((j) => kindAt(j) === 'junction')) continue;
    spots.push(k);
  }
  return spots;
}

const planetSeaCache = new Map();
function getPlanetSea(base, wrap) {
  if (!base || !wrap) return null;
  if (planetSeaCache.has(base)) return planetSeaCache.get(base);
  const realmBase = base.replace(/@[^/:]+/g, '');
  const planetG = tintPlanet(gen(1, base), planetType(realmBase));
  const sea = seaField(planetG, wrap);
  const entry = { planetG, sea };
  planetSeaCache.set(base, entry);
  return entry;
}

// Continuous lateral track position and subtle yaw angle for a train car at local `along`, smoothly gliding
// across the 3D concrete crossover switch beam when a train reverses direction out of a coastal terminal station.
export function elevatedTrackPose(line, dir, along) {
  const posTrack = trackAt(line, 1);
  const negTrack = trackAt(line, -1);
  let across = dir > 0 ? posTrack : negTrack;
  let dAcrossDAlong = 0;

  if (dir < 0 && line.endCrossover) {
    const [sw0, sw1] = line.endCrossover;
    if (along >= sw1) {
      across = posTrack;
    } else if (along > sw0) {
      const len = sw1 - sw0;
      const u = (sw1 - along) / len;
      const k = (1 - Math.cos(Math.PI * u)) / 2;
      across = posTrack + (negTrack - posTrack) * k;
      dAcrossDAlong = -(negTrack - posTrack) * (Math.PI / (2 * len)) * Math.sin(Math.PI * u);
    }
  } else if (dir > 0 && line.startCrossover) {
    const [sw0, sw1] = line.startCrossover;
    if (along <= sw0) {
      across = negTrack;
    } else if (along < sw1) {
      const len = sw1 - sw0;
      const u = (along - sw0) / len;
      const k = (1 - Math.cos(Math.PI * u)) / 2;
      across = negTrack + (posTrack - negTrack) * k;
      dAcrossDAlong = (posTrack - negTrack) * (Math.PI / (2 * len)) * Math.sin(Math.PI * u);
    }
  }

  const rotY = line.axis === 'ns' ? Math.atan(dAcrossDAlong) : -Math.atan(dAcrossDAlong);
  return { across, rotY };
}

export function elevatedLines(g, seed, civ) {
  if (civ === null || civ === undefined || civ < ELEVATED_FROM || isTrail(g) || isWaterStreet(g)) return [];
  const rows = g.length / W;
  const frame = streetFrame(seed);
  const pSea = getPlanetSea(frame.base, frame.wrap);
  const planetG = pSea?.planetG ?? null;
  const px = Math.floor(frame.gx0 / W);
  const py = Math.floor(frame.gy0 / H);
  const isOceanStreet = (ox, oy) => {
    if (!planetG) return false;
    const ny = py + oy;
    if (ny < 0 || ny >= H) return true;
    const nx = (((px + ox) % W) + W) % W;
    const tile = planetG[ny * W + nx];
    return Boolean(tile && tile.n === NAMES.ocean);
  };

  const hasCoastalTiles = g.some(
    (c) =>
      c.label === 'beach' ||
      c.label === 'interchange green' ||
      (c.n === NAMES.water && c.label && c.label !== 'canal'),
  );
  // Synthetic unit tests sometimes pass raw gen(0, key) on a planet coordinate that happens to be an ocean tile.
  const rawOceanTest = Boolean(planetG && planetG[py * W + px]?.n === NAMES.ocean && !hasCoastalTiles);
  const isSeaWaterCell = (c) => Boolean(c && c.n === NAMES.water && c.label && c.label !== 'canal');
  const cellAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= rows ? null : g[y * W + x]);

  const lines = [];
  const add = (axis, road, first, across, length) => {
    const start = across + road;
    const kind = kindFor(axis, start);
    if (!kind) return;
    const ns = axis === 'ns';
    const index = roadIndexOf(start, ns ? ROAD_EVERY_X : ROAD_EVERY_Y);
    const width = roadWidth(index);

    const isViaductTile = (k) => {
      for (let off = 0; off < width; off++) {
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

    // Pick the longest contiguous dry road span on this street.
    let bestStart = 0,
      bestEnd = 0,
      curStart = 0;
    for (let k = 0; k <= length; k++) {
      if (k < length && isViaductTile(k)) continue;
      if (k - curStart > bestEnd - bestStart) {
        bestStart = curStart;
        bestEnd = k;
      }
      curStart = k + 1;
    }
    if (bestEnd <= bestStart) return;

    const isJunctionGlobal = (gAlong) =>
      (ns ? roadKind(start, gAlong) : roadKind(gAlong, start))?.dir === 'junction';

    const crossesPerpGlobal = (gCentre) => {
      const kMin = Math.floor(gCentre - STATION_HALF - 0.5);
      const kMax = Math.ceil(gCentre + STATION_HALF + 0.5);
      for (let gk = kMin; gk <= kMax; gk++) {
        if (roadLane(gk, ns ? ROAD_EVERY_Y : ROAD_EVERY_X) === 0) {
          if (kindFor(ns ? 'ew' : 'ns', gk)) return true;
        }
      }
      return false;
    };

    let fromK = bestStart;
    let toK = bestEnd;
    let terminatesStart = false;
    let terminatesEnd = false;
    let isShuttle = false;
    let planetStations = null;
    let startCrossover = null;
    let endCrossover = null;
    let stations;

    if (pSea && frame.wrap > 0 && !rawOceanTest) {
      const { sea } = pSea;
      const maxNs = H * H;
      const isSeaPoint = (gx, gy) => {
        if (gy < 0 || gy >= maxNs) return true;
        const tpx = mod(Math.floor(gx / W), W);
        const tpy = Math.floor(gy / H);
        if (planetG[tpy * W + tpx]?.n === NAMES.ocean) return true;
        return isPlanetSeaWater(sea, gx, gy, frame);
      };
      const isClearTile = (gx, gy) =>
        !isSeaPoint(gx, gy) &&
        !isSeaPoint(gx + 1, gy) &&
        !isSeaPoint(gx - 1, gy) &&
        !isSeaPoint(gx, gy + 1) &&
        !isSeaPoint(gx, gy - 1);

      const isPlanetViaductDry = (gAlong) => {
        if (ns && (gAlong < 0 || gAlong >= maxNs)) return false;
        for (let off = 0; off < width; off++) {
          const gx = ns ? start + off : gAlong;
          const gy = ns ? gAlong : start + off;
          if (!isClearTile(gx, gy)) return false;
        }
        return true;
      };

      // Whether a perpendicular cross-road junction at gAlong connects dryly to at least one adjacent parallel road.
      const isConnectedCrossJunction = (gAlong) => {
        if (!isJunctionGlobal(gAlong)) return false;
        const axisKey = ns ? ROAD_EVERY_X : ROAD_EVERY_Y;
        for (const dirSign of [-1, 1]) {
          // as far as the next parallel road on that side
          const stepSpan =
            dirSign > 0
              ? roadStart(index + 1, axisKey) - (start + width)
              : start - (roadStart(index - 1, axisKey) + roadWidth(index - 1));
          let ok = true;
          for (let d = 1; d <= stepSpan && ok; d++) {
            const gx = ns ? start + (dirSign > 0 ? width - 1 + d : -d) : gAlong;
            const gy = ns ? gAlong : start + (dirSign > 0 ? width - 1 + d : -d);
            if (!isClearTile(gx, gy)) ok = false;
          }
          if (ok) return true;
        }
        return false;
      };

      const seedG = first + Math.floor((bestStart + bestEnd) / 2);
      let gStart = first + bestStart;
      let gEnd = first + bestEnd;
      if (isPlanetViaductDry(seedG)) {
        const minLim = ns ? 0 : seedG - frame.wrap;
        const maxLim = ns ? maxNs : seedG + frame.wrap;
        gStart = seedG;
        gEnd = seedG + 1;
        while (gStart > minLim && isPlanetViaductDry(gStart - 1)) gStart--;
        while (gEnd < maxLim && gEnd - gStart < frame.wrap && isPlanetViaductDry(gEnd)) gEnd++;
      }

      const fullRing = !ns && gEnd - gStart >= frame.wrap;
      if (fullRing) {
        fromK = 0;
        toK = length;
        stations = stationCentres(first, length, SPACING[axis], STATION_AT[axis], STATION_HALF).map(
          (centre) => ({ centre }),
        );
      } else {
        const hitCoastStart = ns ? gStart > 0 || isSeaPoint(start, 0) : true;
        const hitCoastEnd = ns ? gEnd < maxNs || isSeaPoint(start, maxNs - 1) : true;

        // Trim dead-end coastal road stubs back to the outermost connected cross-road junction, then step inland of it.
        if (hitCoastStart) {
          let scan = gStart;
          while (scan < gEnd && scan - gStart <= 12 && !isConnectedCrossJunction(scan)) scan++;
          if (scan < gEnd && scan - gStart <= 12) gStart = scan;
          while (gStart < gEnd && isJunctionGlobal(gStart)) gStart++;
        }
        if (hitCoastEnd) {
          let scan = gEnd - 1;
          while (scan >= gStart && gEnd - 1 - scan <= 12 && !isConnectedCrossJunction(scan)) scan--;
          if (scan >= gStart && gEnd - 1 - scan <= 12) gEnd = scan + 1;
          while (gEnd > gStart && isJunctionGlobal(gEnd - 1)) gEnd--;
        }

        if (gEnd - gStart < STATION_HALF * 2 + 4) return;

        // Build planet-wide station list along [gStart, gEnd] so every street agrees on terminal turnback points.
        const minSC = gStart + STATION_HALF + 0.8;
        const maxSC = gEnd - STATION_HALF - 0.8;
        const pList = stationCentres(gStart, gEnd - gStart, SPACING[axis], STATION_AT[axis], STATION_HALF)
          .map((c) => gStart + c)
          .filter((gc) => gc >= minSC && gc <= maxSC);

        // Start terminal station
        let startTerm = Math.min(maxSC, gStart + STATION_HALF + 0.8);
        while (startTerm + 1 <= maxSC && crossesPerpGlobal(startTerm)) startTerm += 1;
        const nearStart = pList.find((gc) => Math.abs(gc - startTerm) < STATION_HALF * 2.2);
        if (!nearStart && !crossesPerpGlobal(startTerm)) pList.push(startTerm);

        // End terminal station
        let endTerm = Math.max(minSC, gEnd - STATION_HALF - 0.8);
        while (endTerm - 1 >= minSC && crossesPerpGlobal(endTerm)) endTerm -= 1;
        const nearEnd = pList.find((gc) => Math.abs(gc - endTerm) < STATION_HALF * 2.2);
        if (!nearEnd && !crossesPerpGlobal(endTerm)) pList.push(endTerm);

        pList.sort((a, b) => a - b);
        if (!pList.length) return;

        // Nudge terminal stations slightly inland if their 0.8-tile bumper tip would barely poke (< 3 tiles) across a street seam.
        const spanUnit = ns ? rows : W;
        let tipStart = Math.max(gStart, pList[0] - STATION_HALF - 0.8);
        const startRem = mod(tipStart, spanUnit);
        if (startRem > spanUnit - 3.0 && pList.length >= 2 && pList[1] - pList[0] > STATION_HALF * 2 + 4) {
          const shift = spanUnit - startRem + 0.2;
          if (!crossesPerpGlobal(pList[0] + shift)) pList[0] += shift;
          tipStart = Math.max(gStart, pList[0] - STATION_HALF - 0.8);
        }
        let tipEnd = Math.min(gEnd, pList.at(-1) + STATION_HALF + 0.8);
        const endRem = mod(tipEnd, spanUnit);
        if (
          endRem > 0 &&
          endRem < 3.0 &&
          pList.length >= 2 &&
          pList.at(-1) - pList.at(-2) > STATION_HALF * 2 + 4
        ) {
          const shift = endRem + 0.2;
          if (!crossesPerpGlobal(pList.at(-1) - shift)) pList[pList.length - 1] -= shift;
          tipEnd = Math.min(gEnd, pList.at(-1) + STATION_HALF + 0.8);
        }

        gStart = tipStart;
        gEnd = tipEnd;

        fromK = Math.max(0, gStart - first);
        toK = Math.min(length, gEnd - first);
        if (hasCoastalTiles) {
          fromK = Math.max(fromK, bestStart);
          toK = Math.min(toK, bestEnd);
        }
        if (toK - fromK < 1.5) return;

        terminatesStart = gStart >= first - 1e-6 && gStart <= first + length + 1e-6;
        terminatesEnd = gEnd >= first - 1e-6 && gEnd <= first + length + 1e-6;
        isShuttle = true;
        planetStations = pList;

        if (pList.length >= 2) {
          const gap0 = pList[1] - pList[0] - STATION_HALF * 2;
          if (gap0 > 1.0) {
            const swLen = Math.min(3.4, Math.max(1.0, (gap0 - 0.4) / 2));
            const s0 = pList[0] + STATION_HALF + 0.2 - first;
            startCrossover = [s0, s0 + swLen];
          }
          const gap1 = pList.at(-1) - pList.at(-2) - STATION_HALF * 2;
          if (gap1 > 1.0) {
            const swLen = Math.min(3.4, Math.max(1.0, (gap1 - 0.4) / 2));
            const s1 = pList.at(-1) - STATION_HALF - 0.2 - first;
            endCrossover = [s1 - swLen, s1];
          }
        }

        stations = pList
          .map((gc, idx) => ({
            centre: gc - first,
            ...(idx === 0 ? { terminal: true, terminalEnd: 'start' } : {}),
            ...(idx === pList.length - 1 ? { terminal: true, terminalEnd: idx === 0 ? 'start' : 'end' } : {}),
          }))
          .filter((s) => s.centre + STATION_HALF > fromK && s.centre - STATION_HALF < toK);
      }
    } else {
      // Standalone non-planet map fallback
      const neighbourStartOcean = ns ? isOceanStreet(0, -1) : isOceanStreet(-1, 0);
      const neighbourEndOcean = ns ? isOceanStreet(0, 1) : isOceanStreet(1, 0);
      terminatesStart = fromK > 0 || (hasCoastalTiles && neighbourStartOcean);
      terminatesEnd = toK < length || (hasCoastalTiles && neighbourEndOcean);
      const isJunctionAt = (k) => isJunctionGlobal(first + k);

      if (terminatesStart) {
        if (fromK === 0 && neighbourStartOcean) fromK = Math.min(toK, 2);
        while (fromK < toK && isJunctionAt(fromK)) fromK++;
      }
      if (terminatesEnd) {
        if (toK === length && neighbourEndOcean) toK = Math.max(fromK, length - 2);
        while (toK > fromK && isJunctionAt(toK - 1)) toK--;
      }
      if ((terminatesStart || terminatesEnd) && toK - fromK < STATION_HALF * 2 + 2) return;

      const minStationC = terminatesStart ? fromK + STATION_HALF + 0.2 : fromK - 0.5;
      const maxStationC = terminatesEnd ? toK - STATION_HALF - 0.2 : toK + 0.5;
      stations = stationCentres(first, length, SPACING[axis], STATION_AT[axis], STATION_HALF)
        .filter((centre) => centre >= minStationC && centre <= maxStationC)
        .map((centre) => ({ centre }));

      if (terminatesEnd && toK - fromK >= STATION_HALF * 2 + 1) {
        let termCentre = Math.max(fromK + STATION_HALF + 0.5, toK - STATION_HALF - 0.5);
        while (termCentre - 1 >= fromK + STATION_HALF + 0.5 && crossesPerpGlobal(first + termCentre)) {
          termCentre -= 1;
        }
        const near = stations.find((s) => Math.abs(s.centre - termCentre) < STATION_HALF * 2.1);
        if (near) {
          near.terminal = true;
          near.terminalEnd = 'end';
        } else if (!crossesPerpGlobal(first + termCentre)) {
          stations.push({ centre: termCentre, terminal: true, terminalEnd: 'end' });
        }
      }
      if (terminatesStart && toK - fromK >= STATION_HALF * 2 + 1) {
        let termCentre = Math.min(toK - STATION_HALF - 0.5, fromK + STATION_HALF + 0.5);
        while (termCentre + 1 <= toK - STATION_HALF - 0.5 && crossesPerpGlobal(first + termCentre)) {
          termCentre += 1;
        }
        const near = stations.find((s) => Math.abs(s.centre - termCentre) < STATION_HALF * 2.1);
        if (near) {
          near.terminal = true;
          near.terminalEnd = near.terminalEnd || 'start';
        } else if (!crossesPerpGlobal(first + termCentre)) {
          stations.push({ centre: termCentre, terminal: true, terminalEnd: 'start' });
        }
      }
      stations.sort((a, b) => a.centre - b.centre);
      if ((terminatesStart || terminatesEnd) && stations.length) {
        isShuttle = true;
        planetStations = stations.map((s) => first + s.centre);
      }
    }

    // Attach ground-to-station building wings on adjacent dry non-road block tiles for every station.
    for (const s of stations) {
      const pFrom = Math.max(0, fromK, s.centre - STATION_HALF);
      const pTo = Math.min(length, toK, s.centre + STATION_HALF);
      const k0 = Math.max(0, Math.floor(pFrom + 0.15));
      const k1 = Math.min(length, Math.ceil(pTo - 0.15));
      s.wings = [];
      if (k1 - k0 < 2) continue;
      for (const side of [-1, 1]) {
        const adj = side < 0 ? road - 1 : road + width;
        if (adj < 0 || adj >= (ns ? W : rows)) continue;
        const canUse = (col, k) => {
          const tx = ns ? col : k;
          const ty = ns ? k : col;
          const cell = cellAt(tx, ty);
          if (!cell || cell.n === NAMES.road || cell.n === NAMES.water) return false;
          return roadKind(frame.gx0 + tx, frame.gy0 + ty) === null;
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
        s.wings.push({ side, adj, depth, from: wBest0, to: wBest1, tiles });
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
      colour: LINE_COLOURS[hs(`${frame.base}:sky:${axis}:${index}`) % LINE_COLOURS.length],
      name: `${kind === 'monorail' ? 'Monorail' : 'Skytrain'} ${mod(index, 100)}`,
      phase: hs(`${frame.base}:skytable:${axis}:${index}`) % SUBWAY_PERIOD,
      spacing: SPACING[axis],
      stationAt: STATION_AT[axis],
      trainLen: ELEVATED_TRAIN_LEN,
      stations,
    };
    line.pylons = pylonSpots(line, frame).filter((k) => k >= fromK && k < toK);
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
        const c0 = elevatedTrackPose(line, swDir, ca0).across;
        const c1 = elevatedTrackPose(line, swDir, ca1).across;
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
      put(at, leftCol, 0, PYLON, ground + lv.head, PYLON, 'concrete');
      put(at, rightCol, 0, PYLON, ground + lv.head, PYLON, 'concrete');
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
        const { side, depth, from, to, tiles } = wing;
        const wLen = to - from;
        const wMid = (from + to) / 2;
        const pickTile = tiles[Math.floor(tiles.length / 2)];
        const tile = pickTile ? { x: pickTile.x, y: pickTile.y } : null;
        const roadEdge = side < 0 ? line.road : line.road + line.width;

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
