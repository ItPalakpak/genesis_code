// Simulation: fights and the per-tick world update. No DOM; functions return story lines for the UI to log.
import { duel, tierLabel, W, H, FLAV } from './world.js';
import { onWater } from './figure.js';
import { state, characters, fullName, tell, tileTaken } from './state.js';
import { advance } from './story.js';
import { PACE, startStep, stepDone } from './motion.js';
import { findPath, nearestOpen, tileCost } from './paths.js';
import { solidsOf } from './solids.js';
import {
  idle,
  walkTo,
  runTo,
  fightWith,
  pause,
  nextActivity,
  stepMotion,
  goalScore,
  remember,
  LENGTH,
} from './behaviour.js';

export const HURT_TICKS = 4;

export const pickIndex = (list) => Math.floor(Math.random() * list.length);
export const pick = (list) => list[pickIndex(list)];
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// `cause` says why they fought ('brawl', 'challenge', 'hunt'); the story chronicle keeps it.
export function fight(a, b, cause = 'brawl') {
  const gap = a.t - b.t;
  const { aWins, big } = duel(a.t, b.t, Math.random());
  const winner = aWins ? a : b;
  const loser = winner === a ? b : a;
  loser.hurt = HURT_TICKS;
  // someone in the air stays up and lands by themselves; the player's own characters stand ready
  if (!flying(loser)) {
    if (held(loser)) loser.act = null;
    else runFrom(loser, winner);
  }
  if (!flying(winner)) winner.act = held(winner) ? null : pause(state.frame, 'recover', Math.random);
  if (cause === 'hunt') endHunt(winner, loser, big);

  const w = fullName(winner);
  const l = fullName(loser);
  const wt = tierLabel(winner.t);
  const lt = tierLabel(loser.t);
  tell('fight', a, b, { winner: winner.id, loser: loser.id, gap: Math.abs(gap), big, cause });
  const place = state.view.name;
  if (big) {
    return pick([
      `${w} did not so much fight as end the matter. Across a gulf of ${Math.abs(gap)} tiers (${wt} against ${lt}), ${l} never stood a chance, and ${place} fell silent.`,
      `${l} raised a hand, and ${w} brushed it aside like dust. The difference between ${wt} and ${lt} was not a contest but a verdict.`,
    ]);
  }
  return pick([
    `${w} and ${l} clashed above ${place}, ${wt} against ${lt}. For a long moment the outcome hung in the balance, until ${winner.name} found the opening and drove ${loser.name} back.`,
    `Steel, spell and will collided as ${w} overpowered ${l}. ${loser.name} withdrew, bruised but alive, with a grudge to carry.`,
  ]);
}

// Faction -1 (the hero and Independents) is a rival to everyone; anyone with relation -2 or lower attacks the hero.
const HUNTS_AT = -2; // relation at or below which a character hunts the controlled one
// A hunt has an end: a hunter who wins has had their revenge, and one beaten decisively gives it up. A close loss
// only sends them off to try again.
function endHunt(winner, loser, big) {
  if (hunts(winner, loser)) winner.rel = HUNTS_AT + 1;
  else if (hunts(loser, winner) && big) loser.rel = HUNTS_AT + 1;
}
// Whether `a` is hunting `b`: only the controlled character is hunted, and the hero never hunts by themselves.
const hunts = (a, b) => a.rel <= HUNTS_AT && b === state.controlled && !a.hero;
const rivals = (a, b) => a.f !== b.f || a.f < 0 || hunts(a, b) || hunts(b, a);
const causeOf = (a, b) => (hunts(a, b) || hunts(b, a) ? 'hunt' : 'brawl');
const adjacent = (a, b) => Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1;

const FLEE_TILES = 5;
const WANDER_TILES = 7;
const FIGHT_CHANCE = 0.2; // per tick at tempo 1, for two free rivals standing side by side
const SWIM_MOTIONS = new Set(['swim', 'row', 'wadeIn', 'climbOut']);
const flying = (c) => c.act?.kind === 'fly';
const fighting = (c) => c.act?.kind === 'fight';
// The player decides what these do: the controlled character, and the hero even while someone else is possessed.
const held = (c) => c === state.controlled || Boolean(c.hero);

