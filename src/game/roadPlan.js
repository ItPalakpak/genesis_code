// Which side roads are there between the main roads. The main roads cut the land into squares of SQUARE × SQUARE blocks;
// each is planned on its own, from the full grid: ways are taken out of it, whole from one junction to the next, so
// that nothing is ever left ending in a field or cut off. What stays bends where the grid did: a road may run on alone for a
// long way, turn (L), turn back (U) or shift over (S), and meets others at Ts and crossings. A few long ways are laid through
// every square first and stay: in the country they are all there is.
// Out of town each way that is left becomes one winding road between the same two junctions (countryRoads.js), wherever that finds room.
// Pure: world.js says where the towns are, which roads must stay and where there is no land for any.
import { hs, rng } from './world.js';

export const SQUARE = 8; // roads from one main road to the next (world.js MAIN_EVERY)
const LEFT = { town: 0.85, country: 0 }; // the share of its stretches that is left, about, besides the country roads
const COUNTRY_ROADS = { across: 0.85, down: 0.85, back: 0.45 }; // how likely a square has one of each (countryRoads)
const OFF_MAIN = 2; // roads from a main road to the nearest of those beside it: room to wind
const TRIES = 5; // ways looked at for each one taken out: the one with the most bends goes, so what stays runs on
const MOST_WITH = 8; // stretches that may go along with a way that finds no room for a curve
const FAILS = 60; // ways in a row that had to stay, after which the square is done

const NODES = SQUARE + 1; // junctions along one side, those with the main roads round it included
const nodeAt = (x, y) => y * NODES + x;
const isInside = (n) => {
  const [x, y] = [n % NODES, Math.floor(n / NODES)];
  return x > 0 && y > 0 && x < SQUARE && y < SQUARE;
};

// What there is of a road between two crossings: nothing, all of it, or only the first tiles at its start or its end (both bits may be
// set), from where a winding road goes on; WIDE: with four lanes.
export const PART = { none: 0, whole: 1, start: 2, end: 4, wide: 8 };

