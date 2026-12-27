// Planes at the airports (game/airports.js), on a timetable that is a pure function of time, like the trains:
// every street works out the same planes, so one rolling out of a street's edge is the one rolling into the next.
// Each gate turns one airliner round every CYCLE: it lands on a 5° glide, flares, rolls out, turns off at the far
// end, taxis in along the parallel taxiway and parks nose-in at its stand, where a fuel truck and baggage carts
// serve it. Then a tug pushes it back onto the taxiway, it taxis to the runway's start, lines up, rolls and climbs
// out at 12°. The runway is used once a SLOT, landings and take-offs in turn, so no two ever share it. Some planes
// stay parked on the remote stands and the cargo apron. Units: tiles across (u east, v south from the fence's
// north-west corner; 1 tile = 3 m), blocks up (3 m). No DOM; nothing here is saved.
import { hs } from './world.js';
import { LAYOUT, GATES, APPROACH, FLIGHT, PLANET_W } from './airports.js';

// Plane kinds: length, wingspan, fuselage width, overall height and how high the belly rides, in tiles/blocks.
export const PLANES = {
  narrow: {
    len: 12.5,
    span: 12,
    body: 1.3,
    height: 3.9,
    gear: 0.6,
    engines: 2,
    label: 'narrow-body airliner',
  },
  wide: { len: 19, span: 20, body: 2, height: 5.6, gear: 0.8, engines: 2, label: 'wide-body airliner' },
  turboprop: {
    len: 9,
    span: 9,
    body: 0.9,
    height: 2.5,
    gear: 0.4,
    engines: 2,
    high: true,
    label: 'turboprop',
  },
  cargo: {
    len: 19,
    span: 20,
    body: 2,
    height: 5.6,
    gear: 0.8,
    engines: 2,
    cargo: true,
    label: 'cargo freighter',
  },
};
// Ground vehicles round a parked plane: [length, width, height] in tiles/blocks.
export const SERVICE = {
  tug: [1.6, 0.8, 0.5],
  fuel: [3, 0.9, 1],
  bags: [3.4, 0.5, 0.45],
  crew: [0.25, 0.3, 0.58],
};
// Ground crew in hi-vis vests and white helmets: the only people allowed airside (game/obstacles.js).
export const CREW_PARTS = [
  { x: 0, y: 0.15, z: 0, l: 0.14, h: 0.3, w: 0.22, c: '#2a3040' }, // legs
  { x: 0, y: 0.4, z: 0, l: 0.18, h: 0.22, w: 0.28, c: '#ff8a1a' }, // vest
  { x: 0, y: 0.53, z: 0, l: 0.12, h: 0.06, w: 0.12, c: '#e8c8a8' }, // face
  { x: 0, y: 0.56, z: 0, l: 0.15, h: 0.04, w: 0.15, c: '#f4f1e8' }, // helmet
];
export const LIVERIES = ['#d23a2a', '#2e6fb5', '#2f8a4c', '#e8b030', '#7a4a9a', '#1a2a4a', '#d9822b'];

export const SLOT = 60; // seconds between runway movements
export const CYCLE = SLOT * 2 * GATES.length; // each gate gets a landing and a take-off per cycle
const SPEED = { approach: 23, touchdown: 21, exit: 5, taxi: 5, turn: 3, push: 1.2, rotate: 25, climb: 28 }; // tiles/s
const TURN = 5; // taxi turn radius, tiles
const TAXI_V = (LAYOUT.taxiway.v[0] + LAYOUT.taxiway.v[1]) / 2;
const RUNWAY_V = (LAYOUT.runway.v[0] + LAYOUT.runway.v[1]) / 2;
const STOP_V = LAYOUT.apron.v[1] - 4.2; // the stand's stop bar: the nose stops here
const LINK_U = LAYOUT.links.map((l) => (l.u[0] + l.u[1]) / 2);
const TOUCHDOWN = 107; // tiles past the threshold: the aiming point
const ROLL = 170; // take-off roll to lift-off, tiles
const GATE_KINDS = ['narrow', 'turboprop', 'narrow', 'wide', 'narrow', 'narrow']; // one per gate, west to east

