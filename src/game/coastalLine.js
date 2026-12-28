// Shared by the rail lines along roads (game/elevated.js monorail and suspended line, game/subway.js): where a
// line runs in a street when its road meets the coast, planet-wide station centres, and the crossover a train
// takes to turn back at a terminal. No DOM; nothing here is saved.
import {
  gen,
  W,
  NAMES,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  roadStart,
  roadWidth,
  cityBase,
  cellRow,
  rowCount,
  topRow,
  groundTop,
  groundEnd,
} from './world.js';
import { roadKind } from './roads.js';
import { seaField, isPlanetSeaWater } from './streetLook.js';
import { planetType, tintPlanet } from './planetTypes.js';
import { airportAt } from './airports.js';
import { portAt } from './ports.js';

const mod = (v, n) => ((v % n) + n) % n;
const RISING = new Set([NAMES.mtn]); // where the ground rises (mountains.js): no lines run there

// The track a train runs on: like the roads above, trains keep right (north-south: southbound in the west lane;
// east-west: eastbound in the south lane). Returns the track's centre across the line.
export const trackAt = (line, dir) => {
  const centre = line.road + line.width / 2; // under (or over) the road's two middle lanes
  return line.axis === 'ns' ? centre + (dir > 0 ? -0.5 : 0.5) : centre + (dir > 0 ? 0.5 : -0.5);
};

// The planet map and its sea, for lines that follow the coast (cached per planet).
const planetSeaCache = new Map();
export function getPlanetSea(base, wrap) {
  if (!base || !wrap) return null;
  if (planetSeaCache.has(base)) return planetSeaCache.get(base);
  const realmBase = base.replace(/@[^/:]+/g, '');
  const planetG = tintPlanet(gen(1, base), planetType(realmBase));
  const sea = seaField(planetG, wrap, topRow(base));
  const entry = { planetG, sea };
  planetSeaCache.set(base, entry);
  return entry;
}

// The station centres (local along-coordinates) of stations `every` tiles apart from planet-wide `at`, whose
// `half`-length box reaches into a line of `length` starting at planet `first`. Elevated lines use it too.
export function stationCentres(first, length, every, at, half) {
  const centres = [];
  for (let g = first - half - every; g <= first + length + half + every; g++)
    if (mod(g - at, every) === 0) {
      const centre = g - first;
      if (centre + half > 0 && centre - half < length) centres.push(centre);
    }
  return centres;
}