// Returns { x, y, curves }: for the north-south and the east-west roads, PART at [road * SQUARE + m]: what is there of `road` (1 …
// SQUARE − 1) from crossing road m to m + 1; and the winding roads. `inTown(axis, road, m)`; `isKept(axis, road, m)`: never taken out (nor wound);
// `isShut(axis, road, m)`: sea or mountains, no road out of town there; `isRim(i, j)`: whether the main roads meet at such a junction on the
// square's edge (i or j is 0 or SQUARE) lead anywhere. `wind(way, straight, curves)`: the winding road in place of a way, clear of the
// stretches that stay straight and the curves there are, or null.
export function planSquare({ seed, inTown, isKept, isShut = () => false, isRim = () => true, wind = null }) {
  const stretches = []; // { axis, road, m, ends, town, kept, isOpen }
  const at = Array.from({ length: NODES * NODES }, () => []); // junction → the stretches that meet there
  for (const axis of ['x', 'y'])
    for (let road = 1; road < SQUARE; road++)
      for (let m = 0; m < SQUARE; m++) {
        const ends =
          axis === 'x' ? [nodeAt(road, m), nodeAt(road, m + 1)] : [nodeAt(m, road), nodeAt(m + 1, road)];
        const s = {
          axis,
          road,
          m,
          ends,
          town: inTown(axis, road, m),
          kept: isKept(axis, road, m),
          isOpen: true,
        };
        s.isOpen = s.town || s.kept || !isShut(axis, road, m);
        stretches.push(s);
        for (const n of ends) at[n].push(s);
      }
  const r = rng(hs(seed));
  for (const [axis, road, m] of countryRoads(r))
    stretches.find((s) => s.axis === axis && s.road === road && s.m === m).isLong = true;
  const openAt = (n) => at[n].filter((s) => s.isOpen);
  // the junctions that lead out of the square; at any other a road must go on
  const isWayOut = at.map((_, n) => !isInside(n) && isRim(n % NODES, Math.floor(n / NODES)));

  // the way that stretch s is part of: on through every junction where only two stretches meet
  const wayOf = (s) => {
    const way = [s];
    for (const start of s.ends) {
      let [n, from] = [start, s];
      while (isInside(n)) {
        const open = openAt(n);
        if (open.length !== 2) break;
        const next = open.find((o) => o !== from);
        if (way.includes(next)) return way; // a ring
        way.push(next);
        [n, from] = [next.ends.find((e) => e !== n), next];
      }
    }
    return way;
  };
  const bendsOf = (way) =>
    way.filter((s) => s.axis === 'x').length && way.length > 1 ? turns(way) / way.length : 0;
  // the stretches there are that cannot be reached from the main roads
  const cutOff = () => {
    const seen = new Set();
    const open = [];
    for (let n = 0; n < NODES * NODES; n++) if (isWayOut[n]) open.push(n);
    while (open.length) {
      const n = open.pop();
      if (seen.has(n)) continue;
      seen.add(n);
      for (const s of openAt(n)) open.push(...s.ends);
    }
    return stretches.filter((s) => s.isOpen && !seen.has(s.ends[0]));
  };
  // the sea and the mountains may have left ends and pieces: out of town they go
  const canGo = (s) => s.isOpen && !s.town && !s.kept;
  const isEnd = (n) => !isWayOut[n] && openAt(n).length === 1;
  const deadEnds = () => stretches.filter((s) => canGo(s) && s.ends.some(isEnd));
  for (let gone = cutOff().filter(canGo); gone.length; gone = deadEnds())
    for (const s of gone) s.isOpen = false;
  const lost = cutOff().length; // in town, by the sea
  // Takes a way out if the rest holds together without it.
  const takeOut = (way) => {
    for (const s of way) s.isOpen = false;
    if (cutOff().length <= lost && !way.some((s) => s.ends.some(isEnd))) return true;
    for (const s of way) s.isOpen = true;
    return false;
  };

  const count = { town: 0, country: 0 };
  for (const s of stretches.filter((o) => o.isOpen)) count[s.town ? 'town' : 'country']++;
  const left = { ...count };
  const kindOf = (s) => (s.town ? 'town' : 'country');
  const isDone = (s) => left[kindOf(s)] <= count[kindOf(s)] * LEFT[kindOf(s)];
  for (let fails = 0; fails < FAILS;) {
    const isStaying = (s) => s.kept || s.isLong || isDone(s);
    const open = stretches.filter((s) => s.isOpen && !isStaying(s));
    if (!open.length) break;
    const ways = Array.from({ length: TRIES }, () => wayOf(open[Math.floor(r() * open.length)]))
      .filter((way) => !way.some(isStaying))
      .sort((a, b) => bendsOf(b) - bendsOf(a));
    const taken = ways.find(takeOut);
    if (!taken) {
      fails++;
      continue;
    }
    fails = 0;
    for (const s of taken) left[kindOf(s)]--;
  }

  // Every way out of town, from one junction to the next: { ends: [{ x, y, dx, dy, isWide }], stretches }, its two junctions, the way it
  // leaves each, and whether four lanes may end there: whoever is on one that does not go on can turn off.
  const straight = new Set();
  const isBent = (s) => canGo(s) && !straight.has(s);
  const countryWay = (s) => {
    const goOn = (n) => {
      const open = openAt(n);
      return isWayOut[n] || open.length !== 2 || !open.every(isBent) ? null : open;
    };
    const way = [s];
    const ends = s.ends.map((start, k) => {
      let [n, last] = [start, s];
      for (let open = goOn(n); open; open = goOn(n)) {
        last = open.find((o) => o !== last);
        if (way.includes(last)) return null; // a ring
        way[k ? 'push' : 'unshift'](last);
        n = last.ends.find((e) => e !== n);
      }
      const isFirst = last.ends[0] === n;
      const d = isFirst ? 1 : -1;
      return {
        x: n % NODES,
        y: Math.floor(n / NODES),
        dx: last.axis === 'y' ? d : 0,
        dy: last.axis === 'x' ? d : 0,
        isWide: isWayOut[n] || openAt(n).length === 4,
      };
    });
    return { ends, stretches: way };
  };
  const countryWays = () => {
    const seen = new Set();
    const ways = [];
    for (const s of stretches) {
      if (!isBent(s) || seen.has(s)) continue;
      ways.push(countryWay(s));
      for (const o of ways.at(-1).stretches) seen.add(o);
    }
    return ways.sort((a, b) => b.stretches.length - a.stretches.length);
  };
  // Takes a way out, and with it what leads nowhere without it: up to MOST_WITH stretches, some in town.
  const takeOutWhole = (way) => {
    const gone = wayOf(way[0]);
    if (gone.some((s) => s.kept)) return false;
    for (const s of gone) s.isOpen = false;
    const ends = () => stretches.filter((s) => s.isOpen && !s.kept && s.ends.some(isEnd));
    for (let more = ends(); more.length && gone.length <= way.length + MOST_WITH; more = ends())
      for (const s of more) {
        s.isOpen = false;
        gone.push(s);
      }
    if (gone.length <= way.length + MOST_WITH && takeOut([])) return true;
    for (const s of gone) s.isOpen = true;
    return false;
  };
  const isTurning = (way) => new Set(way.map((s) => s.axis)).size > 1;
  // A way with no room for a curve goes, or, where the others need it or it turns nowhere, stays as it is; then all is laid again round that.
  const windAll = () => {
    for (;;) {
      const curves = [];
      const stay = stretches.filter((s) => s.isOpen && !isBent(s));
      const failed = countryWays().find((way) => {
        const curve = way.ends.every(Boolean) && wind(way, stay, curves);
        if (curve) curves.push({ ...curve, way });
        return !curve;
      });
      if (!failed) return curves;
      const way = failed.stretches;
      if (!isTurning(way) || !(takeOut(way) || takeOutWhole(way))) for (const s of way) straight.add(s);
    }
  };
  const curves = wind ? windAll() : [];

  const plan = {
    x: new Uint8Array(SQUARE * SQUARE),
    y: new Uint8Array(SQUARE * SQUARE),
    curves: curves.map(({ points, width, ends }) => ({ points, width, ends })),
  };
  for (const { axis, road, m, isOpen } of stretches) plan[axis][road * SQUARE + m] = isOpen ? PART.whole : 0;
  for (const { way, width } of curves) {
    for (const { axis, road, m } of way.stretches) plan[axis][road * SQUARE + m] = 0;
    for (const { x, y, dx, dy } of way.ends) {
      const [axis, road, m, isStart] = dx ? ['y', y, x, dx > 0] : ['x', x, y, dy > 0];
      const part = isStart ? PART.start : PART.end;
      plan[axis][road * SQUARE + m - (isStart ? 0 : 1)] |= part | (width > 2 ? PART.wide : 0);
    }
  }
  return plan;
}

