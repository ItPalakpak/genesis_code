// Ships at the ports (game/ports.js), on a timetable that is a pure function of time, like the planes and trains:
// every street works out the same ships. Each berth takes one vessel a CYCLE, and the berths are a third of a cycle
// apart. A ship comes in from the open sea on its berth's inbound lane, swings round in a wide turn just outside the
// basin mouth (a long hull cannot turn inside it without its bow sweeping the quay), then is crabbed sideways onto
// the berth by two tugs. It lies there loading or unloading, is crabbed off again and turns out to sea on its
// outbound lane, the tugs seeing it out. Berths take turns between kinds: container ships and barges pushed by
// their pushers at the container berth, tankers and tank barges at the tanker berth, cruise ships and ferries at the
// terminal. Units: tiles along the quay (a) and out from it (d), blocks up; 1 tile = 3 m. No DOM; nothing is saved.
import { hs } from './world.js';
import { planetPorts, portLayout, portDepth, fromPort, SEA_OUT } from './ports.js';

// Vessel kinds: length, beam, hull height above the water, draught, and what rides on deck.
export const SHIPS = {
  container: { len: 48, beam: 7.5, hull: 2.2, draft: 1.2, label: 'container ship' },
  tanker: { len: 44, beam: 7, hull: 1.8, draft: 1.4, label: 'tanker' },
  cruise: { len: 46, beam: 7.8, hull: 2.4, draft: 1, decks: 5, label: 'cruise ship' },
  ferry: { len: 32, beam: 6, hull: 2, draft: 0.9, decks: 3, label: 'ferry' }, // 96 m
  barge: { len: 32, beam: 4.5, hull: 0.9, draft: 0.8, label: 'barge with its pusher' }, // 26 m of pusher included
  tug: { len: 8, beam: 3, hull: 1.1, draft: 0.6, label: 'tug' },
};
export const HULLS = ['#1a2a4a', '#8a2a24', '#2a5a3a', '#3a3f48', '#c9a030'];
const mod = (v, n) => ((v % n) + n) % n;
export const CYCLE = 1080; // seconds (18 minutes): one vessel per berth
const SPEED = { lane: 2.4, turn: 0.8, crab: 0.16 }; // tiles a second: 14 knots out at sea, a slow crawl alongside
const R = 18; // turning radius, tiles
const CLEAR = 20; // the turn ends this far out (past the breakwaters): no corner of the hull sweeps over them or the quay

