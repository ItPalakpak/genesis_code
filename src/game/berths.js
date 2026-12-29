// The berths' timetable at a port (game/ports.js), a pure function of time like the planes and trains: every street
// works out the same ships. Each berth takes one vessel a CYCLE, and the berths are a third of a cycle apart. A ship
// comes in from the open sea on its berth's inbound lane, swings round in a wide turn just outside the basin mouth (a
// long hull cannot turn inside it without its bow sweeping the quay), stops for two tugs to make fast (game/tugs.js)
// and is crabbed sideways onto the berth. It lies there while it is worked (game/portWork.js), is crabbed off again
// and turns out to sea on its outbound lane. Units: tiles along the quay (a) and out from it (d); 1 tile = 3 m. No
// DOM; nothing is saved.
import { portLayout, portDepth, SEA_OUT } from './ports.js';

// Vessel kinds: length, beam, hull height above the water, draught, and what rides on deck.
export const SHIPS = {
  container: { len: 48, beam: 7.5, hull: 2.2, draft: 1.2, label: 'container ship' },
  tanker: { len: 44, beam: 7, hull: 1.8, draft: 1.4, label: 'tanker' },
  cruise: { len: 46, beam: 7.8, hull: 2.4, draft: 1, decks: 5, label: 'cruise ship' },
  ferry: { len: 32, beam: 6, hull: 2, draft: 0.9, decks: 3, label: 'ferry' }, // 96 m
  lakeferry: { len: 16, beam: 3.6, hull: 1.8, draft: 0.7, decks: 3, label: 'lake ferry' }, // 48 m
  barge: { len: 32, beam: 4.5, hull: 0.9, draft: 0.8, label: 'barge with its pusher' }, // 18 m of pusher included
  tankbarge: { len: 32, beam: 4.5, hull: 0.9, draft: 0.8, label: 'tank barge with its pusher' },
  tug: { len: 8, beam: 3, hull: 1.1, draft: 0.6, label: 'tug' },
};
const mod = (v, n) => ((v % n) + n) % n;
export const CYCLE = 1080; // seconds (18 minutes): one vessel per berth
const SPEED = { lane: 2.4, turn: 0.8, crab: 0.2 }; // tiles a second: 14 knots out at sea, a slow crawl alongside
const R = 18; // turning radius, tiles
const CLEAR = 20; // the turn ends this far out (past the breakwaters): no corner of the hull sweeps over them or the quay
export const MAKE_FAST = 32; // seconds a ship lies stopped off the basin while its tugs come alongside

// A leg of a voyage: along `pts` (in a, d) from speed v0 to v1, the bow along the path, or, when `crab`, keeping
// `heading` while moving sideways.
function leg(pts, v0, v1, extra = {}) {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const length = lens.reduce((s, l) => s + l, 0);
  return { pts, lens, length, v0, v1, time: (2 * length) / (v0 + v1), ...extra };
}
function onLeg(l, tau) {
  if (l.stop) return { a: l.stop[0], d: l.stop[1], heading: l.heading };
  if (l.bend) {
    const { ca, cd, t0, t1 } = l.bend;
    const angle = t0 + ((t1 - t0) * Math.min(Math.max(tau, 0), l.time)) / l.time;
    const ahead = (Math.sign(t1 - t0) * Math.PI) / 2;
    return { a: ca + R * Math.cos(angle), d: cd + R * Math.sin(angle), heading: angle + ahead };
  }
  const t = Math.min(Math.max(tau, 0), l.time);
  let s = l.v0 * t + ((l.v1 - l.v0) * t * t) / (2 * l.time);
  let i = 0;
  while (i < l.lens.length - 1 && s > l.lens[i]) s -= l.lens[i++];
  const [p, q] = [l.pts[i], l.pts[i + 1]];
  const k = l.lens[i] ? Math.min(1, s / l.lens[i]) : 0;
  return {
    a: p[0] + (q[0] - p[0]) * k,
    d: p[1] + (q[1] - p[1]) * k,
    heading: l.crab ? l.heading : Math.atan2(q[1] - p[1], q[0] - p[0]),
  };
}
// A quarter circle round (ca, cd) of radius R from angle t0 to t1, at the turning speed, the bow along the curve.
const bend = (ca, cd, t0, t1, extra = {}) => ({
  bend: { ca, cd, t0, t1 },
  time: (R * Math.abs(t1 - t0)) / SPEED.turn,
  ...extra,
});
const timeOf = (legs) => legs.reduce((s, l) => s + l.time, 0);

