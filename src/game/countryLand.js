// The winding roads (countryRoads.js) laid on a street cell's ground, and which of them an airport or a port has cut: such a road is gone from
// one junction to the other, never a stump at a fence. The ground under them stays lawn; the asphalt is drawn along the curve (roads.js).
import {
  H,
  NAMES,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  W,
  armsAt,
  isWindow,
  roadFloor,
  streetFrame,
  wildLayout,
  windingAt,
  windingRoads,
} from './world.js';
import { SQUARE } from './roadPlan.js';
import { PLANET_W, airportAt, hasAirports } from './airports.js';
import { hasPorts, portAt } from './ports.js';

export const COUNTRY_ROAD = 'country road';
// Tiles past the road's edge with nothing on them, and with no tree whose crown would hang over it.
const VERGE = { bare: 1, treeless: 2 };
const OFF_FENCE = 3; // tiles
const mod = (v, n) => ((v % n) + n) % n;

const cutRoads = new Map(); // a window → the ids of its winding roads known to be cut (true) or not
// Whether winding road `road` (world.js windingRoads) is cut on a planet of civilization `civ`.
export function isCut(base, civ, road) {
  const fences = [hasAirports(civ) && airportAt, hasPorts(civ) && portAt].filter(Boolean);
  const id = `${fences.length}|${base}`;
  if (!cutRoads.has(id)) cutRoads.set(id, new Map());
  const known = cutRoads.get(id);
  if (!known.has(road.id)) {
    const [i, j] = road.square;
    const all = windingRoads(base, ...squareCorner(road), 0, 0).filter(
      (o) => o.square[0] === i && o.square[1] === j,
    );
    for (const [id, cut] of cutsAmong(base, all, fences)) known.set(id, cut);
  }
  return known.get(road.id);
}
const squareCorner = ({ points }) => points[0].map(Math.floor);
function cutsAmong(base, roads, fences) {
  const isFenced = (gx, gy) =>
    fences.some((at) =>
      [-OFF_FENCE, OFF_FENCE].some((dx) =>
        [-OFF_FENCE, OFF_FENCE].some((dy) =>
          at(base, mod(Math.floor(gx + dx), PLANET_W), Math.floor(gy + dy)),
        ),
      ),
    );
  const cut = new Map(roads.map((r) => [r.id, r.points.some(([x, y], k) => k % 4 === 0 && isFenced(x, y))]));
  // a junction in the square that is left with one road is none: that road goes too
  const armsLeft = (square, { x, y }) => {
    const arms = Object.values(armsAt(base, square[0] * SQUARE + x, square[1] * SQUARE + y)).filter(
      Boolean,
    ).length;
    return (
      arms -
      roads.reduce((n, r) => n + (cut.get(r.id) ? r.ends.filter((e) => e.x === x && e.y === y).length : 0), 0)
    );
  };
  const isInner = ({ x, y }) => x % SQUARE !== 0 && y % SQUARE !== 0;
  for (let more = true; more;) {
    more = false;
    for (const r of roads)
      if (!cut.get(r.id) && r.ends.some((e) => isInner(e) && armsLeft(r.square, e) < 2)) {
        cut.set(r.id, true);
        more = true;
      }
  }
  return cut;
}

// A cell's map with its winding roads: their tiles are road that looks like the lawn under it, those beside them bare verge.
export function layCountryRoads(g, seed, look, civ) {
  const frame = streetFrame(seed);
  if (!isWindow(frame.base)) return g;
  const near = new Map(
    windingRoads(frame.base, frame.gx0 - 1, frame.gy0 - 1, W + 2, H + 2).map((r) => [
      `${r.square}:${r.k}`,
      r,
    ]),
  );
  if (!near.size) return g;
  return g.map((cell, i) => {
    const [gx, gy] = [frame.gx0 + (i % W), frame.gy0 + Math.floor(i / W)];
    const by = windingAt(frame.base, gx, gy);
    const past = by ? by.far - by.width / 2 : Infinity;
    if (past > VERGE.treeless) return cell;
    const square = [roadFloor(gx, ROAD_EVERY_X), roadFloor(gy, ROAD_EVERY_Y)].map((r) =>
      Math.floor(r / SQUARE),
    );
    const lawn = { c: look.park[i % look.park.length] };
    if (isCut(frame.base, civ, near.get(`${square}:${by.k}`))) {
      if (!cell.winding) return cell;
      const isOpen = wildLayout(frame, gx, gy) !== 'bld';
      return { n: NAMES.grass, ...lawn, ...(isOpen && { noTree: true }) };
    }
    if (cell.winding) return { ...cell, ...lawn, tex: NAMES.grass, label: COUNTRY_ROAD, endsRoad: true };
    if (cell.n !== NAMES.grass) return cell;
    return {
      ...cell,
      noTree: true,
      ...(past <= VERGE.bare && { noPlant: true, noFeature: true, label: 'verge' }),
    };
  });
}