// Destinations are saved as tx/ty, so a walk, run or flight carries on after a reload.
function syncTarget(c) {
  const a = c.act;
  const going = a && (a.kind === 'walk' || a.kind === 'run' || a.kind === 'fly');
  c.tx = going ? a.x : null;
  c.ty = going ? a.y : null;
}

// An open tile near (x, y), clamped to the map.
const openNear = (x, y) => nearestOpen(state.view, clamp(x, 0, W - 1), clamp(y, 0, H - 1));

// Moves `c` a step to (x, y), on foot round what stands there (game/solids.js), in the air straight over it.
export function stepTo(c, x, y, ticks, motion) {
  const solids = solidsOf(state.view);
  const [from, to] = [c.y * W + c.x, y * W + x];
  const straight = () => ({ path: [solids.place(from), solids.place(to)] });
  const way = solids && ((motion !== 'fly' && solids.route(from, to)) || straight());
  startStep(c, x, y, state.frame, ticks, motion, way);
  takePlace(c);
}

// Where each character stands on their tile: clear of lamps, benches and flowers.
function takePlace(c) {
  c.spot = solidsOf(state.view)?.place(c.y * W + c.x); // none where nothing is in the way: the tile's middle
}
export const takePlaces = () => characters().forEach(takePlace);
const openSky = (i) => solidsOf(state.view)?.openSky(i) ?? true;

// The loser of a fight runs: to an open tile a few tiles away from the winner, then stops to catch their breath.
function runFrom(c, from) {
  const away = (a, b) => Math.sign(a - b) || (Math.random() < 0.5 ? -1 : 1);
  const spot = openNear(c.x + away(c.x, from.x) * FLEE_TILES, c.y + away(c.y, from.y) * FLEE_TILES) || c;
  c.act = runTo(state.frame, spot.x, spot.y);
  syncTarget(c);
}

// Puts a character in the player's hands: they drop what they were doing. A flyer comes down first.
export function takeOver(c) {
  if (flying(c)) {
    if (c.act.phase === 'cruise') c.act.until = state.frame;
  } else c.act = null;
  c.tx = c.ty = null;
}

// Sends `c` to the open tile nearest (x, y), dropping what they were doing; a flyer turns toward it in the air.
export function sendTo(c, x, y) {
  const spot = openNear(x, y) || { x, y };
  if (flying(c) && c.act.phase !== 'land') Object.assign(c.act, spot);
  else c.act = walkTo(state.frame, spot.x, spot.y);
  syncTarget(c);
}

// Somewhere to go: a random open tile not far away, or null.
// Somewhere to go: the best of a few open tiles round about, going on rather than back (goalScore), or null.
const GOAL_TRIES = 10;
function pickGoal(c) {
  const spots = [];
  for (let k = 0; k < GOAL_TRIES; k++) {
    const spot = openNear(
      c.x + Math.round((Math.random() * 2 - 1) * WANDER_TILES),
      c.y + Math.round((Math.random() * 2 - 1) * WANDER_TILES),
    );
    if (spot) spots.push(spot);
  }
  for (const strict of [true, false]) {
    let best = null,
      bestScore = -Infinity;
    for (const spot of spots) {
      const score = goalScore(c, spot, strict);
      if (score > bestScore) [best, bestScore] = [spot, score];
    }
    if (best) return best;
  }
  return null;
}

// Whether a flyer coming down here would land on someone, on a vehicle or passer-by, or where nobody can stand
// (lava, acid, a tree), or under a roof or a bridge.
const landingTaken = (c) =>
  othersAt(c, c.x, c.y) ||
  (state.view.L === 0 &&
    (state.busy.has(c.y * W + c.x) ||
      tileCost(state.view, c.y * W + c.x, 'walk') === Infinity ||
      !openSky(c.y * W + c.x)));
