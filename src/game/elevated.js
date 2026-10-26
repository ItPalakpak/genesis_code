// Elevated railways over side streets of Type I and higher cities, kept out of the highway interchanges: a monorail
// riding on twin beams above two north-south roads in every eight, and a suspended train hanging under twin beams
// above one east-west road in every six (none of them a subway's road). Slim pylons stand on the road's centre line, between the lanes,
// never in a junction or on a zebra crossing; everything else is high enough to clear trucks, lamps and lights.
// Stations are covered platforms over the road on both sides, carried by wide cross-heads on their pylons.
// Trains keep the same kind of planet-wide timetable as the subway (game/subway.js trainsAt), so neighbouring
// streets see the same trains. Units as in subway.js: tiles along the street, blocks up from the bottom of the
// ground (the street's surface is `ground`). Nothing here is saved.
import {
  hs,
  W,
  NAMES,
  streetFrame,
  roadLane,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  MAIN_WIDTH,
  roadIndexOf,
  roadWidth,
} from './world.js';
import { roadKind } from './roads.js';
import { stationCentres, LINE_COLOURS, SUBWAY_PERIOD } from './subway.js';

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

// Which roads carry an elevated line: side streets the subway leaves out, far enough from the highways that the
// lines never run through an interchange (its land reaches about 3 roads from the crossing): north-south roads
// 3 and 5 past a highway's (every 8th), and east-west roads halfway between two highways (every 6th).
const kindFor = (axis, start) => {
  const index = roadIndexOf(start, axis === 'ns' ? ROAD_EVERY_X : ROAD_EVERY_Y);
  if (axis === 'ns') return [3, 5].includes(mod(index, 8)) ? 'monorail' : null;
  return mod(index, 6) === 3 ? 'hanging' : null;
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

export function elevatedLines(g, seed, civ) {
  if (civ === null || civ === undefined || civ < ELEVATED_FROM || isTrail(g)) return [];
  const rows = g.length / W;
  const frame = streetFrame(seed);
  const lines = [];
  const add = (axis, road, first, across, length) => {
    const start = across + road;
    const kind = kindFor(axis, start);
    if (!kind) return;
    const index = roadIndexOf(start, axis === 'ns' ? ROAD_EVERY_X : ROAD_EVERY_Y);
    const line = {
      axis,
      kind,
      road,
      width: roadWidth(index),
      first,
      length,
      colour: LINE_COLOURS[hs(`${frame.base}:sky:${axis}:${index}`) % LINE_COLOURS.length],
      name: `${kind === 'monorail' ? 'Monorail' : 'Skytrain'} ${mod(index, 100)}`,
      phase: hs(`${frame.base}:skytable:${axis}:${index}`) % SUBWAY_PERIOD,
      spacing: SPACING[axis],
      stationAt: STATION_AT[axis],
      trainLen: ELEVATED_TRAIN_LEN,
      stations: stationCentres(first, length, SPACING[axis], STATION_AT[axis], STATION_HALF).map(
        (centre) => ({
          centre,
        }),
      ),
    };
    line.pylons = pylonSpots(line, frame);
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
};

const stationOf = (line, along) => line.stations.find((s) => Math.abs(along - s.centre) < STATION_HALF);

// Pylons, cross-heads, twin beams and stations as boxes { x, y, z, w, h, d, kind, c } (as subwayBoxes).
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
    for (const dir of [-1, 1])
      put(line.length / 2, centre + dir * TRACK_OFF, ground + lv.beam, line.length, lv.beamH, BEAM_W, 'beam');
    const decks = [
      [line.road - PLATFORM.out, line.road + PLATFORM.in],
      [line.road + line.width - PLATFORM.in, line.road + line.width + PLATFORM.out],
    ];
    for (const k of line.pylons) {
      const at = k + 0.5;
      put(at, centre, 0, PYLON, ground + lv.head, PYLON, 'concrete');
      put(at, centre, ground + lv.head - 0.15, 0.3, 0.15, 2 * TRACK_OFF + BEAM_W + 0.1, 'concrete');
      if (stationOf(line, at)) {
        // a second, wider cross-head under the platforms
        const top = lv.floor - PLATFORM.deck;
        put(at, centre, ground + top - 0.15, 0.3, 0.15, line.width + 2 * PLATFORM.out, 'concrete');
      }
    }
    for (const s of line.stations) {
      const from = Math.max(0, s.centre - STATION_HALF),
        to = Math.min(line.length, s.centre + STATION_HALF);
      if (to <= from) continue;
      const mid = (from + to) / 2,
        len = to - from;
      for (const [a, b] of decks) {
        const across = (a + b) / 2,
          width = b - a;
        const outer = a < line.road ? a + 0.03 : b - 0.03;
        put(mid, across, ground + lv.floor - PLATFORM.deck, len, PLATFORM.deck, width, 'deck');
        put(mid, outer, ground + lv.floor, len, PLATFORM.rail, 0.04, 'metal');
        put(mid, across, ground + lv.floor + PLATFORM.roof, len, 0.06, width + 0.1, 'roof');
        for (let k = Math.ceil(from); k < to; k += 2)
          put(k + 0.5, outer, ground + lv.floor, 0.05, PLATFORM.roof, 0.05, 'metal');
        put(mid, outer, ground + lv.floor + PLATFORM.roof - 0.25, Math.min(1.6, len), 0.2, 0.05, 'sign');
      }
    }
  }
  return boxes;
}

// A train's cars hang this far under (or ride this far over) its beam; the views draw them from these levels.
export const carBottom = (line) => LEVELS[line.kind].floor;