// How many corners a way turns: the junctions two of its stretches meet at crosswise.
function turns(way) {
  const byNode = Map.groupBy(
    way.flatMap((s) => s.ends.map((n) => ({ n, axis: s.axis }))),
    ({ n }) => n,
  );
  return [...byNode.values()].filter((both) => both.length === 2 && both[0].axis !== both[1].axis).length;
}

// The long ways through a square, as stretches [axis, road, m]: one from side to side and one from top to bottom, each
// straight or shifting over once or twice (an S), and one that comes back to the road it left (a U).
function countryRoads(r) {
  const pick = (from, to) => from + Math.floor(r() * (to - from + 1));
  const has = (kind) => r() < COUNTRY_ROADS[kind];
  const [across, down, back] = [has('across'), has('down'), has('back')];
  const out = [];
  // along `axis` from crossing road a to b, and over from one of its roads to another at crossing road m
  const run = (axis, road, a, b) => {
    for (let m = Math.min(a, b); m < Math.max(a, b); m++) out.push([axis, road, m]);
  };
  const other = { x: 'y', y: 'x' };
  const through = (axis) => {
    let road = pick(OFF_MAIN, SQUARE - OFF_MAIN);
    let m = 0;
    for (let bends = pick(0, 2); bends > 0 && m < SQUARE - OFF_MAIN; bends--) {
      const [turn, next] = [
        pick(Math.max(OFF_MAIN, m + 1), SQUARE - OFF_MAIN),
        pick(OFF_MAIN, SQUARE - OFF_MAIN),
      ];
      run(axis, road, m, turn);
      run(other[axis], turn, road, next);
      [m, road] = [turn, next];
    }
    run(axis, road, m, SQUARE);
  };
  if (across || !(down || back)) through('y');
  if (down) through('x');
  if (back) {
    const axis = r() < 0.5 ? 'x' : 'y';
    const [from, deep] = [pick(OFF_MAIN, SQUARE - 4), pick(2, 5)];
    const to = pick(from + 1, Math.min(SQUARE - OFF_MAIN, from + 3));
    const isFar = r() < 0.5; // from the road on the other side of the square
    const [side, end] = isFar ? [SQUARE, SQUARE - deep] : [0, deep];
    run(axis, from, side, end);
    run(axis, to, side, end);
    run(other[axis], end, from, to);
  }
  return out;
}