// A flyer over a taken tile moves on toward the nearest tile it could land on: free, walkable, nobody there. Still in
// the air, it passes over people and trees on the way, so a crowd or a thicket round it never keeps it up for good.
const HOVER_REACH = 8; // tiles a flyer looks round for somewhere to land
function hoverAside(c) {
  const rows = state.view.g.length / W;
  const landable = (x, y) =>
    x >= 0 &&
    y >= 0 &&
    x < W &&
    y < rows &&
    tileCost(state.view, y * W + x, 'walk') < Infinity &&
    !othersAt(c, x, y) &&
    !(state.view.L === 0 && state.busy.has(y * W + x)) &&
    openSky(y * W + x);
  for (let ring = 1; ring <= HOVER_REACH; ring++) {
    let best = null;
    for (let dy = -ring; dy <= ring; dy++)
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring || !landable(c.x + dx, c.y + dy)) continue;
        const d = Math.hypot(dx, dy);
        if (!best || d < best.d) best = { dx, dy, d };
      }
    if (best) {
      stepTo(c, c.x + Math.sign(best.dx), c.y + Math.sign(best.dy), PACE.fly, 'fly');
      return;
    }
  }
}
const othersAt = (c, x, y) => characters().some((o) => o !== c && o.x === x && o.y === y);
const MAX_WAIT = 6; // ticks a character waits for a tile to clear before choosing something else to do
const SHORE_PAUSE = 1; // ticks at the water's edge before wading in or stepping into the boat
const SHAKE_OFF = 2; // ticks shaking off after climbing out

// One step along the route to the activity's destination: 'moved', 'arrived', or 'stuck' (no way there).
function stepAlong(c, kind) {
  const a = c.act;
  if (c.x === a.x && c.y === a.y) return 'arrived';
  const route = findPath(state.view, c, { x: a.x, y: a.y }, kind === 'fly' ? 'fly' : 'walk');
  if (!route?.length) return 'stuck';
  const next = route[0];
  const g = state.view.g;
  const motion = stepMotion(c, g[c.y * W + c.x], g[next.y * W + next.x], kind);
  const boarding = motion === 'row' && !onWater(g[c.y * W + c.x]);
  const edge = next.x + ',' + next.y;
  if ((motion === 'wadeIn' || boarding) && a.edge !== edge) {
    a.edge = edge; // stop at the water's edge first
    a.hold = { why: 'edge', until: state.frame + SHORE_PAUSE };
    return 'moved';
  }
  if (tileTaken(c, next.x, next.y)) {
    // someone (or a car) is there: wait, and after a while give up and go somewhere else
    a.waited = (a.waited ?? 0) + 1;
    return a.waited > MAX_WAIT ? 'stuck' : 'moved';
  }
  a.waited = 0;
  const pace =
    kind === 'fly' ? PACE.fly : SWIM_MOTIONS.has(motion) ? PACE.swim : kind === 'run' ? PACE.run : PACE.walk;
  stepTo(c, next.x, next.y, pace, motion);
  return 'moved';
}

// Ends what the character was doing and starts the next activity (never the same kind again).
function moveOn(c) {
  const f = state.frame;
  const last = c.act?.kind;
  const goal = last === 'idle' || Math.random() < 0.5 ? pickGoal(c) : null;
  c.act = nextActivity(c, f, Math.random, {
    street: state.view.L === 0 && openSky(c.y * W + c.x), // nobody takes off through a roof
    goal,
  });
  if (c.act.kind === 'walk' || c.act.kind === 'fly') remember(c, c, c.act);
  syncTarget(c);
}

function moveNpc(c) {
  const f = state.frame;
  if (c.hurt > 0) {
    c.hurt--;
    if (c.act?.kind !== 'run') return; // hurt: rests, unless running from the fight that hurt them
  }
  if (!stepDone(c, f) || fighting(c)) return; // mid-step, or in a fight (tick resolves it)
  if (c.rel <= HUNTS_AT && !flying(c)) {
    if (adjacent(c, state.controlled)) {
      // caught up: stand and face them, free to strike (nobody starts a fight while running)
      if (c.act?.kind !== 'idle') c.act = idle(f, Math.random, 'run');
      syncTarget(c);
      return;
    }
    // a hunter runs at the controlled character, to the nearest spot it can reach
    const spot = nearestOpen(state.view, state.controlled.x, state.controlled.y) || state.controlled;
    const before = c.act;
    if (before?.hold && f < before.hold.until) return; // still pausing at the water's edge
    c.act = runTo(f, spot.x, spot.y);
    c.act.edge = before?.edge; // the chase is rebuilt every tick; keep "already paused at this edge"
    syncTarget(c);
    if (stepAlong(c, 'run') !== 'moved') {
      c.act = idle(f, Math.random, 'run');
      syncTarget(c);
    }
    return;
  }
  if (!c.act) {
    c.act = c.tx != null ? walkTo(f, c.tx, c.ty) : idle(f, Math.random); // fresh, or loaded from a save
    syncTarget(c);
  }
  const a = c.act;
  if (a.kind === 'idle') {
    if (f >= a.until) moveOn(c);
  } else if (a.kind === 'walk' || a.kind === 'run') {
    if (a.hold) {
      if (f < a.hold.until) return; // at the water's edge, or shaking off
      a.hold = null;
    }
    if (c.step?.motion === 'climbOut' && a.shookAt !== c.step.at) {
      a.shookAt = c.step.at;
      a.hold = { why: 'shake', until: f + SHAKE_OFF };
      return;
    }
    if (f >= a.until || stepAlong(c, a.kind) !== 'moved') {
      c.act = a.kind === 'run' ? pause(f, 'breath', Math.random) : idle(f, Math.random, 'walk');
      syncTarget(c);
    }
  } else if (a.kind === 'fly') flyOn(c);
}

