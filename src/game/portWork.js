// The work at a port's berths while a ship lies there (game/berths.js), a pure function of time like the ships: the
// cranes take a container ship's boxes off one by one and load others, or empty a barge's hold with grabs; trucks come
// out of the warehouse, stop under the cranes and take the cargo round into the warehouse's other door; loading arms
// reach over to a tanker's manifold; the gangway comes down and people walk off a ferry and then on. Every box is in
// one place at a time: aboard, on the hook, on its truck, or in the warehouse.
// Units: tiles along the quay (a) and out from it (d), blocks up from the quay (y), seconds. No DOM; nothing is saved.
import { hs } from './world.js';
import { portLayout, portDepth, warehouse, armsAt, gangwayAt, CRANE, ARM_Y, GANGWAY_Y } from './ports.js';
import { SHIPS, berthVisit, turnAt } from './berths.js';
import { portShips, BAYS, BOXES, HOLD, TIER } from './shipTraffic.js';

export const SEA = -1; // the water's middle level below the quay's paving, blocks (space.js CANAL, GROUND); `tide` comes on top
const BOX = { l: 3.2, h: 0.85, w: 0.75 };
const ROWS = 8; // boxes across a ship
const ROW = 0.8;
const BEAT = 30; // seconds a crane takes for one lift, there and back
const READY = 16; // seconds after a ship is moored, and before it casts off, without work
const CHANGE = 8; // seconds between unloading and loading
const LANE_D = -6.5; // the trucks' lane, between the cranes' legs
const HIGH = 8.8; // the hook's height as it runs along the boom: over every deck cargo, under the braces
const TROLLEY = 0.8;
const BED = 0.55; // a truck's
const TRUCK = { l: 4.8, w: 0.9, speed: 3, accel: 1.5 };
const LOAD_X = -0.65; // where its load sits, behind the cab
const ORE = '#5a4a3a';
const EMPTY = 0.12; // the share of a barge's load left when the grabs are done
const CLOTHES = ['#c0392b', '#2e6fb5', '#2f8a4c', '#e8b030', '#7a4a9a', '#3a3f48', '#f2f2ee', '#d9822b'];

const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const between = (p, q, x) => p + (q - p) * ease(x);
const rowD = (row) => (row - (ROWS - 1) / 2) * ROW;

// The lifts of a visit (none for a ferry): how many off, how many in all, and when lift j begins, in seconds of the visit.
export function liftsOf(v) {
  const room = v.castsOff - v.mooredAt - 2 * READY;
  const isBulk = v.kind === 'barge';
  if (!isBulk && v.kind !== 'container') return { n: 0, total: 0, isBulk, starts: () => Infinity };
  const n = isBulk ? Math.floor(room / BEAT) : Math.min(ROWS, Math.floor((room - CHANGE) / (2 * BEAT)));
  const total = isBulk ? n : 2 * n;
  const starts = (j) => v.mooredAt + READY + j * BEAT + (j >= n ? CHANGE : 0);
  return { n, total, isBulk, starts };
}

// A crane's hook during a lift, `tau` seconds in: { d, y } and whether it carries. It comes down over `from`, takes
// hold, hoists, runs over to `to`, sets down, and runs on to `next` ({ d, y }: where the load's top is).
const [DOWN, HELD, HOISTED, OVER, SET, FREE, UP] = [4, 5, 10, 16, 20, 21, 25];
function hookAt(tau, from, to, next) {
  if (tau < HELD) return { d: from.d, y: between(HIGH, from.y, tau / DOWN), carries: false };
  if (tau < HOISTED)
    return { d: from.d, y: between(from.y, HIGH, (tau - HELD) / (HOISTED - HELD)), carries: true };
  if (tau < OVER)
    return { d: between(from.d, to.d, (tau - HOISTED) / (OVER - HOISTED)), y: HIGH, carries: true };
  if (tau < SET) return { d: to.d, y: between(HIGH, to.y, (tau - OVER) / (SET - OVER)), carries: true };
  if (tau < UP) return { d: to.d, y: between(to.y, HIGH, (tau - FREE) / (UP - FREE)), carries: false };
  return { d: between(to.d, next.d, (tau - UP) / (BEAT - UP)), y: HIGH, carries: false };
}

