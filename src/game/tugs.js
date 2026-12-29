// The harbour tugs of a port (game/ports.js): two pairs, each moored side by side on the sheltered outer face of a
// breakwater. One pair brings ships in, the other takes them out (game/berths.js says when). Between jobs a tug sails
// home, or straight on to the next ship when there is no time for that. A tug backs off, turns on the spot, runs along
// a lane clear of the basin and noses up to its place. Which lane and when is worked out once per kind of port, for the
// whole timetable, as a harbour master would: the first run that keeps clear of every ship and every other tug.
// Units: tiles along the quay (a) and out from it (d), seconds. No DOM; nothing is saved.
import { portLayout } from './ports.js';
import { SHIPS, CYCLE, PERIOD, berthVisit, vesselAt } from './berths.js';

const { len: LEN, beam: BEAM } = SHIPS.tug;
const SPEED = { run: 2.6, near: 1.4, turn: 0.4 }; // tiles a second under way and close by; radians a second
const LANES = [30, 36, 42, 47]; // how far out from the quay a tug may run: past the breakwaters, inside the port waters
const FAR_LANES = [56, 64, 72]; // further out still, where the port's waters are only as wide as its quay
const BACK_OFF = 9; // tiles astern before it turns: clear of the tug or hull beside it
const STAND_BY = 64; // how far out they wait for a ship: seaward of where another ship's tugs let go
const RUN_IN = 6; // tiles straight ahead onto its place
const BEND = 4; // radius of its bends
const TOUCH = 0.15; // between its nose and the hull it pushes: the fender
const IN_LINE = -Math.PI / 2; // heading for the quay
const STEP = 0.5; // seconds between the checks for others
const TICKS = PERIOD / STEP;
const mod = (v, n) => ((v % n) + n) % n;

// Where the tug at `end` (-1 its stern, +1 its bow) of a ship lies: nose against the side facing the open sea.
export function besideShip({ kind, a, d, heading }, end) {
  const { len, beam } = SHIPS[kind];
  const [c, s] = [Math.cos(heading), Math.sin(heading)];
  const seaward = c >= 0 ? 1 : -1;
  const [na, nd] = [-s * seaward, c * seaward];
  const off = beam / 2 + LEN / 2 + TOUCH;
  const x = (end * len) / 3;
  return { a: a + c * x + na * off, d: d + s * x + nd * off, heading: Math.atan2(-nd, -na) };
}

// A move: { time, at(seconds in) → { a, d, heading } }.
function straight(from, tiles, speed) {
  const [c, s] = [Math.cos(from.heading), Math.sin(from.heading)];
  const time = Math.abs(tiles) / speed;
  return {
    time,
    at: (t) => {
      const x = time ? (tiles * t) / time : 0;
      return { a: from.a + c * x, d: from.d + s * x, heading: from.heading };
    },
  };
}
function turnTo(from, heading) {
  const by = Math.atan2(Math.sin(heading - from.heading), Math.cos(heading - from.heading));
  const time = Math.abs(by) / SPEED.turn;
  return { time, at: (t) => ({ ...from, heading: from.heading + (time ? (by * t) / time : 0) }) };
}
// Along the corners `points` ([a, d]), rounded.
function run(points) {
  const path = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [p, q, r] = [points[i - 1], points[i], points[i + 1]];
    const toward = (to) => {
      const l = Math.hypot(to[0] - q[0], to[1] - q[1]);
      const k = Math.min(BEND, l / 2) / l;
      return [q[0] + (to[0] - q[0]) * k, q[1] + (to[1] - q[1]) * k];
    };
    const [from, to] = [toward(p), toward(r)];
    for (let j = 0; j <= 8; j++) {
      const t = j / 8;
      path.push([0, 1].map((x) => (1 - t) ** 2 * from[x] + 2 * (1 - t) * t * q[x] + t * t * to[x]));
    }
  }
  path.push(points.at(-1));
  const legs = path.slice(1).map((q, i) => {
    const [da, dd] = [q[0] - path[i][0], q[1] - path[i][1]];
    return { from: path[i], da, dd, length: Math.hypot(da, dd), heading: Math.atan2(dd, da) };
  });
  const ways = legs.filter((l) => l.length > 1e-6);
  return {
    time: ways.reduce((sum, l) => sum + l.length, 0) / SPEED.run,
    at: (t) => {
      let s = t * SPEED.run;
      let i = 0;
      while (i < ways.length - 1 && s > ways[i].length) s -= ways[i++].length;
      const { from, da, dd, length, heading } = ways[i];
      const k = Math.min(1, s / length);
      return { a: from[0] + da * k, d: from[1] + dd * k, heading };
    },
  };
}
// One move after another.
function chain(moves) {
  const time = moves.reduce((s, m) => s + m.time, 0);
  return {
    time,
    at: (t) => {
      let i = 0;
      while (i < moves.length - 1 && t > moves[i].time) t -= moves[i++].time;
      return moves[i].at(Math.min(t, moves[i].time));
    },
  };
}
const endOf = (m) => m.at(m.time);

