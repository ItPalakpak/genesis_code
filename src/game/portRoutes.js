// Port highways (2026-12-30, Rex: sea ports and airports get roads of 8 to 10 lanes, one way in and the other out, joined to the
// highways round them). The first STATION_DEPTH tiles from the gate are the port's station (portStations.js), where traffic turns. Each airport and sea port of real land has one: a straight road of the grid from the port's gate inland to
// the first main road that carries an elevated highway, 12 tiles wide (ten lanes with an island between the two ways) where it
// starts in built-up land, 10 (eight lanes) in the country. world.js makes those stretches that wide and keeps them open and straight;
// the highway puts its access ramps at the crossing (highwayAccess.js), so whoever comes off the highway turns into the port road.
// Pure: only world.js and the planet's map, so airports.js and ports.js can plan their sites with it. Planet-wide tiles.
import {
  W,
  MAIN_EVERY,
  HIGHWAY_EVERY,
  SIDE_WIDTH,
  cityStreetAt,
  isInTown,
  landKindAt,
  roadFloor,
  roadPos,
} from './world.js';
import { STATION_DEPTH } from './portStations.js';

export const PORT_WIDTH = { town: 12, country: 10 }; // tiles: 10 and 8 lanes, and the island between the ways
export const PORT_HALF = PORT_WIDTH.town / 2; // the most a port road reaches either side of its middle line
const LONGEST = 720; // tiles from the gate to the highway's road at the most
const CLEAR = 9; // tiles of land kept either side of the road's middle line: the road itself and a lot's depth
const STEP = 4; // tiles between the places looked at along it
const STATION_CLEAR = 12; // tiles either side kept for the station at its start (portStations.js), the widest it gets
const AFTER_STATION = 12; // tiles at the least from the station to the highway's road: its crossing and the lanes up to it
const BUILDABLE = new Set(['sand', 'forest', 'hills']); // no sea, lake, mountains or ice under it
const TRAINS = { every: 16, at: 4 }; // east-west roads with a suspended railway over them (subway.js ELEVATED_AT)
const mod = (v, n) => ((v % n) + n) % n;
const OTHER = { x: 'y', y: 'x' };
const centreOf = (index, axis) => roadPos(index, axis) + SIDE_WIDTH / 2;

// Whether road `index` on `axis` ('x' a north-south road, 'y' an east-west one) may be a port road: a side road, as main roads
// keep their own widths (world.js mainWidth) and carry the highways and monorails, and none with a suspended railway over it (no
// access ramps cross those).
export const mayBePortRoad = (axis, index) =>
  mod(index, MAIN_EVERY) !== 0 && !(axis === 'y' && mod(index, TRAINS.every) === TRAINS.at);

// The port road along road `index` (axis) from the gate at planet-wide place `edge` along it, inland `way` (+1: to higher
// coordinates): { axis, index, way, edge, dest, from, to, width, end } or null where land, another port or length gets in the way.
// `dest` is the highway's road it meets, `from` … `to` the stretches (from crossing road m to m + 1) it is wide on, `end` the
// middle of the crossing with the highway's road. The land is the planet's own, past the window's edge too, so every window that sees
// the port agrees on it. `isOther(gx, gy)`: someone else's ground (another port or airport).
export function portRoute(base, { axis, index, edge, way, isOther = () => false }) {
  if (!mayBePortRoad(axis, index)) return null;
  const other = OTHER[axis];
  const every = other === 'y' ? HIGHWAY_EVERY.ew : HIGHWAY_EVERY.ns;
  let dest = roadFloor(edge, other) + (way > 0 ? 1 : 0);
  while (mod(dest, every) !== 0) dest += way;
  const end = centreOf(dest, other);
  const length = Math.abs(end - edge);
  if (length > LONGEST || length < STATION_DEPTH + AFTER_STATION) return null;
  const across = centreOf(index, axis);
  const at = (along, off) => (axis === 'x' ? [across + off, along] : [along, across + off]);
  const isLand = (gx, gy) => BUILDABLE.has(landKindAt(base, gx, gy));
  // the land all the way to the far side of the highway's road, and the road's own tiles off anyone else's ground
  const last = end + way * CLEAR;
  for (let along = edge + way; way * (last - along) >= 0; along += way * STEP) {
    const isStation = Math.abs(along - edge) <= STATION_DEPTH;
    const clear = isStation ? STATION_CLEAR : CLEAR;
    for (let off = -clear; off <= clear; off += clear / 2) {
      const [gx, gy] = at(along, off);
      if (!isLand(gx, gy)) return null;
      if ((isStation || Math.abs(off) <= PORT_HALF) && isOther(gx, gy)) return null;
    }
  }
  const [gx, gy] = at(edge + way * CLEAR, 0);
  const isBuiltUp = isInTown(base, Math.floor(gx), Math.floor(gy)) || cityStreetAt(base, gx, gy);
  const first = way > 0 ? roadFloor(edge, other) : roadFloor(edge - 1, other);
  const [from, to] = way > 0 ? [first, dest - 1] : [dest, first];
  return {
    axis,
    index,
    way,
    edge,
    dest,
    from,
    to,
    end,
    width: isBuiltUp ? PORT_WIDTH.town : PORT_WIDTH.country,
  };
}

// The first of the roads crossing the stretch [lo, hi) of the other axis (the gate's span along the port's front) that makes a
// port road, nearest `middle` first, with its whole width inside the span; null if none does.
export function bestPortRoute(base, { axis, lo, hi, middle, edge, way, isOther }) {
  const found = [];
  for (let index = roadFloor(lo, axis); roadPos(index, axis) < hi; index++) {
    const centre = centreOf(index, axis);
    if (centre - PORT_HALF < lo || centre + PORT_HALF > hi) continue;
    found.push({ index, off: Math.abs(centre - middle) });
  }
  found.sort((a, b) => a.off - b.off || a.index - b.index);
  for (const { index } of found) {
    const route = portRoute(base, { axis, index, edge, way, isOther });
    if (route) return route;
  }
  return null;
}

// Whether a port road runs over rectangle { gx, gy, w, h } (planet-wide tiles, the globe wrapping east-west); false without one.
export function crossesRoute(route, rect) {
  if (!route) return false;
  const middle = centreOf(route.index, route.axis);
  const [a0, a1] = [Math.min(route.edge, route.end), Math.max(route.edge, route.end)];
  const span = W * W;
  const overlaps = (half, a, b) => {
    const [c0, c1] = [middle - half, middle + half];
    const [x0, x1, y0, y1] = route.axis === 'x' ? [c0, c1, a, b] : [a, b, c0, c1];
    const overlapsX = mod(rect.gx - x0, span) < x1 - x0 || mod(x0 - rect.gx, span) < rect.w;
    return overlapsX && y0 < rect.gy + rect.h && rect.gy < y1;
  };
  // the road, and its station by the gate, wider
  const station = [route.edge, route.edge + route.way * STATION_DEPTH];
  return (
    overlaps(route.width / 2, a0, a1) || overlaps(STATION_CLEAR, Math.min(...station), Math.max(...station))
  );
}