// Continuous lateral track position and subtle yaw angle for a train car at local `along`, smoothly gliding
// across the 3D concrete crossover switch beam when a train reverses direction out of a coastal terminal station.
export function trackPose(line, dir, along) {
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

// What a street's lines need to know about the sea round it: the planet map and sea field, whether the planet
// tile next door is ocean, and whether this map was dressed with its coast at all.
export function streetSea(g, frame) {
  const pSea = getPlanetSea(frame.base, frame.wrap);
  const planetG = pSea?.planetG ?? null;
  const px = Math.floor(frame.gx0 / W);
  const py = cellRow(frame.base, frame.gy0);
  const isOceanStreet = (ox, oy) => {
    if (!planetG) return false;
    const ny = py + oy;
    if (ny < 0 || ny >= rowCount(frame.base)) return true;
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
  return { pSea, planetG, rawOceanTest, hasCoastalTiles, isOceanStreet };
}

// Plans where a rail line along one road runs in this street, the same way for the monorail, the suspended
// line and the subway. On a planet the line follows the longest dry stretch of its road planet-wide: where the
// road reaches the coast it stops at a terminal station a little inland (after the last cross-road that still
// leads somewhere dry), with a crossover before each terminal, and trains shuttle out and back between the two
// ends. Every street works this out from planet-wide coordinates, so neighbours agree. Maps with no planet fall
// back to the street's own coast. Returns null when no line fits.
// `crossesPerp(gAlong)`: whether a station centred there would meet a crossing line (the caller's rule).
export function planLineSpan(ctx) {
  const { g, rows, frame, axis, road, start, width, index, first, length } = ctx;
  const { pSea, planetG, rawOceanTest, hasCoastalTiles, isOceanStreet } = ctx;
  const { spacing, stationAt, half, crossesPerp, airports, ports } = ctx;
  const ns = axis === 'ns';
  const cellAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= rows ? null : g[y * W + x]);
  const isSeaWaterCell = (c) => Boolean(c && c.n === NAMES.water && c.label && c.label !== 'canal');

  const risingAt = (tx, ty) => {
    if (!planetG || !frame.wrap) return false;
    const [gx, gy] = [frame.gx0 + tx, frame.gy0 + ty];
    const py = cellRow(frame.base, gy);
    return (
      py >= 0 && py < rowCount(frame.base) && RISING.has(planetG[py * W + mod(Math.floor(gx / W), W)]?.n)
    );
  };
  const isViaductTile = (k) => {
    for (let off = 0; off < width; off++) {
      const tx = ns ? road + off : k;
      const ty = ns ? k : road + off;
      if (tx < 0 || tx >= W || ty < 0 || ty >= rows) continue;
      const cell = cellAt(tx, ty);
      if (!cell || cell.n !== NAMES.road || risingAt(tx, ty)) return false;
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
  const noLocalRoad = bestEnd <= bestStart;
  if (noLocalRoad && (!pSea || !frame.wrap || rawOceanTest)) return null;

  const isJunctionGlobal = (gAlong) =>
    (ns ? roadKind(start, gAlong, cityBase(frame)) : roadKind(gAlong, start, cityBase(frame)))?.dir ===
    'junction';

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
    const [minNs, maxNs] = [groundTop(frame.base), groundEnd(frame.base)];
    const isSeaPoint = (gx, gy) => {
      if (gy < minNs || gy >= maxNs) return true;
      const tpx = mod(Math.floor(gx / W), W);
      const tpy = cellRow(frame.base, gy);
      // a line ends at a mountain's foot as at a coast: the ground rises there (mountains.js); and at an airport's fence
      if (RISING.has(planetG[tpy * W + tpx]?.n)) return true;
      if (airports && airportAt(frame.base, gx, gy)) return true;
      if (ports && portAt(frame.base, gx, gy)) return true;
      return isPlanetSeaWater(sea, gx, gy, frame);
    };
    const isClearTile = (gx, gy) =>
      !isSeaPoint(gx, gy) &&
      !isSeaPoint(gx + 1, gy) &&
      !isSeaPoint(gx - 1, gy) &&
      !isSeaPoint(gx, gy + 1) &&
      !isSeaPoint(gx, gy - 1);

    const isPlanetViaductDry = (gAlong) => {
      if (ns && (gAlong < minNs || gAlong >= maxNs)) return false;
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

    const seedG = first + Math.floor(noLocalRoad ? length / 2 : (bestStart + bestEnd) / 2);
    let gStart = first + bestStart;
    let gEnd = first + bestEnd;
    // The planet-wide plan is the line: beams, stations and trains all follow it, also over a beach or a trimmed road
    // where this street's own road has gone, so no train ever runs past the end of its beams.
    if (noLocalRoad && !isPlanetViaductDry(seedG)) return null;
    if (isPlanetViaductDry(seedG)) {
      const minLim = ns ? minNs : seedG - frame.wrap;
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
      stations = stationCentres(first, length, spacing, stationAt, half).map((centre) => ({ centre }));
    } else {
      const hitCoastStart = ns ? gStart > minNs || isSeaPoint(start, minNs) : true;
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

      if (gEnd - gStart < half * 2 + 4) return null;

      // Build planet-wide station list along [gStart, gEnd] so every street agrees on terminal turnback points.
      const minSC = gStart + half + 0.8;
      const maxSC = gEnd - half - 0.8;
      const pList = stationCentres(gStart, gEnd - gStart, spacing, stationAt, half)
        .map((c) => gStart + c)
        .filter((gc) => gc >= minSC && gc <= maxSC);

      // Start terminal station
      let startTerm = Math.min(maxSC, gStart + half + 0.8);
      while (startTerm + 1 <= maxSC && crossesPerp(startTerm)) startTerm += 1;
      const nearStart = pList.find((gc) => Math.abs(gc - startTerm) < half * 2.2);
      if (!nearStart && !crossesPerp(startTerm)) pList.push(startTerm);

      // End terminal station
      let endTerm = Math.max(minSC, gEnd - half - 0.8);
      while (endTerm - 1 >= minSC && crossesPerp(endTerm)) endTerm -= 1;
      const nearEnd = pList.find((gc) => Math.abs(gc - endTerm) < half * 2.2);
      if (!nearEnd && !crossesPerp(endTerm)) pList.push(endTerm);

      pList.sort((a, b) => a - b);
      if (!pList.length) return null;

      // Nudge terminal stations slightly inland if their 0.8-tile bumper tip would barely poke (< 3 tiles) across a street seam.
      const spanUnit = ns ? rows : W;
      let tipStart = Math.max(gStart, pList[0] - half - 0.8);
      const startRem = mod(tipStart, spanUnit);
      if (startRem > spanUnit - 3.0 && pList.length >= 2 && pList[1] - pList[0] > half * 2 + 4) {
        const shift = spanUnit - startRem + 0.2;
        if (!crossesPerp(pList[0] + shift)) pList[0] += shift;
        tipStart = Math.max(gStart, pList[0] - half - 0.8);
      }
      let tipEnd = Math.min(gEnd, pList.at(-1) + half + 0.8);
      const endRem = mod(tipEnd, spanUnit);
      if (endRem > 0 && endRem < 3.0 && pList.length >= 2 && pList.at(-1) - pList.at(-2) > half * 2 + 4) {
        const shift = endRem + 0.2;
        if (!crossesPerp(pList.at(-1) - shift)) pList[pList.length - 1] -= shift;
        tipEnd = Math.min(gEnd, pList.at(-1) + half + 0.8);
      }

      gStart = tipStart;
      gEnd = tipEnd;

      fromK = Math.max(0, gStart - first);
      toK = Math.min(length, gEnd - first);
      if (toK - fromK < 1.5) return null;

      terminatesStart = gStart >= first - 1e-6 && gStart <= first + length + 1e-6;
      terminatesEnd = gEnd >= first - 1e-6 && gEnd <= first + length + 1e-6;
      isShuttle = true;
      planetStations = pList;

      if (pList.length >= 2) {
        const gap0 = pList[1] - pList[0] - half * 2;
        if (gap0 > 1.0) {
          const swLen = Math.min(3.4, Math.max(1.0, (gap0 - 0.4) / 2));
          const s0 = pList[0] + half + 0.2 - first;
          startCrossover = [s0, s0 + swLen];
        }
        const gap1 = pList.at(-1) - pList.at(-2) - half * 2;
        if (gap1 > 1.0) {
          const swLen = Math.min(3.4, Math.max(1.0, (gap1 - 0.4) / 2));
          const s1 = pList.at(-1) - half - 0.2 - first;
          endCrossover = [s1 - swLen, s1];
        }
      }

      stations = pList
        .map((gc, idx) => ({
          centre: gc - first,
          ...(idx === 0 ? { terminal: true, terminalEnd: 'start' } : {}),
          ...(idx === pList.length - 1 ? { terminal: true, terminalEnd: idx === 0 ? 'start' : 'end' } : {}),
        }))
        .filter((s) => s.centre + half > fromK && s.centre - half < toK);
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
    if ((terminatesStart || terminatesEnd) && toK - fromK < half * 2 + 2) return null;

    const minStationC = terminatesStart ? fromK + half + 0.2 : fromK - 0.5;
    const maxStationC = terminatesEnd ? toK - half - 0.2 : toK + 0.5;
    stations = stationCentres(first, length, spacing, stationAt, half)
      .filter((centre) => centre >= minStationC && centre <= maxStationC)
      .map((centre) => ({ centre }));

    if (terminatesEnd && toK - fromK >= half * 2 + 1) {
      let termCentre = Math.max(fromK + half + 0.5, toK - half - 0.5);
      while (termCentre - 1 >= fromK + half + 0.5 && crossesPerp(first + termCentre)) {
        termCentre -= 1;
      }
      const near = stations.find((s) => Math.abs(s.centre - termCentre) < half * 2.1);
      if (near) {
        near.terminal = true;
        near.terminalEnd = 'end';
      } else if (!crossesPerp(first + termCentre)) {
        stations.push({ centre: termCentre, terminal: true, terminalEnd: 'end' });
      }
    }
    if (terminatesStart && toK - fromK >= half * 2 + 1) {
      let termCentre = Math.min(toK - half - 0.5, fromK + half + 0.5);
      while (termCentre + 1 <= toK - half - 0.5 && crossesPerp(first + termCentre)) {
        termCentre += 1;
      }
      const near = stations.find((s) => Math.abs(s.centre - termCentre) < half * 2.1);
      if (near) {
        near.terminal = true;
        near.terminalEnd = near.terminalEnd || 'start';
      } else if (!crossesPerp(first + termCentre)) {
        stations.push({ centre: termCentre, terminal: true, terminalEnd: 'start' });
      }
    }
    stations.sort((a, b) => a.centre - b.centre);
    if ((terminatesStart || terminatesEnd) && stations.length) {
      isShuttle = true;
      planetStations = stations.map((s) => first + s.centre);
    }
  }
  return {
    fromK,
    toK,
    terminatesStart,
    terminatesEnd,
    isShuttle,
    planetStations,
    startCrossover,
    endCrossover,
    stations,
  };
}