// A leg of a voyage: along `pts` (in a, d) from speed v0 to v1, the bow along the path, or, when `crab`, keeping
// `heading` while moving sideways. A stop: { hold: seconds }.
function leg(pts, v0, v1, extra = {}) {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const length = lens.reduce((s, l) => s + l, 0);
  return { pts, lens, length, v0, v1, time: (2 * length) / (v0 + v1), ...extra };
}
function onLeg(l, tau) {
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
// A quarter circle round (ca, cd) of radius R from angle t0 to t1, as points.
const arc = (ca, cd, t0, t1) =>
  Array.from({ length: 13 }, (_, i) => {
    const t = t0 + ((t1 - t0) * i) / 12;
    return [ca + R * Math.cos(t), cd + R * Math.sin(t)];
  });

// One berth's visit: the legs in and out and how long it lies alongside. `ab` is the berth's middle, `depth` the
// basin's, `kind` the vessel. `side` +1: it comes in west of the berth (the start of the quay) and lies heading
// along the quay; -1, mirrored, for the last berth, so each end berth swings away from its own breakwater.
function visit(ab, depth, kind, side) {
  const ship = SHIPS[kind];
  const moor = 0.4 + ship.beam / 2; // its middle, alongside the fenders
  const far = depth * SEA_OUT - ship.len / 2 - 1; // where ships come into sight and go, bow inside the port waters
  const turnAt = CLEAR + R; // where the turn starts and ends, out from the quay
  const heading = side > 0 ? 0 : Math.PI; // lying alongside
  const line = (p, q) => [p, q];
  const inbound = [
    leg(line([ab - side * R, far], [ab - side * R, turnAt]), SPEED.lane, SPEED.turn),
    // swing round (ab, turnAt) from heading in toward the quay to heading along it
    leg(
      arc(ab, turnAt, side > 0 ? Math.PI : 0, side > 0 ? 1.5 * Math.PI : -Math.PI / 2),
      SPEED.turn,
      SPEED.turn,
    ),
    leg(line([ab, CLEAR], [ab, moor]), SPEED.crab, 0.01, { crab: true, heading, tugs: true }),
  ];
  const outbound = [
    leg(line([ab, moor], [ab, CLEAR]), 0.01, SPEED.crab, { crab: true, heading, tugs: true }),
    leg(arc(ab, turnAt, -Math.PI / 2, side > 0 ? 0 : -Math.PI), SPEED.turn, SPEED.turn, { tugs: true }),
    leg(line([ab + side * R, turnAt], [ab + side * R, far]), SPEED.turn, SPEED.lane),
  ];
  const time = (legs) => legs.reduce((s, l) => s + l.time, 0);
  return { kind, heading, inbound, outbound, inTime: time(inbound), outTime: time(outbound) };
}

// Where along `legs` a vessel is `tau` seconds in: its pose and leg, or null past the end.
function along(legs, tau) {
  for (const l of legs) {
    if (tau <= l.time) return { ...onLeg(l, tau), leg: l };
    tau -= l.time;
  }
  return null;
}

// Every vessel at port p at time t: [{ kind, a, d, heading, hull, phase }] in the port's frame. phase: 'arriving',
// 'berthing' (the tugs pushing it in), 'moored', 'unberthing', 'leaving'.
export function portTraffic(p, base, t) {
  const plan = portLayout(p);
  const depth = portDepth(p);
  const out = [];
  plan.berths.forEach((b, i) => {
    const start = (i * CYCLE) / plan.berths.length;
    const turn = Math.floor((t - start) / CYCLE);
    const since = t - start - turn * CYCLE;
    const kind = b.visitors[mod(turn, b.visitors.length)]; // the berth's vessels in turn (portLayout)
    const v = visit((b.a[0] + b.a[1]) / 2, depth, kind, i === plan.berths.length - 1 ? -1 : 1);
    const hull = HULLS[hs(`${base}#port${p.id}:${i}:${turn}`) % HULLS.length];
    let pose, phase;
    if (since < v.inTime) {
      pose = along(v.inbound, since);
      phase = pose.leg.tugs ? 'berthing' : 'arriving';
    } else if (since < CYCLE - v.outTime) {
      pose = { a: (b.a[0] + b.a[1]) / 2, d: 0.4 + SHIPS[kind].beam / 2, heading: v.heading };
      phase = 'moored';
    } else {
      pose = along(v.outbound, since - (CYCLE - v.outTime));
      phase = pose?.leg.tugs ? 'unberthing' : 'leaving';
    }
    if (!pose) return;
    out.push({ kind, a: pose.a, d: pose.d, heading: pose.heading, hull, phase, berth: i });
    if (phase === 'berthing' || phase === 'unberthing') {
      // two tugs on the seaward side, near bow and stern, pushing it in or holding it off
      const { len, beam } = SHIPS[kind];
      const [c, s] = [Math.cos(pose.heading), Math.sin(pose.heading)];
      const out1 = c >= 0 ? 1 : -1; // the hull's side facing the open sea (+d)
      const [na, nd] = [-s * out1, c * out1];
      for (const along of [-len / 3, len / 3]) {
        const off = beam / 2 + SHIPS.tug.beam / 2 + 0.4;
        out.push({
          kind: 'tug',
          a: pose.a + c * along + na * off,
          d: pose.d + s * along + nd * off,
          heading: Math.atan2(-nd, -na), // nose against the hull
          hull: '#d23a2a',
          phase,
          berth: i,
        });
      }
    }
  });
  return out;
}

// Vessels of every port of a planet, in planet-wide tiles: [{ ...portTraffic, gx, gy, mapHeading }].
export function planetShips(base, t, ports = planetPorts(base)) {
  return ports.flatMap((p) =>
    portTraffic(p, base, t).map((v) => {
      const at = fromPort(p, v.a, v.d);
      const ahead = fromPort(p, v.a + Math.cos(v.heading), v.d + Math.sin(v.heading));
      return {
        ...v,
        gx: at.gx,
        gy: at.gy,
        mapHeading: Math.atan2(ahead.gy - at.gy, ahead.gx - at.gx),
        port: p,
      };
    }),
  );
}

// A vessel as boxes in its own frame: x toward the bow, y up from the waterline, z to starboard, each
// { x, y, z, l, h, w, c } (centre; c a colour, or 'hull' for the vessel's own hull colour; `shape`: its rounded form, three/smoothVehicles.js).
const WHITE = '#f2f2ee',
  DECK = '#8a8a90',
  DARK = '#2a3644',
  RED = '#c0392b',
  BOXES = ['#c0392b', '#2e6fb5', '#2f8a4c', '#e8b030', '#7a4a9a', '#d9822b', '#8a8a90', '#1a2a4a'];
export function shipParts(kind) {
  const { len: L, beam: B, hull: Hh, draft: Dr, decks = 0 } = SHIPS[kind];
  const hullH = Hh + Dr;
  const parts = [
    { x: -L * 0.06, y: (Hh - Dr) / 2, z: 0, l: L * 0.88, h: hullH, w: B, c: 'hull', shape: 'hull' }, // the hull
    {
      x: L * 0.44,
      y: (Hh - Dr) / 2 + 0.1,
      z: 0,
      l: L * 0.12,
      h: hullH - 0.2,
      w: B * 0.62,
      c: 'hull',
      shape: 'none',
    }, // the bow
    { x: -L * 0.06, y: Hh, z: 0, l: L * 0.86, h: 0.08, w: B * 0.96, c: DECK, shape: 'deck' }, // the deck
    { x: -L * 0.06, y: 0.05, z: 0, l: L * 0.88, h: 0.12, w: B * 1.01, c: RED, shape: 'belt' }, // boot-top at the waterline
  ];
  const bridge = (x, l, h, w = B * 0.9) => {
    parts.push({ x, y: Hh + h / 2, z: 0, l, h, w, c: WHITE });
    parts.push({ x: x + l * 0.3, y: Hh + h - 0.4, z: 0, l: l * 0.4, h: 0.25, w: w * 1.02, c: DARK }); // its windows
  };
  if (kind === 'container') {
    bridge(-L * 0.4, L * 0.1, 4);
    parts.push({ x: -L * 0.46, y: Hh + 2.6, z: 0, l: L * 0.04, h: 1.6, w: B * 0.3, c: RED }); // funnel
    for (let bay = 0; bay < 9; bay++) {
      const tiers = 1 + ((bay * 7) % 3);
      parts.push({
        x: -L * 0.3 + bay * L * 0.075,
        y: Hh + (tiers * 0.87) / 2 + 0.05,
        z: 0,
        l: L * 0.07,
        h: tiers * 0.87,
        w: B * 0.85,
        c: BOXES[(bay * 3) % BOXES.length],
        shape: 'containers',
      });
    }
  } else if (kind === 'tanker') {
    bridge(-L * 0.4, L * 0.1, 3.4);
    parts.push({ x: -L * 0.46, y: Hh + 2.2, z: 0, l: L * 0.04, h: 1.4, w: B * 0.3, c: DARK }); // funnel
    parts.push({ x: L * 0.05, y: Hh + 0.3, z: 0, l: L * 0.7, h: 0.25, w: 0.3, c: '#9aa3ab' }); // the pipe run
    parts.push({ x: L * 0.0, y: Hh + 0.6, z: 0, l: 0.6, h: 0.9, w: B * 0.7, c: '#9aa3ab' }); // the manifold
  } else if (kind === 'cruise' || kind === 'ferry') {
    for (let i = 0; i < decks; i++) {
      const l = L * (0.78 - i * 0.07),
        w = B * (0.95 - i * 0.05);
      parts.push({ x: -L * 0.06 - i * L * 0.02, y: Hh + i + 0.5, z: 0, l, h: 1, w, c: WHITE });
      parts.push({
        x: -L * 0.06 - i * L * 0.02,
        y: Hh + i + 0.55,
        z: 0,
        l: l * 1.002,
        h: 0.3,
        w: w * 1.01,
        c: DARK,
      }); // windows
    }
    parts.push({
      x: -L * 0.25,
      y: Hh + decks + 0.8,
      z: 0,
      l: L * 0.06,
      h: 1.6,
      w: B * 0.35,
      c: kind === 'cruise' ? RED : '#2e6fb5',
    });
    if (kind === 'cruise')
      for (const side of [-1, 1])
        parts.push({
          x: L * 0.0,
          y: Hh + 1.6,
          z: side * (B * 0.5 + 0.1),
          l: L * 0.5,
          h: 0.5,
          w: 0.2,
          c: '#e8b030',
        }); // lifeboats
  } else if (kind === 'barge') {
    parts.push({ x: -L * 0.05, y: Hh + 0.5, z: 0, l: L * 0.7, h: 1, w: B * 0.8, c: '#5a4a3a' }); // the cargo
    // the pusher, nosed up to the barge's stern (its last 6 tiles), with a tall wheelhouse to see over the load
    parts.push({ x: -L / 2 + 3, y: (Hh - Dr) / 2 + 0.15, z: 0, l: 6, h: hullH, w: B * 0.85, c: '#2a2d33' });
    parts.push({ x: -L / 2 + 2.4, y: Hh + 1.35, z: 0, l: 2, h: 2.4, w: B * 0.5, c: WHITE });
    parts.push({ x: -L / 2 + 2.8, y: Hh + 2.25, z: 0, l: 0.8, h: 0.3, w: B * 0.52, c: DARK });
  } else if (kind === 'tug') {
    bridge(L * 0.05, L * 0.3, 1.3, B * 0.6);
    parts.push({ x: 0, y: Hh * 0.6, z: 0, l: L, h: 0.4, w: B * 1.06, c: '#16181c', shape: 'fender' }); // the rubber fender
  }
  return parts;
}
export const SHIP_KINDS = Object.keys(SHIPS);
