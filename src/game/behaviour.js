// What characters do, as activities with a start, a middle and an end, so nobody loops one action forever.
// An activity is `c.act = { kind, phase, start, until, … }` in world ticks. Kinds:
//   idle  — stand, look round or stretch for a few ticks, then something else
//   walk  — follow a route to a destination; on the way a swimmer wades in, swims and climbs out, a rower rows
//   run   — away from a fight at a run, then 'breath': stop and catch their breath
//   fight — square up and trade blows for a few ticks (sim.js resolves it), then 'recover' or run
//   fly   — 'takeoff', 'cruise' over the rooftops, 'land', then stand
// The same kind never follows itself; every activity has a length or a destination and a limit. Destinations keep
// to the way a character was heading and avoid places it just left (goalScore), so nobody paces back and forth.
// At the water a walker stops at the edge before wading in, and shakes off after climbing out (`act.hold`).
// Pure: the simulation (sim.js) moves characters and calls these to decide and to describe what they are doing.
import { hs } from './world.js';
import { onWater } from './figure.js';

export const FLYING_SYSTEMS = new Set(['mana', 'psi', 'qi', 'div', 'void']);
export const canFly = (c) => FLYING_SYSTEMS.has(c.ps);
// Fixed per character: half swim across water, the other half take a little boat.
export const swims = (c) => hs(c.name + ':swims') % 2 === 0;

export const LENGTH = {
  idle: [2, 5],
  breath: [2, 3],
  recover: [2, 2],
  exchange: [2, 4],
  takeoff: 2,
  land: 2,
  walkLimit: 120, // ticks: a walk or flight that has not arrived by then ends anyway (a long detour at a walk is ~60)
};
const IDLE_WAYS = ['stand', 'look', 'stretch'];
const between = (rand, [lo, hi]) => lo + Math.floor(rand() * (hi - lo + 1));

export const idle = (frame, rand, after = null) => ({
  kind: 'idle',
  phase: IDLE_WAYS[Math.floor(rand() * IDLE_WAYS.length)],
  start: frame,
  until: frame + between(rand, LENGTH.idle),
  after,
});
export const walkTo = (frame, x, y) => ({
  kind: 'walk',
  phase: 'go',
  start: frame,
  until: frame + LENGTH.walkLimit,
  x,
  y,
});
export const runTo = (frame, x, y) => ({
  kind: 'run',
  phase: 'go',
  start: frame,
  until: frame + LENGTH.walkLimit,
  x,
  y,
});
export const flyTo = (frame, x, y) => ({
  kind: 'fly',
  phase: 'takeoff',
  start: frame,
  until: frame + LENGTH.takeoff,
  x,
  y,
});
export const fightWith = (frame, foe, rand, lead) => ({
  kind: 'fight',
  phase: 'exchange',
  start: frame,
  until: frame + between(rand, LENGTH.exchange),
  foe,
  lead,
});
export const pause = (frame, phase, rand) => ({
  kind: 'idle',
  phase,
  start: frame,
  until: frame + between(rand, LENGTH[phase]),
  after: phase,
});

// What to do after an activity ends, at a place, never the same kind twice in a row: set off somewhere (on foot, or
// flying for those who can, on the street), or stand a while. `goal` is a destination already picked, or null.
export function nextActivity(c, frame, rand, { street, goal }) {
  const last = c.act?.kind;
  if (goal && last !== 'walk' && last !== 'fly') {
    if (street && canFly(c) && rand() < 0.3) return flyTo(frame, goal.x, goal.y);
    return walkTo(frame, goal.x, goal.y);
  }
  return idle(frame, rand, last);
}

// How a single step looks: walking, running, flying, or (onto, across and out of water) wading in, swimming,
// climbing out, or rowing for those who take a boat.
export function stepMotion(c, fromCell, toCell, kind) {
  if (kind === 'fly') return 'fly';
  const wetFrom = onWater(fromCell),
    wetTo = onWater(toCell);
  if (wetFrom || wetTo) {
    if (!swims(c)) return 'row';
    if (!wetFrom) return 'wadeIn';
    if (!wetTo) return 'climbOut';
    return 'swim';
  }
  return kind === 'run' ? 'run' : 'walk';
}

// How high a flyer is at world time t: 0 on the ground, 1 at cruising height, easing up on take-off and down on landing.
export function flightHeight(c, t) {
  const a = c.act;
  if (!a || a.kind !== 'fly') return 0;
  const share = Math.max(0, Math.min(1, (t - a.start) / Math.max(1, a.until - a.start)));
  const ease = share * share * (3 - 2 * share);
  if (a.phase === 'takeoff') return ease;
  if (a.phase === 'land') return 1 - ease;
  return 1;
}

// Where to go next should feel like a walk, not a shuttle: keep roughly the way the character was heading and never
// go back to somewhere it just left. Higher is better; -Infinity rules a spot out. `strict` false drops the heading
// rule (for a dead end), but never the memory.
const RECENT = 4; // places remembered
const NEAR_RECENT = 3; // tiles: closer than this to a remembered place counts as going back
export function goalScore(c, spot, strict = true) {
  const dx = spot.x - c.x,
    dy = spot.y - c.y,
    d = Math.hypot(dx, dy);
  if (d < 2) return -Infinity;
  if ((c.recent ?? []).some((r) => Math.hypot(r.x - spot.x, r.y - spot.y) < NEAR_RECENT)) return -Infinity;
  const h = c.heading;
  const ahead = h ? (dx * h.x + dy * h.y) / d : 0; // -1 straight back … 1 straight on
  if (strict && ahead < -0.2) return -Infinity;
  return ahead + d / 10;
}

// Remembers a journey from `from` to `to`: the way it heads, and the place it left.
export function remember(c, from, to) {
  const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  c.heading = { x: (to.x - from.x) / d, y: (to.y - from.y) / d };
  c.recent = [...(c.recent ?? []), { x: from.x, y: from.y }].slice(-RECENT);
}
