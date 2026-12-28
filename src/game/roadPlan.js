// Which side roads are there between the main roads. The main roads cut the land into squares of SQUARE × SQUARE blocks;
// each is planned on its own, from the full grid: ways are taken out of it, whole from one junction to the next, so
// that nothing is ever left ending in a field or cut off. What stays bends where the grid did: a road may run on alone for a
// long way, turn (L), turn back (U) or shift over (S), and meets others at Ts and crossings. A few long ways are laid through
// every square first and stay: in the country they are all there is.
// Pure: world.js says where the towns are and which roads must stay.
import { hs, rng } from './world.js';

export const SQUARE = 8; // roads from one main road to the next (world.js MAIN_EVERY)
const LEFT = { town: 0.72, country: 0 }; // the share of its stretches that is left, about, besides the country roads
const COUNTRY_ROADS = { across: 0.7, down: 0.7, back: 0.45 }; // how likely a square has one of each (countryRoads)
const TRIES = 5; // ways looked at for each one taken out: the one with the most bends goes, so what stays runs on
const FAILS = 60; // ways in a row that had to stay, after which the square is done

const NODES = SQUARE + 1; // junctions along one side, those with the main roads round it included
const nodeAt = (x, y) => y * NODES + x;
const isInside = (n) => {
  const [x, y] = [n % NODES, Math.floor(n / NODES)];
  return x > 0 && y > 0 && x < SQUARE && y < SQUARE;
};

// Returns { x, y }: for the north-south and the east-west roads, 1 or 0 at [road * SQUARE + m]: whether `road` (1 … SQUARE − 1)
// is there from crossing road m to m + 1. `inTown(axis, road, m)`; `isKept(axis, road)`: never taken out.
export function planSquare({ seed, inTown, isKept }) {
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
          kept: isKept(axis, road),
          isOpen: true,
        };
        stretches.push(s);
        for (const n of ends) at[n].push(s);
      }
  const r = rng(hs(seed));
  for (const [axis, road, m] of countryRoads(r))
    stretches.find((s) => s.axis === axis && s.road === road && s.m === m).kept = true;
  const openAt = (n) => at[n].filter((s) => s.isOpen);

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
  // whether every junction still in use can be reached from the main roads
  const isJoined = () => {
    const seen = new Set();
    const open = [];
    for (let n = 0; n < NODES * NODES; n++) if (!isInside(n)) open.push(n);
    while (open.length) {
      const n = open.pop();
      if (seen.has(n)) continue;
      seen.add(n);
      for (const s of openAt(n)) open.push(...s.ends);
    }
    return stretches.every((s) => !s.isOpen || seen.has(s.ends[0]));
  };

  const count = { town: 0, country: 0 };
  for (const s of stretches) count[s.town ? 'town' : 'country']++;
  const left = { ...count };
  const kindOf = (s) => (s.town ? 'town' : 'country');
  const isDone = (s) => left[kindOf(s)] <= count[kindOf(s)] * LEFT[kindOf(s)];
  for (let fails = 0; fails < FAILS;) {
    const open = stretches.filter((s) => s.isOpen && !s.kept && !isDone(s));
    if (!open.length) break;
    const ways = Array.from({ length: TRIES }, () => wayOf(open[Math.floor(r() * open.length)]))
      .filter((way) => !way.some((s) => s.kept || isDone(s)))
      .sort((a, b) => bendsOf(b) - bendsOf(a));
    const taken = ways.find((way) => {
      for (const s of way) s.isOpen = false;
      if (isJoined() && way.every((s) => s.ends.every((n) => !isInside(n) || openAt(n).length !== 1)))
        return true;
      for (const s of way) s.isOpen = true;
      return false;
    });
    if (!taken) {
      fails++;
      continue;
    }
    fails = 0;
    for (const s of taken) left[kindOf(s)]--;
  }

  const plan = { x: new Uint8Array(SQUARE * SQUARE), y: new Uint8Array(SQUARE * SQUARE) };
  for (const { axis, road, m, isOpen } of stretches) plan[axis][road * SQUARE + m] = isOpen ? 1 : 0;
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
    let road = pick(1, SQUARE - 1);
    let m = 0;
    for (let bends = pick(0, 2); bends > 0 && m < SQUARE - 2; bends--) {
      const [turn, next] = [pick(m + 1, SQUARE - 1), pick(1, SQUARE - 1)];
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
    const [from, deep] = [pick(1, SQUARE - 3), pick(2, 5)];
    const to = pick(from + 1, Math.min(SQUARE - 1, from + 3));
    const isFar = r() < 0.5; // from the road on the other side of the square
    const [side, end] = isFar ? [SQUARE, SQUARE - deep] : [0, deep];
    run(axis, from, side, end);
    run(axis, to, side, end);
    run(other[axis], end, from, to);
  }
  return out;
}