// One berth's visit: the legs in and out. `ab` is the berth's middle, `depth` the basin's, `kind` the vessel. `side`
// +1: it comes in west of the berth (the start of the quay) and lies heading along the quay; -1, mirrored, for the
// last berth, so each end berth swings away from its own breakwater.
function visit(ab, depth, kind, side) {
  const ship = SHIPS[kind];
  const moor = 0.4 + ship.beam / 2; // its middle, alongside the fenders
  const far = depth * SEA_OUT - ship.len / 2 - 1; // where ships come into sight and go, bow inside the port waters
  const turnAt = CLEAR + R; // where the turn starts and ends, out from the quay
  const heading = side > 0 ? 0 : Math.PI; // lying alongside
  const crab = { crab: true, heading, tugs: true };
  const inbound = [
    leg(
      [
        [ab - side * R, far],
        [ab - side * R, turnAt],
      ],
      SPEED.lane,
      SPEED.turn,
    ),
    // swing round (ab, turnAt) from heading in toward the quay to heading along it
    bend(ab, turnAt, side > 0 ? Math.PI : 0, side > 0 ? 1.5 * Math.PI : -Math.PI / 2),
    { stop: [ab, CLEAR], heading, time: MAKE_FAST },
    leg(
      [
        [ab, CLEAR],
        [ab, moor],
      ],
      SPEED.crab,
      0.01,
      crab,
    ),
  ];
  const outbound = [
    leg(
      [
        [ab, moor],
        [ab, CLEAR],
      ],
      0.01,
      SPEED.crab,
      crab,
    ),
    bend(ab, turnAt, -Math.PI / 2, side > 0 ? 0 : -Math.PI, { tugs: true }),
    leg(
      [
        [ab + side * R, turnAt],
        [ab + side * R, far],
      ],
      SPEED.turn,
      SPEED.lane,
    ),
  ];
  return {
    kind,
    side,
    ab,
    moor,
    heading,
    inbound,
    outbound,
    inTime: timeOf(inbound),
    outTime: timeOf(outbound),
  };
}

const visits = new Map();
const VISITOR_TURNS = 3; // every berth's list of visitors is this long, so the timetable repeats after as many cycles
export const PERIOD = VISITOR_TURNS * CYCLE;
// Berth i's visit number `turn`: when it starts (seconds) and the times, from then on, that others go by.
export function berthVisit(p, i, turn) {
  const { berths } = portLayout(p);
  const key = `${p.length}/${p.along}/${i}/${mod(turn, VISITOR_TURNS)}`;
  if (!visits.has(key)) {
    const b = berths[i];
    const kind = b.visitors[mod(turn, b.visitors.length)];
    const v = visit((b.a[0] + b.a[1]) / 2, portDepth(p), kind, i === berths.length - 1 ? -1 : 1);
    const crabIn = v.inbound.at(-1).time;
    visits.set(key, {
      ...v,
      turnsAt: v.inbound[0].time, // leaves its lane and starts the turn
      stopsAt: v.inTime - crabIn - MAKE_FAST, // lies off the basin for its tugs
      pushedAt: v.inTime - crabIn, // the tugs push
      mooredAt: v.inTime,
      castsOff: CYCLE - v.outTime,
      letGoAt: CYCLE - v.outbound.at(-1).time, // the tugs let go, on its way out
    });
  }
  return { ...visits.get(key), start: (i * CYCLE) / berths.length + turn * CYCLE };
}
// Which visit berth i is at, at time t.
export const turnAt = (p, i, t) => Math.floor((t - (i * CYCLE) / portLayout(p).berths.length) / CYCLE);

// Where along `legs` a vessel is `tau` seconds in: its pose and leg, or null past the end.
function along(legs, tau) {
  for (const l of legs) {
    if (tau <= l.time) return { ...onLeg(l, tau), leg: l };
    tau -= l.time;
  }
  return null;
}

// Berth i's vessel at time t: { kind, a, d, heading, phase, berth, turn, since, visit }, or null while out of sight.
// phase: 'arriving', 'berthing' (the tugs pushing it in), 'moored', 'unberthing', 'leaving'; `since`: seconds into
// its visit.
export function vesselAt(p, i, t) {
  const turn = turnAt(p, i, t);
  const v = berthVisit(p, i, turn);
  const since = t - v.start;
  let pose, phase;
  if (since < v.mooredAt) {
    pose = along(v.inbound, since);
    phase = pose?.leg.tugs ? 'berthing' : 'arriving';
  } else if (since < v.castsOff) {
    pose = { a: v.ab, d: v.moor, heading: v.heading };
    phase = 'moored';
  } else {
    pose = along(v.outbound, since - v.castsOff);
    phase = pose?.leg.tugs ? 'unberthing' : 'leaving';
  }
  if (!pose) return null;
  const { a, d, heading } = pose;
  return { kind: v.kind, a, d, heading, phase, berth: i, turn, since, visit: v };
}
