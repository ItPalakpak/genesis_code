// Simulation: fights and the per-tick world update. No DOM; functions return story lines for the UI to log.
import { duel, tierLabel, W, H, FLAV } from './world.js';
import { state, hero, characters, fullName, tell } from './state.js';
import { advance } from './story.js';
import { PACE, startStep, stepDone } from './motion.js';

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

// The loser of a fight runs: a few tiles straight away from the winner, at a run, then slows down again.
const FLEE_TILES = 5;
function runFrom(c, from) {
  const away = (a, b) => Math.sign(a - b) || (Math.random() < 0.5 ? -1 : 1);
  c.tx = clamp(c.x + away(c.x, from.x) * FLEE_TILES, 0, W - 1);
  c.ty = clamp(c.y + away(c.y, from.y) * FLEE_TILES, 0, H - 1);
  c.fleeing = true;
}

// One step toward (dx, dy) at the character's pace; a step in progress must finish first.
function stepBy(c, dx, dy, pace) {
  const x = clamp(c.x + dx, 0, W - 1),
    y = clamp(c.y + dy, 0, H - 1);
  if (x !== c.x || y !== c.y) startStep(c, x, y, state.frame, pace);
}

function moveNpc(c) {
  if (!stepDone(c, state.frame)) return; // still on its way to the tile it set out for
  if (c.fleeing && c.tx != null) {
    if (c.hurt > 0) c.hurt--;
    stepBy(c, Math.sign(c.tx - c.x), Math.sign(c.ty - c.y), PACE.run);
    if (c.x === c.tx && c.y === c.ty) {
      c.tx = null;
      c.ty = null;
      c.fleeing = false;
    }
    return;
  }
  if (c.hurt > 0) {
    c.hurt--;
    return;
  }
  if (c.rel <= -2) {
    c.tx = state.controlled.x;
    c.ty = state.controlled.y;
  }
  if (c.tx != null) {
    stepBy(c, Math.sign(c.tx - c.x), Math.sign(c.ty - c.y), c.rel <= -2 ? PACE.run : PACE.walk);
    if (c.x === c.tx && c.y === c.ty) {
      c.tx = null;
      c.ty = null;
    }
  } else if (Math.random() < 0.4) {
    stepBy(c, Math.floor(Math.random() * 3 - 1), Math.floor(Math.random() * 3 - 1), PACE.walk);
  }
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