// The trucks' way: out of the warehouse's west door, along the quay under the cranes, and in at its east door.
function truckWay(p) {
  const door = -portDepth(p) + 3.5;
  const [w0, w1] = warehouse(p);
  const [west, east] = [2, portLayout(p).yard.container[1] - 2];
  const corners = [[w0 + 4, door], [west, door], [west, LANE_D], [east, LANE_D], [east, door], [w1 - 4, door]]; // prettier-ignore
  const lens = corners
    .slice(1)
    .map((q, i) => Math.abs(q[0] - corners[i][0]) + Math.abs(q[1] - corners[i][1]));
  const length = lens.reduce((s, l) => s + l, 0);
  const at = (s) => {
    let i = 0;
    while (i < lens.length - 1 && s > lens[i]) s -= lens[i++];
    const [q, r] = [corners[i], corners[i + 1]];
    return [q[0] + ((r[0] - q[0]) * s) / lens[i], q[1] + ((r[1] - q[1]) * s) / lens[i]];
  };
  const axle = TRUCK.l * 0.35;
  return {
    length,
    toCrane: (a) => lens[0] + lens[1] + (a - west),
    pose(s) {
      const [back, front] = [at(s - axle), at(s + axle)];
      const heading = Math.atan2(front[1] - back[1], front[0] - back[0]);
      return { a: (back[0] + front[0]) / 2, d: (back[1] + front[1]) / 2, heading };
    },
  };
}
// How far a truck gets in t seconds from a standstill (and, backwards, how far off it is t seconds before it stops).
const driven = (t) => {
  const pull = TRUCK.speed / TRUCK.accel;
  return t < pull ? (TRUCK.accel * t * t) / 2 : TRUCK.speed * (t - pull / 2);
};

// What the cranes, trucks and boxes of one visit to the cargo berth do `since` seconds into it.
function cargoWork(p, base, i, turn, since, tide) {
  const out = [];
  const v = berthVisit(p, i, turn);
  const plan = portLayout(p);
  const { n, total, isBulk, starts } = liftsOf(v);
  const deck = SEA + tide + SHIPS[v.kind].hull;
  const slotY = deck + 0.05 + 2 * TIER; // the top of a box on a worked bay's upper tier
  const bed = { d: LANE_D, y: BED + (isBulk ? 1.3 : BOX.h) };
  const colour = (bay, row, isNew) =>
    BOXES[hs(`${base}#port${p.id}:${turn}:${bay}:${row}:${isNew}`) % BOXES.length];
  const way = truckWay(p);
  const load = isBulk ? 'ore' : 'crate';
  const isMoored = since >= v.mooredAt && since < v.castsOff;
  plan.cranes.forEach((crane, c) => {
    const isLoading = (j) => !isBulk && j >= n;
    const rowOf = (j) => (isLoading(j) ? total - 1 - j : j); // the last one off is the first back on
    const slot = (j) =>
      isBulk
        ? { d: v.moor + ((j % 3) - 1) * 0.9, y: deck + 0.3 + 1 - (j / total) * (1 - EMPTY) }
        : { d: v.moor + rowD(rowOf(j)), y: slotY };
    const paint = (j) => (isBulk ? ORE : colour(c, rowOf(j), isLoading(j)));
    // the crane: idle with its trolley over the lane, or at lift j
    let hook = { d: LANE_D, y: HIGH, carries: false };
    if (isMoored) {
      const lead = 6; // seconds before the first lift that the trolley sets out
      if (since < starts(0)) hook.d = between(LANE_D, slot(0).d, (since - starts(0) + lead) / lead);
      for (let j = 0; j < total; j++) {
        const tau = since - starts(j);
        if (tau < 0) break;
        const [from, to] = isLoading(j) ? [bed, slot(j)] : [slot(j), bed];
        const next = j + 1 < total && !isLoading(j + 1) ? slot(j + 1) : bed;
        hook = hookAt(Math.min(tau, BEAT), from, to, next);
        if (hook.carries)
          out.push({
            kind: load,
            a: crane,
            d: hook.d,
            y: hook.y - (isBulk ? 1.1 : BOX.h),
            heading: 0,
            c: paint(j),
          });
      }
    }
    out.push({ kind: 'trolley', a: crane, d: hook.d, y: CRANE.boom - TROLLEY, heading: 0 });
    out.push({ kind: isBulk ? 'grab' : 'spreader', a: crane, d: hook.d, y: hook.y, heading: 0 });
    const top = hook.y + (isBulk ? 0.4 : 0.2);
    out.push({ kind: 'ropes', a: crane, d: hook.d, y: top, heading: 0, stretch: CRANE.boom - TROLLEY - top });
    // its trucks: one a lift, there before the box comes down on it or is lifted off
    for (let j = 0; j < total; j++) {
      const [stops, leaves] = isLoading(j)
        ? [starts(j) - 1, starts(j) + HELD + 2]
        : [starts(j) + OVER - 2, starts(j) + FREE + 1];
      const stand = way.toCrane(crane - LOAD_X);
      const s =
        stand + (since < stops ? -driven(stops - since) : since > leaves ? driven(since - leaves) : 0);
      if (s < TRUCK.l / 2 || s > way.length - TRUCK.l / 2) continue;
      const pose = way.pose(s);
      out.push({ kind: 'truck', ...pose, y: 0 });
      const isLaden = isLoading(j) ? since < starts(j) + HELD : since >= starts(j) + SET;
      if (!isLaden) continue;
      const [x, z] = [Math.cos(pose.heading), Math.sin(pose.heading)];
      out.push({
        kind: load,
        a: pose.a + x * LOAD_X,
        d: pose.d + z * LOAD_X,
        y: BED,
        heading: pose.heading,
        c: paint(j),
      });
    }
  });
  return out;
}