// The way from one place to another: astern, round, along `lane` (or straight there: null), round, and in.
function trip(from, to, lane, astern = from.room ?? BACK_OFF) {
  const back = straight(from, -astern, SPEED.near);
  const runIn = to.room ?? RUN_IN;
  const out = endOf(back);
  const pre = straight(to, -runIn, 1).at(runIn);
  const corners = [
    [out.a, out.d],
    ...(lane === null
      ? []
      : [
          [out.a, lane],
          [pre.a, lane],
        ]),
    [pre.a, pre.d],
  ];
  const way = run(
    corners.filter((p, i) => !i || Math.hypot(p[0] - corners[i - 1][0], p[1] - corners[i - 1][1]) > 0.5),
  );
  const first = turnTo(out, way.at(0).heading);
  const last = turnTo(endOf(way), to.heading);
  return chain([back, first, way, last, straight(endOf(last), runIn, SPEED.near)]);
}

// Whether two vessels' footprints, `margin` tiles apart at least, meet.
function meet(p, a, q, b, margin) {
  const A = SHIPS[p],
    B = SHIPS[q];
  const da = b.a - a.a,
    dd = b.d - a.d;
  const far = (A.len + A.beam + B.len + B.beam) / 2 + margin;
  if (da > far || da < -far || dd > far || dd < -far) return false; // most are: the plan asks a million times
  const [ca, sa, cb, sb] = [
    Math.cos(a.heading),
    Math.sin(a.heading),
    Math.cos(b.heading),
    Math.sin(b.heading),
  ];
  const reach = (S, c, s, x, y) => (S.len * Math.abs(c * x + s * y) + S.beam * Math.abs(c * y - s * x)) / 2;
  for (const [x, y] of [
    [ca, sa],
    [-sa, ca],
    [cb, sb],
    [-sb, cb],
  ])
    if (Math.abs(da * x + dd * y) >= reach(A, ca, sa, x, y) + reach(B, cb, sb, x, y) + margin) return false;
  return true;
}

// The jobs of the port's whole timetable in order of time: which pair, which visit, and when the tugs are wanted.
function jobsOf(p) {
  const jobs = [];
  const times = (start, wanted, from, to) => ({
    ready: start + wanted - 4,
    from: start + from,
    to: start + to,
  });
  portLayout(p).berths.forEach((_, i) => {
    for (let turn = 0; turn < PERIOD / CYCLE; turn++) {
      const v = berthVisit(p, i, turn);
      jobs.push({ pair: 0, v, i, ...times(v.start, v.turnsAt, v.pushedAt, v.mooredAt) });
      jobs.push({ pair: 1, v, i, ...times(v.start, v.castsOff, v.castsOff, v.letGoAt) });
    }
  });
  return jobs.sort((a, b) => a.ready - b.ready);
}