// Carries a flight on: up, over to the destination (at once down again for someone the player took over), and down.
function flyOn(c) {
  const f = state.frame;
  const a = c.act;
  if (a.phase === 'takeoff' && f >= a.until)
    Object.assign(a, { phase: 'cruise', start: f, until: held(c) ? f : f + LENGTH.walkLimit });
  else if (a.phase === 'cruise' && (f >= a.until || stepAlong(c, 'fly') !== 'moved')) {
    if (!stepDone(c, f)) return; // still flying over to the next tile
    if (landingTaken(c)) return void hoverAside(c); // someone stands below: drift to a free tile first
    Object.assign(a, { phase: 'land', start: f, until: f + LENGTH.land });
  } else if (a.phase === 'land' && f >= a.until) {
    c.act = held(c) ? null : idle(f, Math.random, 'fly');
    syncTarget(c);
  }
}

// A tick for a character the player decides for: they only recover, and finish a flight they were taken over in.
function rest(c) {
  if (c.hurt > 0) c.hurt--;
  if (flying(c) && stepDone(c, state.frame)) flyOn(c);
}

// Two rivals side by side square up; the fight is settled when its exchange is over.
function startFight(a, b) {
  const f = state.frame;
  a.act = fightWith(f, b, Math.random, true);
  b.act = fightWith(f, a, Math.random, false);
  b.act.until = a.act.until;
  syncTarget(a);
  syncTarget(b);
}

const stopFighting = (c) => (c.act = held(c) ? null : idle(state.frame, Math.random, 'fight'));

function settleFights(lines) {
  for (const c of characters()) {
    const a = c.act;
    if (!fighting(c) || !a.lead || state.frame < a.until) continue;
    const foe = a.foe;
    if (foe.act?.foe === c && adjacent(c, foe)) lines.push(fight(c, foe, causeOf(c, foe)));
    for (const side of [c, foe]) if (fighting(side)) stopFighting(side);
  }
  // the one who led the fight was called away (a challenge, a possession, another realm): the other is free again
  for (const c of characters()) if (fighting(c) && c.act.foe.act?.foe !== c) stopFighting(c);
}

// One world step at tempo `speed` (0 = paused). Returns the story lines it produced, in order.
export function tick(speed) {
  state.frame++;
  takePlaces();
  if (!speed) return [];
  advance(state.chronicle); // story time only passes while the world runs
  const lines = [];
  const all = characters();
  for (const c of all) (held(c) ? rest : moveNpc)(c);
  const free = (c) => !fighting(c) && !flying(c) && c.act?.kind !== 'run';
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i];
      const b = all[j];
      if (free(a) && free(b) && adjacent(a, b) && rivals(a, b) && Math.random() < FIGHT_CHANCE * speed)
        startFight(a, b);
    }
  }
  settleFights(lines);
  if (Math.random() < 0.07 * speed) {
    const faction = pickIndex(state.view.fac);
    const flavour = pickIndex(FLAV[state.view.L]);
    tell('ambient', null, null, { faction, flavour });
    lines.push(
      `Elsewhere in ${state.view.name}, the ${state.view.fac[faction].n} ${FLAV[state.view.L][flavour]}.`,
    );
  }
  return lines;
}