// What a ship carries that is worked: the upper boxes of a container ship's worked bays, or a barge's load. `berth`: whose ship it
// is aboard, as it moves with it.
function deckLoad(p, base, ship, tide) {
  const { visit: v, since, turn } = ship;
  const [c, s] = [Math.cos(ship.heading), Math.sin(ship.heading)];
  const on = (x, z) => ({
    a: ship.a + c * x - s * z,
    d: ship.d + s * x + c * z,
    heading: ship.heading,
    berth: ship.berth,
  });
  const deck = SEA + tide + SHIPS[ship.kind].hull;
  const { n, total, starts } = liftsOf(v);
  if (ship.kind === 'barge') {
    const isWorked = portLayout(p).berths[ship.berth].kind !== 'ferry'; // only where there are cranes
    const lifts = isWorked ? Math.max(0, Math.min(total, (since - starts(0) - HELD) / BEAT)) : 0;
    return [{ kind: 'heap', ...on(HOLD.x, 0), y: deck + 0.24, stretch: 1 - (lifts / total) * (1 - EMPTY) }];
  }
  if (ship.kind !== 'container') return [];
  const out = [];
  BAYS.filter((b) => b.worked).forEach((bay, k) => {
    for (let row = 0; row < ROWS; row++) {
      const isMoved = row < n;
      const isOld = !isMoved || since < starts(row) + HELD;
      const isNew = isMoved && since >= starts(total - 1 - row) + SET;
      if (!isOld && !isNew) continue;
      const paint = BOXES[hs(`${base}#port${p.id}:${turn}:${k}:${row}:${isNew}`) % BOXES.length];
      out.push({ kind: 'crate', ...on(bay.x, rowD(row)), y: deck + 0.05 + bay.tiers * TIER, c: paint });
    }
  });
  return out;
}

// The tanker's loading arms: upright, or down over the manifold while it lies there, rising and falling with it.
const ARM_TIME = 12;
const ARM_L = 3.9;
const lowered = (since, v) => ease(Math.min(since - v.mooredAt - 4, v.castsOff - 4 - since) / ARM_TIME);
function armWork(p, i, turn, since, tide) {
  const v = berthVisit(p, i, turn);
  const pitch = between(1.45, Math.asin(tide / ARM_L), lowered(since, v));
  return armsAt(p).map((a) => ({
    kind: 'arm', a, d: -1.15, y: ARM_Y, heading: Math.PI / 2, pitch,
  })); // prettier-ignore
}

// The terminal's gangway: its end section comes down to the ship, whatever the tide, and people walk off for the first half, then on.
const PACE = 0.42; // tiles a second
const WALK = 13.2; // tiles from the terminal's wall into the ship
const APART = 1.3; // tiles between two people
const BRIDGE = { d: -1, l: 1.44 }; // the end section: where it hangs, and its length
function ferryWork(p, base, i, turn, since, tide) {
  const v = berthVisit(p, i, turn);
  const a = gangwayAt(p);
  const isServed = SHIPS[v.kind].decks !== undefined;
  const down = isServed ? lowered(since, v) : 0;
  const out = [
    {
      kind: 'bridge',
      a,
      d: BRIDGE.d,
      y: GANGWAY_Y,
      heading: Math.PI / 2,
      pitch: (1 - down) * 1.2 + down * Math.asin(tide / BRIDGE.l),
    },
  ];
  if (!isServed) return out;
  const [from, to] = [v.mooredAt + ARM_TIME + 6, v.castsOff - ARM_TIME - 6];
  const half = (from + to) / 2;
  for (const [starts, ends, isOff] of [
    [from, half, true],
    [half, to, false],
  ]) {
    // prettier-ignore
    const people = Math.floor(((ends - starts) * PACE - WALK) / APART);
    for (let k = 0; k < people; k++) {
      const walked = (since - starts) * PACE - k * APART;
      if (walked <= 0 || walked >= WALK) continue;
      const seed = hs(`${base}#port${p.id}:walk${turn}:${isOff}:${k}`);
      const d = isOff ? 0.4 - walked : 0.4 - WALK + walked;
      out.push({
        kind: 'passenger',
        a: a + (k % 2 ? 0.3 : -0.3) + ((seed % 10) - 5) / 50,
        d,
        y: GANGWAY_Y + tide * clamp((d - BRIDGE.d) / BRIDGE.l),
        heading: isOff ? -Math.PI / 2 : Math.PI / 2,
        c: CLOTHES[seed % CLOTHES.length],
      });
    }
  }
  return out;
}