// A polyline with its corners rounded to `r` (a few points on each arc), so taxiing planes turn smoothly.
function rounded(input, r = TURN) {
  const points = input.filter(
    (p, i) => i === 0 || Math.hypot(p[0] - input[i - 1][0], p[1] - input[i - 1][1]) > 1e-9,
  );
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [p, q, s] = [points[i - 1], points[i], points[i + 1]];
    const d1 = Math.hypot(q[0] - p[0], q[1] - p[1]),
      d2 = Math.hypot(s[0] - q[0], s[1] - q[1]);
    const k = Math.min(r, d1 / 2, d2 / 2);
    const a = [q[0] + ((p[0] - q[0]) * k) / d1, q[1] + ((p[1] - q[1]) * k) / d1];
    const b = [q[0] + ((s[0] - q[0]) * k) / d2, q[1] + ((s[1] - q[1]) * k) / d2];
    for (let j = 0; j <= 6; j++) {
      const t = j / 6; // a quadratic curve through the corner, close to an arc
      out.push([
        (1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * q[0] + t * t * b[0],
        (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * q[1] + t * t * b[1],
      ]);
    }
  }
  out.push(points.at(-1));
  return out;
}

// A leg of a plane's day: along `pts` from speed v0 to v1 (constant acceleration), from height y0 to y1 and pitch
// p0 to p1; `back` when it is pushed backwards. Or a stop: { hold: seconds, at, heading }.
function leg(pts, v0, v1, { y0 = 0, y1 = y0, p0 = 0, p1 = p0, back = false } = {}) {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const length = lens.reduce((s, l) => s + l, 0);
  return { pts, lens, length, v0, v1, y0, y1, p0, p1, back, time: (2 * length) / (v0 + v1) };
}
const hold = (seconds, at, heading) => ({ hold: seconds, at, heading, time: seconds });
const headingOf = (from, to) => Math.atan2(to[1] - from[1], to[0] - from[0]);

// Where a plane is `tau` seconds into a leg: { u, v, y, heading, pitch }.
function onLeg(l, tau) {
  if (l.hold !== undefined) return { u: l.at[0], v: l.at[1], y: 0, heading: l.heading, pitch: 0 };
  const t = Math.min(Math.max(tau, 0), l.time);
  let s = l.v0 * t + ((l.v1 - l.v0) * t * t) / (2 * l.time);
  const share = l.length ? s / l.length : 1;
  let i = 0;
  while (i < l.lens.length - 1 && s > l.lens[i]) s -= l.lens[i++];
  const [p, q] = [l.pts[i], l.pts[i + 1]];
  const k = l.lens[i] ? Math.min(1, s / l.lens[i]) : 0;
  const heading = headingOf(p, q) + (l.back ? Math.PI : 0);
  return {
    u: p[0] + (q[0] - p[0]) * k,
    v: p[1] + (q[1] - p[1]) * k,
    y: l.y0 + (l.y1 - l.y0) * share,
    heading,
    pitch: l.p0 + (l.p1 - l.p0) * share,
  };
}

// The stand at gate u: where the plane's middle stops, nose to the terminal (heading south).
const standOf = (u, kind) => [u, STOP_V - PLANES[kind].len / 2];

// One gate's turn round: the legs from first sight on the approach to climbing out of sight, with the times (from
// the landing's threshold crossing) at which they start. `dir` is the way the runway is used (+1 east).
function turnRound(gate, kind, dir) {
  const R = LAYOUT.runway;
  const at = (d) => (dir > 0 ? R.u[0] + d : R.u[1] - d); // tiles along the runway from the landing threshold
  const far = dir > 0 ? LINK_U.at(-1) : LINK_U[0]; // the exit at the far end
  const start = dir > 0 ? LINK_U[0] : LINK_U.at(-1); // the take-off end's link
  const u = GATES[gate];
  const stand = standOf(u, kind);
  const glide = Math.tan(APPROACH.glide);
  const out = FLIGHT.visible;
  const arrive = [
    leg(
      [
        [at(-out), RUNWAY_V],
        [at(0), RUNWAY_V],
      ],
      SPEED.approach,
      SPEED.approach,
      {
        y0: APPROACH.over + out * glide,
        y1: APPROACH.over,
        p0: 0.05,
      },
    ),
    leg(
      [
        [at(0), RUNWAY_V],
        [at(TOUCHDOWN), RUNWAY_V],
      ],
      SPEED.approach,
      SPEED.touchdown,
      {
        y0: APPROACH.over,
        y1: 0,
        p0: 0.05,
        p1: 0.09, // the flare: nose up for the touchdown
      },
    ),
  ];
  const rollEnd = far - dir * TURN * 2;
  arrive.push(
    leg(
      [
        [at(TOUCHDOWN), RUNWAY_V],
        [rollEnd, RUNWAY_V],
      ],
      SPEED.touchdown,
      SPEED.exit,
      { p0: 0.04 },
    ),
  );
  const taxiIn = rounded([
    [rollEnd, RUNWAY_V],
    [far, RUNWAY_V],
    [far, TAXI_V],
    [u, TAXI_V],
    [u, stand[1]],
  ]);
  arrive.push(leg(taxiIn.slice(0, -1), SPEED.exit, SPEED.taxi), leg(taxiIn.slice(-2), SPEED.taxi, 0.01));
  // pushed back out of the stand and round onto the taxiway, nose toward the take-off end
  const away = -dir; // the way it taxis: back toward the runway's start
  const pushEnd = [u - away * TURN, TAXI_V];
  const push = rounded([stand, [u, TAXI_V], pushEnd]);
  const depart = [
    leg(push, SPEED.push, 0.01, { back: true }),
    hold(8, pushEnd, headingOf(pushEnd, [u, TAXI_V])),
  ];
  const taxiOut = rounded([pushEnd, [start, TAXI_V], [start, RUNWAY_V], [start + dir * 2 * TURN, RUNWAY_V]]);
  const lineUp = taxiOut.at(-1); // lined up on the runway, waiting a moment for clearance
  depart.push(leg(taxiOut, SPEED.turn, SPEED.taxi), hold(6, lineUp, dir > 0 ? 0 : Math.PI));
  const lift = [lineUp[0] + dir * ROLL, RUNWAY_V];
  depart.push(leg([lineUp, lift], 0.01, SPEED.rotate, { p1: 0.08 }));
  const climbTo = (dir > 0 ? R.u[1] : R.u[0]) + dir * (30 + out);
  depart.push(
    leg([lift, [climbTo, RUNWAY_V]], SPEED.rotate, SPEED.climb, {
      y1: Math.abs(climbTo - lift[0]) * Math.tan(FLIGHT.climb),
      p0: 0.2,
    }),
  );
  return { arrive, depart };
}
const duration = (legs) => legs.reduce((s, l) => s + l.time, 0);

// Where along `legs` a plane is `tau` seconds after they start, or null before or after them.
function along(legs, tau) {
  if (tau < 0) return null;
  for (const l of legs) {
    if (tau <= l.time) return { ...onLeg(l, tau), leg: l };
    tau -= l.time;
  }
  return null;
}

const mod = (v, n) => ((v % n) + n) % n;

// Where gate plan p's plane is at time t (seconds): { pose, phase, leg } or null while it is out of sight. A plan
// without a take-off yet (`pushAt` unset) stays parked once in.
function gateState(p, t) {
  const since = mod(t - p.arriveFrom, CYCLE); // seconds since this turn round's plane came into sight
  const landed = p.landAt - p.arriveFrom;
  const pushFrom = p.pushAt === undefined ? Infinity : p.pushAt - p.arriveFrom;
  if (since < p.parkedAt - p.arriveFrom) {
    const pose = along(p.arrive, since);
    return pose && { pose, phase: since < landed ? 'approach' : pose.y > 0 ? 'landing' : 'taxi' };
  }
  if (since < pushFrom) {
    const [u, v] = standOf(GATES[p.gate], p.kind);
    return { pose: { u, v, y: 0, heading: Math.PI / 2, pitch: 0 }, phase: 'parked' };
  }
  const pose = along(p.depart, since - pushFrom);
  if (!pose) return null;
  const l = pose.leg;
  const phase = l.back ? 'pushback' : pose.y > 0 ? 'climb' : l.v1 >= SPEED.rotate ? 'takeoff' : 'taxi';
  return { pose, phase, leg: l };
}

// Whether two planes' footprints (length × span, round their middles) touch, with a margin of a tile.
function touching(p, a, q, b) {
  const box = (pose, kind) => {
    const { len, span } = PLANES[kind];
    const [c, s] = [Math.cos(pose.heading), Math.sin(pose.heading)];
    return [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ].map(([i, j]) => [
      pose.u + (c * (len + 2) * i - s * (span + 2) * j) / 2,
      pose.v + (s * (len + 2) * i + c * (span + 2) * j) / 2,
    ]);
  };
  const [A, B] = [box(p, a), box(q, b)];
  for (const poly of [A, B])
    for (let i = 0; i < 4; i++) {
      const [[x1, y1], [x2, y2]] = [poly[i], poly[(i + 1) % 4]];
      const n = [y1 - y2, x2 - x1];
      const proj = (pts) => pts.map(([x, y]) => x * n[0] + y * n[1]);
      const [pa, pb] = [proj(A), proj(B)];
      if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
    }
  return true;
}

const schedules = new Map();
// The day of every gate for an airport whose runway is used toward `dir`. Landings take the even slots in gate
// order. Each gate then gets the earliest free odd slot for its take-off that leaves the plane 30 s at its stand
// and lets it push back and taxi out without touching any other plane on the ground, as ground control would hold
// a pushback for passing traffic. Worked out once per direction (the layout is the same at every airport).
function schedule(dir) {
  if (schedules.has(dir)) return schedules.get(dir);
  const slots = CYCLE / SLOT;
  const plansOut = GATES.map((_, gate) => {
    const kind = GATE_KINDS[gate];
    const { arrive, depart } = turnRound(gate, kind, dir);
    const landAt = 2 * gate * SLOT; // the threshold crossing
    return {
      gate,
      kind,
      arrive,
      depart,
      landAt,
      arriveFrom: landAt - arrive[0].time,
      parkedAt: landAt + duration(arrive.slice(1)),
      taxiOut: duration(depart.slice(0, -2)), // from the pushback to the take-off roll
    };
  });
  const usedSlots = new Set(plansOut.map((p) => p.landAt / SLOT));
  const clear = (p) => {
    for (let t = p.pushAt; t <= p.rollAt; t += 0.5) {
      const me = gateState(p, t);
      if (!me || me.pose.y > 3) continue;
      for (const q of plansOut) {
        if (q === p) continue;
        const other = gateState(q, t);
        if (other && other.pose.y <= 3 && touching(me.pose, p.kind, other.pose, q.kind)) return false;
      }
    }
    return true;
  };
  for (const p of plansOut) {
    for (let k = 3; k < slots; k += 2) {
      const rollAt = p.landAt + k * SLOT;
      if (usedSlots.has(mod(rollAt / SLOT, slots)) || rollAt - p.taxiOut < p.parkedAt + 30) continue;
      Object.assign(p, { rollAt, pushAt: rollAt - p.taxiOut });
      if (clear(p)) break;
      delete p.rollAt;
      delete p.pushAt;
    }
    if (p.pushAt === undefined) throw new Error(`No clear take-off slot for gate ${p.gate}`);
    usedSlots.add(mod(p.rollAt / SLOT, slots));
  }
  schedules.set(dir, plansOut);
  return plansOut;
}

// Parked planes that stay: three on the remote stands, a freighter on the cargo apron.
function parkedPlanes(a, base) {
  const r = LAYOUT.remote,
    c = LAYOUT.cargo;
  const kinds = ['narrow', 'turboprop', 'narrow'];
  const out = kinds.map((kind, i) => ({
    kind,
    u: r.u[0] + 10 + i * 20,
    v: r.v[1] - 3 - PLANES[kind].len / 2,
    heading: Math.PI / 2,
    livery: hs(`${base}#${a.id}:remote${i}`) % LIVERIES.length,
  }));
  out.push({
    kind: 'cargo',
    u: (c.u[0] + c.u[1]) / 2,
    v: c.v[1] - 3 - PLANES.cargo.len / 2,
    heading: Math.PI / 2,
    livery: 5,
  });
  return out;
}

// Everything moving or parked at airport `a` at time t (seconds): [{ kind, u, v, y, heading, pitch, livery, phase }],
// planes and their service vehicles. phase: 'approach', 'landing', 'taxi', 'parked', 'pushback', 'takeoff', 'climb'.
export function airportTraffic(a, base, t) {
  const out = [];
  for (const p of schedule(a.approach.dir)) {
    const state = gateState(p, t);
    if (!state) continue;
    const { pose, phase, leg: l } = state;
    const turn = Math.floor((t - p.arriveFrom) / CYCLE); // which turn round of this gate's we are in
    const livery = hs(`${base}#${a.id}:${p.gate}:${turn}`) % LIVERIES.length;
    const { len, span, body } = PLANES[p.kind];
    const at = (kind, u, v, heading = Math.PI / 2) => out.push({ kind, u, v, y: 0, heading, pitch: 0 });
    if (phase === 'parked') {
      // the fuel truck beside the wing, baggage carts by the hold, a tug waiting at the nose
      at('fuel', pose.u + span * 0.3, pose.v + len * 0.05);
      at('bags', pose.u - body - 1, pose.v - len * 0.2);
      at('tug', pose.u, pose.v + len / 2 + 1.2);
      at('crew', pose.u + 1, pose.v + len / 2 - 1, -Math.PI / 2); // at the nose, by the headset point
      at('crew', pose.u - body - 2, pose.v - len * 0.25); // loading the bags
    }
    if (l?.back) {
      const nose = len / 2 + 0.9; // the tug pushing at the nose
      at(
        'tug',
        pose.u + Math.cos(pose.heading) * nose,
        pose.v + Math.sin(pose.heading) * nose,
        pose.heading + Math.PI,
      );
      // a wing walker by the wing tip, watching the clearance
      const [c, s] = [Math.cos(pose.heading), Math.sin(pose.heading)];
      at('crew', pose.u - s * (span / 2 + 1), pose.v + c * (span / 2 + 1), pose.heading);
    }
    const { u, v, y, heading, pitch } = pose;
    out.push({ kind: p.kind, u, v, y, heading, pitch, livery, phase });
  }
  for (const p of parkedPlanes(a, base)) out.push({ ...p, y: 0, pitch: 0, phase: 'parked' });
  return out;
}

// The planes and vehicles of every airport round a street, in planet-wide tiles: [{ ...airportTraffic, gx, gy }].
export function planetTraffic(airports, base, t) {
  return airports.flatMap((a) =>
    airportTraffic(a, base, t).map((p) => ({ ...p, gx: mod(a.gx + p.u, PLANET_W), gy: a.gy + p.v })),
  );
}

// A plane or service vehicle as boxes in its own frame: x forward, y up from the ground under its wheels, z to its
// right, each { x, y, z, l, h, w, c } (centre; l along x, h up, w across; c a colour, or 'livery').
const WHITE = '#f1f1ee',
  GREY = '#c9ccd0',
  DARK = '#2a3644',
  GEAR = '#3a3f48';
export function vehicleParts(kind) {
  if (kind === 'crew') return CREW_PARTS;
  if (SERVICE[kind]) {
    const [l, w, h] = SERVICE[kind];
    const c = { tug: '#e8b030', fuel: '#f4f1e8', bags: '#8e959c' }[kind];
    return [
      { x: 0, y: h / 2 + 0.1, z: 0, l, h, w, c },
      {
        x: l * 0.3,
        y: h + 0.15,
        z: 0,
        l: l * 0.3,
        h: 0.3,
        w: w * 0.9,
        c: kind === 'fuel' ? '#d23a2a' : DARK,
      },
    ];
  }
  const P = PLANES[kind];
  const { len: L, span: S, body: D, height: Ht, gear: G } = P;
  const belly = G + D / 2; // the fuselage's middle
  const body = WHITE;
  const plane = { long: L, r: D / 2, y: belly }; // for the smooth style's rounded skin
  const parts = [
    { x: L * 0.03, y: belly, z: 0, l: L * 0.8, h: D, w: D, c: body, shape: 'fuselage', plane }, // fuselage
    { x: L * 0.46, y: belly - D * 0.05, z: 0, l: L * 0.08, h: D * 0.72, w: D * 0.75, c: body, shape: 'none' }, // nose
    {
      x: L * 0.475,
      y: belly + D * 0.18,
      z: 0,
      l: L * 0.03,
      h: D * 0.2,
      w: D * 0.6,
      c: DARK,
      shape: 'cockpit',
      plane,
    }, // cockpit windows
    { x: -L * 0.44, y: belly + D * 0.2, z: 0, l: L * 0.12, h: D * 0.55, w: D * 0.55, c: body, shape: 'none' }, // tail cone
    {
      x: -L * 0.41,
      y: (G + D * 0.9 + Ht) / 2,
      z: 0,
      l: L * 0.12,
      h: Ht - G - D * 0.9,
      w: 0.1,
      c: 'livery',
      shape: 'fin',
    }, // fin
    {
      x: L * 0.0,
      y: belly - D * 0.42,
      z: 0,
      l: L * 0.7,
      h: D * 0.12,
      w: D * 1.01,
      c: 'livery',
      shape: 'stripe',
      plane,
      off: -D * 0.42,
    }, // cheat line
  ];
  if (!P.cargo)
    parts.push({
      x: L * 0.05,
      y: belly + D * 0.2,
      z: 0,
      l: L * 0.7,
      h: D * 0.1,
      w: D * 1.02,
      c: DARK,
      shape: 'windows',
      plane,
      off: D * 0.2,
    }); // windows
  const wingY = P.high ? G + D * 0.95 : belly - D * 0.25;
  parts.push({
    x: L * 0.02,
    y: wingY,
    z: 0,
    l: L * 0.15,
    h: 0.12,
    w: S,
    c: GREY,
    shape: 'wing',
    sweep: P.high ? 0 : 0.6,
  }); // wings
  const tailY = P.high ? G + D * 0.9 + (Ht - G - D) * 0.9 : belly + D * 0.3;
  parts.push({ x: -L * 0.43, y: tailY, z: 0, l: L * 0.08, h: 0.08, w: S * 0.36, c: GREY, shape: 'wing' }); // tailplane
  for (const side of [-1, 1]) {
    const z = side * S * (P.high ? 0.17 : 0.18);
    if (P.high) {
      parts.push({
        x: L * 0.08,
        y: wingY - 0.05,
        z,
        l: L * 0.15,
        h: D * 0.35,
        w: D * 0.3,
        c: WHITE,
        shape: 'engine',
      }); // nacelle
      parts.push({
        x: L * 0.16,
        y: wingY - 0.05,
        z,
        l: 0.05,
        h: D * 1.2,
        w: D * 1.2,
        c: DARK,
        shape: 'propeller',
      }); // propeller disc
    } else
      parts.push({
        x: L * 0.1,
        y: wingY - D * 0.3,
        z,
        l: L * 0.14,
        h: D * 0.48,
        w: D * 0.48,
        c: GREY,
        shape: 'engine',
      }); // engine
    parts.push({ x: -L * 0.02, y: G / 2, z: side * D * 0.45, l: 0.3, h: G, w: 0.2, c: GEAR, shape: 'gear' }); // main gear
  }
  parts.push({ x: L * 0.36, y: G / 2, z: 0, l: 0.2, h: G, w: 0.15, c: GEAR, shape: 'gear' }); // nose gear
  return parts;
}
export const VEHICLE_KINDS = [...Object.keys(PLANES), ...Object.keys(SERVICE)];