const MARGIN = 0.6; // tiles between a tug under way and anyone else
const OWN = 0.1; // … and the ships it leaves and comes to
const plans = new Map();
// Every tug's day at a port like p: per tug [{ from, to, at(t), phase }], and its berth on the breakwater.
function planOf(p) {
  const key = `${p.length}/${p.along}`;
  if (!plans.has(key)) plans.set(key, planned(p));
  return plans.get(key);
}
// Whose ways are found first decides who gives way: the first order that leaves everyone a way will do.
const ORDERS = [(a, b) => b.pair - a.pair, (a, b) => a.pair - b.pair, () => 0];
function planned(p) {
  for (const order of ORDERS) {
    const tugs = makePlan(p, order);
    if (tugs) return tugs;
  }
  throw new Error(`No clear way for the tugs of a ${p.size} port`);
}
function makePlan(p, order) {
  const berths = portLayout(p).berths.length;
  const ships = Array.from({ length: berths }, (_, i) =>
    Array.from({ length: TICKS }, (_, k) => vesselAt(p, i, k * STEP)),
  );
  const tugs = [0, 1].flatMap((pair) =>
    [0, 1].map((n) => {
      const out = 1.9 + n * (BEAM + 0.7); // beside the breakwater, the second outside the first
      const home = { a: pair ? p.length + out : -out, d: 7, heading: IN_LINE, room: 18 }; // turns only past the breakwater's end
      return {
        pair,
        n,
        home,
        stays: [],
        ticks: new Array(TICKS).fill(home),
        free: null,
        place: null,
        waits: 'standing by',
      };
    }),
  );
  // Books what a tug does from one moment to another, for the others to keep clear of.
  const add = (tug, from, to, at, phase) => {
    if (to <= from) return;
    tug.stays.push({ from, to, at, phase });
    for (let k = Math.ceil(from / STEP); k * STEP < to; k++) tug.ticks[mod(k, TICKS)] = at(k * STEP);
  };
  const isClear = (tug, at, from, to, own) =>
    isClearAt(8, tug, at, from, to, own) && isClearAt(1, tug, at, from, to, own); // a few looks rule most ways out
  const isClearAt = (every, tug, at, from, to, own) => {
    for (let k = Math.ceil(from / STEP); k * STEP < to; k += every) {
      const me = at(k * STEP);
      const tick = mod(k, TICKS);
      for (let i = 0; i < berths; i++) {
        const ship = ships[i][tick];
        if (ship && meet('tug', me, ship.kind, ship, own.includes(i) ? OWN : MARGIN)) return false;
      }
      for (const o of tugs) if (o !== tug && meet('tug', me, 'tug', o.ticks[tick], MARGIN)) return false;
    }
    return true;
  };
  // A clear run for `tug` to `place`, leaving no sooner than `free` and there by `due`: as late as it can (`late`: it
  // waits where it is) or as soon.
  const find = (tug, place, { free, due, late = false, own }) => {
    const isInside = [tug.place, place].every(({ a }) => a > BACK_OFF + LEN && a < p.length - BACK_OFF - LEN);
    const lanes = isInside ? [...LANES, ...FAR_LANES] : LANES;
    const runs = lanes.map((lane) => trip(tug.place, place, lane));
    const spare = due - free - Math.min(...runs.map((r) => r.time));
    for (let wait = 0; wait <= spare; wait += 2)
      for (const r of runs) {
        const start = late ? due - r.time - wait : free + wait;
        if (start < free || start + r.time > due) continue;
        const at = (t) => (t < start ? tug.place : t < start + r.time ? r.at(t - start) : place);
        if (isClear(tug, at, free, due, own)) return { start, end: start + r.time, at };
      }
    return null;
  };
  // Waits where it is until the run starts, makes it, and is then at `place`, `waits` being what it does there.
  const go = (tug, place, found, waits) => {
    const { place: before, waits: phase } = tug;
    add(tug, tug.free, found.start, () => before, phase);
    add(tug, found.start, found.end, found.at, 'under way');
    Object.assign(tug, { place, waits, free: found.end });
  };

  const quickest = (from, to) => Math.min(...LANES.map((lane) => trip(from, to, lane).time));
  const jobs = jobsOf(p).sort(order);
  // The timetable goes round, so a tug's day begins where its last job leaves it.
  const letGo = (tug, { i, to }, shift = 0) =>
    Object.assign(tug, { place: besideShip(vesselAt(p, i, to - 1e-6), tug.n ? 1 : -1), free: to + shift, last: i, waits: 'standing by' }); // prettier-ignore
  for (const tug of tugs)
    letGo(
      tug,
      jobs.findLast((job) => job.pair === tug.pair),
      -PERIOD,
    );
  // First what is fixed: each job from the moment the tugs are wanted until they let go…
  const work = jobs.flatMap((job) => {
    const { v, i, pair } = job;
    return tugs
      .filter((tug) => tug.pair === pair)
      .map((tug) => {
        const end = tug.n ? 1 : -1;
        const push = (t) => besideShip(vesselAt(p, i, t), end);
        const beside = push(job.from);
        let place = beside;
        if (!pair) {
          // a ship coming in is met out past its turn, on the side it does not sweep, and joined once it has stopped
          place = { a: v.ab + (tug.n ? v.side * 16 : 0), d: STAND_BY, heading: IN_LINE };
          const [stops, near] = [v.start + v.stopsAt, trip(place, beside, null, 0)];
          add(tug, job.ready, stops, () => place, 'standing by');
          add(tug, stops, stops + near.time, (t) => near.at(t - stops), 'under way');
          add(tug, stops + near.time, job.from, () => beside, 'standing by');
        } else add(tug, job.ready, job.from, () => place, 'standing by');
        add(tug, job.from, job.to, push, pair ? 'unberthing' : 'berthing');
        return { job, tug, place };
      });
  });
  // … then the ways there: from home, if there is time to go back to it first, or straight from the last ship.
  for (const { job, tug, place } of work) {
    const { i, ready } = job;
    if (tug.place !== tug.home) {
      const due = ready - quickest(tug.home, place) - 25;
      const home = find(tug, tug.home, { free: tug.free, due, own: [tug.last] });
      if (home) {
        const saved = { ...tug, stays: [...tug.stays], ticks: [...tug.ticks] };
        go(tug, tug.home, home, 'moored');
        if (!find(tug, place, { free: tug.free, due: ready, late: true, own: [i, tug.last] }))
          Object.assign(tug, saved); // no way back out in time
      }
    }
    const late = tug.place === tug.home;
    const found = find(tug, place, { free: tug.free, due: ready, late, own: [i, tug.last] });
    if (!found) return null;
    go(tug, place, found, 'standing by');
    add(tug, tug.free, ready, () => place, 'standing by');
    letGo(tug, job);
  }
  return tugs;
}

// The tugs of port p at time t: [{ a, d, heading, phase, tug }]. phase: 'moored' (at home), 'under way', 'standing by',
// 'berthing' and 'unberthing' (pushing a ship).
export function tugsAt(p, t) {
  if (p.size === 'lake') return []; // its ferry docks by itself
  const now = mod(t, PERIOD);
  return planOf(p).map((tug, k) => {
    for (const shift of [0, PERIOD, -PERIOD]) {
      const stay = tug.stays.find((s) => now + shift >= s.from && now + shift < s.to);
      if (stay) return { ...stay.at(now + shift), phase: stay.phase, tug: k };
    }
    return { ...tug.home, phase: 'moored', tug: k };
  });
}