// Everything at work at port p at time t, in its frame: [{ kind, a, d, y, heading, pitch?, stretch?, c? }]. `pitch`
// raises its front, `stretch` is how tall a model one block high is, `c` its own colour, `berth` whose ship it is aboard.
// `tide`: how high the sea stands over its middle level (tide.js); ships at the quay rise with it, and the work follows them.
export function portWork(p, base, t, tide = 0) {
  const out = portShips(p, base, t).flatMap((ship) => deckLoad(p, base, ship, tide));
  portLayout(p).berths.forEach((b, i) => {
    const turn = turnAt(p, i, t);
    const since = t - berthVisit(p, i, turn).start;
    if (b.kind === 'container' || b.kind === 'cargo') out.push(...cargoWork(p, base, i, turn, since, tide));
    if (b.kind === 'tanker') out.push(...armWork(p, i, turn, since, tide));
    if (b.kind === 'cruise' || b.kind === 'ferry') out.push(...ferryWork(p, base, i, turn, since, tide));
  });
  return out;
}

// The models, as boxes in their own frame like shipParts: x forward, y up from where they stand, 'own' their colour.
const METAL = '#8e959c',
  DARK = '#2a2d33',
  YELLOW = '#e8b030';
const box = (x, y, z, l, h, w, c) => ({ x, y: y + h / 2, z, l, h, w, c }); // y: its underside
const WORK_PARTS = {
  crate: [box(0, 0, 0, BOX.l, BOX.h, BOX.w, 'own')],
  ore: [box(0, 0, 0, 2.6, 0.55, 0.75, 'own'), box(0, 0.55, 0, 1.7, 0.25, 0.5, 'own')],
  heap: [box(0, 0, 0, HOLD.l, 0.7, HOLD.w, ORE), box(0, 0.7, 0, HOLD.l - 2, 0.3, HOLD.w * 0.6, ORE)],
  truck: [
    box(0, 0.35, 0, TRUCK.l, 0.2, 0.7, DARK), // the frame
    box(TRUCK.l / 2 - 0.55, 0.35, 0, 1.1, 1.05, TRUCK.w, 'own'), // the cab
    box(TRUCK.l / 2 - 0.2, 0.9, 0, 0.42, 0.4, TRUCK.w * 1.02, DARK), // its windscreen
    ...[-1.9, -1.2, 1.6].map((x) => box(x, 0, 0, 0.42, 0.42, TRUCK.w * 0.96, '#16181c')), // wheels
  ],
  trolley: [box(0, 0, 0, 1, TROLLEY, 1.2, DARK)],
  ropes: [-0.35, 0.35].flatMap((x) => [-0.2, 0.2].map((z) => box(x, 0, z, 0.05, 1, 0.05, DARK))),
  spreader: [box(0, 0, 0, BOX.l, 0.2, 0.5, YELLOW)],
  grab: [
    box(0, 0, 0, 1, 0.4, 0.9, YELLOW),
    box(-0.45, -0.7, 0, 0.5, 0.75, 1, DARK),
    box(0.45, -0.7, 0, 0.5, 0.75, 1, DARK),
  ],
  arm: [box(2, -0.1, 0, 4, 0.22, 0.22, METAL), box(ARM_L, -0.75, 0, 0.25, 0.75, 0.25, YELLOW)],
  bridge: [box(BRIDGE.l / 2, -0.15, 0, BRIDGE.l, 0.15, 1.3, METAL)],
  passenger: [
    box(0, 0, 0, 0.14, 0.3, 0.2, '#2a3040'),
    box(0, 0.3, 0, 0.18, 0.22, 0.28, 'own'),
    box(0, 0.52, 0, 0.13, 0.08, 0.13, '#e8c8a8'),
    box(0, 0.58, 0, 0.14, 0.03, 0.14, '#3a2a20'),
  ],
};
export const WORK_KINDS = Object.keys(WORK_PARTS);
export const workParts = (kind) => WORK_PARTS[kind];
export const TRUCK_PAINT = '#f2f2ee';
