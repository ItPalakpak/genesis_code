// Simulation: fights and the per-tick world update. No DOM; functions return story lines for the UI to log.
import { duel, tierLabel, W, H, FLAV } from './world.js';
import { state, hero, characters, fullName, tell } from './state.js';
import { advance } from './story.js';
import { PACE, startStep, stepDone } from './motion.js';
import { findPath, nearestOpen } from './paths.js';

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
  if (loser !== state.controlled) runFrom(loser, winner);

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
const rivals = (a, b) => a.f !== b.f || a.f < 0 || (a.rel <= -2 && b === hero) || (b.rel <= -2 && a === hero);
const causeOf = (a, b) => ((a.rel <= -2 && b === hero) || (b.rel <= -2 && a === hero) ? 'hunt' : 'brawl');
const adjacent = (a, b) => Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1;

// The loser of a fight runs: to an open tile a few tiles away from the winner, at a run, then slows down again.
const FLEE_TILES = 5;
const WANDER_CHANCE = 0.15; // per idle tick, the chance of setting off somewhere
const WANDER_TILES = 7;
function runFrom(c, from) {
  const away = (a, b) => Math.sign(a - b) || (Math.random() < 0.5 ? -1 : 1);
  const spot = nearestOpen(
    state.view,
    clamp(c.x + away(c.x, from.x) * FLEE_TILES, 0, W - 1),
    clamp(c.y + away(c.y, from.y) * FLEE_TILES, 0, H - 1),
  ) || { x: c.x, y: c.y };
  c.tx = spot.x;
  c.ty = spot.y;
  c.fleeing = true;
}

// One step along the route to (tx, ty) at `pace`; returns false when there is no way there.
function stepToward(c, tx, ty, pace) {
  const route = findPath(state.view, c, { x: tx, y: ty });
  if (!route) return false;
  if (route.length) startStep(c, route[0].x, route[0].y, state.frame, pace);
  return true;
}

const arrive = (c) => {
  c.tx = null;
  c.ty = null;
  c.fleeing = false;
};

// Somewhere to walk to: a random open tile not far away.
function pickDestination(c) {
  const spot = nearestOpen(
    state.view,
    clamp(c.x + Math.round((Math.random() * 2 - 1) * WANDER_TILES), 0, W - 1),
    clamp(c.y + Math.round((Math.random() * 2 - 1) * WANDER_TILES), 0, H - 1),
  );
  if (spot && (spot.x !== c.x || spot.y !== c.y)) [c.tx, c.ty] = [spot.x, spot.y];
}

function moveNpc(c) {
  if (!stepDone(c, state.frame)) return; // still on its way to the tile it set out for
  if (c.fleeing && c.tx != null) {
    if (c.hurt > 0) c.hurt--;
    if (!stepToward(c, c.tx, c.ty, PACE.run) || (c.x === c.tx && c.y === c.ty)) arrive(c);
    return;
  }
  if (c.hurt > 0) {
    c.hurt--;
    return;
  }
  if (c.rel <= -2) {
    // a hunter chases the controlled character, to the nearest spot it can reach
    const spot = nearestOpen(state.view, state.controlled.x, state.controlled.y) || state.controlled;
    c.tx = spot.x;
    c.ty = spot.y;
  }
  if (c.tx != null) {
    const reached = c.x === c.tx && c.y === c.ty;
    if (reached || !stepToward(c, c.tx, c.ty, c.rel <= -2 ? PACE.run : PACE.walk)) arrive(c);
    else if (c.x === c.tx && c.y === c.ty) arrive(c);
  } else if (Math.random() < WANDER_CHANCE) pickDestination(c);
}

// One world step at tempo `speed` (0 = paused). Returns the story lines it produced, in order.
export function tick(speed) {
  state.frame++;
  if (!speed) return [];
  advance(state.chronicle); // story time only passes while the world runs
  const lines = [];
  const all = characters();
  for (const c of state.view.npcs) moveNpc(c);
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i];
      const b = all[j];
      if (adjacent(a, b) && rivals(a, b) && Math.random() < 0.2 * speed)
        lines.push(fight(a, b, causeOf(a, b)));
    }
  }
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
