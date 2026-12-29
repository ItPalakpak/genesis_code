// How many lanes an elevated highway has along its way (ROAD-LANES.md, phase 3), on real land: 2 each way in the country, 3 in towns, 4,
// 5 and 6 further into a city, as the main road below would like to be (world.js). A street's edge has a number of lanes, and from
// one edge to the next it changes by one each way at most, over LANE_TAPER tiles in the middle of the street: so no taper ever crosses
// an edge. All of it follows from the planet's own places within a few streets, so every street agrees.
// No Three.js, tested.
import { W, H, lanesWanted } from './world.js';
import { LANES, MAIN_HALF } from './interchange.js';

export const LANE_TAPER = 8; // tiles over which the deck gains or loses a lane each way
const PLAIN = 2; // lanes each way where nothing asks for more
const MOST = LANES.length;

// The lanes of the highway on `axis` along `line` (its middle), in planet-wide tiles. `isPlain(from, to)`: whether something on that
// stretch needs a plain deck (an interchange, the highway's end).
export function deckLanes({ axis, line, base, isPlain }) {
  const ns = axis === 'ns';
  const len = ns ? H : W; // a street's length along the highway
  const wants = new Map();
  const wantedIn = (street) => {
    if (!wants.has(street)) {
      const [from, middle] = [street * len, (street + 0.5) * len];
      const place = ns ? [line, middle] : [middle, line];
      wants.set(street, isPlain(from, from + len) ? PLAIN : lanesWanted(base, ...place));
    }
    return wants.get(street);
  };
  // each way at the edge where `street` begins: what the streets on either side want, or a lane more for each street further off
  const edges = new Map();
  const atEdge = (street) => {
    if (!edges.has(street)) {
      let least = MOST;
      for (let far = 0; far < MOST - PLAIN; far++)
        least = Math.min(least, wantedIn(street + far) + far, wantedIn(street - 1 - far) + far);
      edges.set(street, least);
    }
    return edges.get(street);
  };
  const taperIn = (street) => (street + 0.5) * len - LANE_TAPER / 2; // where the taper of a street begins, if it has one

  // Where the lanes past the plain two run over [from, to], and a street or more past it, as [[a, b]], tapers included. The first is
  // the third lane; one that lies inside another is the next lane out.
  const spansIn = (from, to) => {
    const [first, last] = [Math.floor(from / len) - 1, Math.floor(to / len) + 2];
    const spans = [];
    for (let lane = PLAIN; lane < MOST; lane++) {
      let start = atEdge(first) > lane ? first * len : null;
      for (let street = first; street < last; street++) {
        const [here, next] = [atEdge(street) > lane, atEdge(street + 1) > lane];
        if (next && !here) start = taperIn(street);
        if (!here || next) continue;
        spans.push([start, taperIn(street) + LANE_TAPER]);
        start = null;
      }
      if (start !== null) spans.push([start, last * len]);
    }
    return spans;
  };
  // The most and the least lanes each way anywhere on [from, to]; on a taper there are both the fewer and the more.
  const range = (from, to) => {
    const seen = [];
    for (let street = Math.floor(from / len); street * len < to; street++) {
      if (from < taperIn(street) + LANE_TAPER) seen.push(atEdge(street));
      if (to > taperIn(street)) seen.push(atEdge(street + 1));
    }
    return { most: Math.max(...seen), least: Math.min(...seen) };
  };
  const halfAt = (along) => deckHalfAt(spansIn(along, along), along);
  return { spansIn, range, halfAt };
}

// Which lane each span is, counted from the middle of the highway (2 = the third): the spans it lies inside are lanes further in.
export const laneOf = (spans, i) =>
  PLAIN +
  spans.filter(([a, b], j) => {
    const [from, to] = spans[i];
    return j !== i && a <= from && b >= to && (a < from || b > to || j < i);
  }).length;

// How far the deck reaches from its middle line with `lanes` each way.
export const deckHalf = (lanes) => (lanes <= PLAIN ? MAIN_HALF.plain : MAIN_HALF.zone + lanes - 3);

// The same at a place `along` it, from its spans: each adds a lane, less over its taper.
export function deckHalfAt(spans, along) {
  let more = 0;
  for (const [a, b] of spans)
    more += Math.max(0, Math.min(1, (along - a) / LANE_TAPER, (b - along) / LANE_TAPER));
  const whole = Math.floor(more);
  const half = deckHalf(PLAIN + whole);
  return more === whole ? half : half + (deckHalf(PLAIN + whole + 1) - half) * (more - whole);
}
