// Smooth movement. Characters still stand on whole tiles (that is what the rules, clicks and saves use), but a step
// takes time: it remembers the tile it left and the world tick it started on, so the views can draw a character
// part-way between two tiles instead of jumping. Paces are world ticks per tile at the street's real scale
// (one tile is 3 m): a walk, a run, a flight, a swim.
export const PACE = { walk: 2, run: 1, fly: 1, swim: 3, player: 1 };

// Moves `c` one step to (x, y), starting at world tick `frame` and lasting `ticks`. `motion` says how the step is
// taken ('walk', 'run', 'fly', 'swim', 'wadeIn', 'climbOut', 'row'), for the views to pose the character.
export function startStep(c, x, y, frame, ticks, motion = 'walk') {
  c.step = { x: c.x, y: c.y, at: frame, ticks, motion };
  c.x = x;
  c.y = y;
}

// Whether `c` has finished its last step by world tick `frame` (and may take another).
export const stepDone = (c, frame) => !c.step || frame - c.step.at >= c.step.ticks;

// Where `c` is at world time `t` (ticks, with a fraction): between the step's start tile and its tile, k = 0…1.
export function stepPosition(c, t) {
  const s = c.step;
  if (!s || (s.x === c.x && s.y === c.y))
    return { x: c.x, y: c.y, fromX: c.x, fromY: c.y, k: 1, moving: false };
  const k = Math.max(0, Math.min(1, (t - s.at) / s.ticks));
  return { x: s.x + (c.x - s.x) * k, y: s.y + (c.y - s.y) * k, fromX: s.x, fromY: s.y, k, moving: k < 1 };
}
