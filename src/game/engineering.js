// The engineering every street building keeps to (structures.js builds through it): how tall it may stand for its
// width, how far a part may hang from what carries it, and what it stands on. Design rules of thumb, not a physics
// simulation: real towers are governed by wind and sway from about 5 times as tall as wide, and count as slender from
// 10–12 times, so a street's stay well below that. Units: blocks (one 3 m storey), which are also tiles across.

// The most times as tall as wide a building may be, by what holds it up against the wind.
export const SLENDER = {
  masonry: 4, // plain bearing walls
  frame: 5, // columns and beams
  shaft: 6, // thick-walled towers: clock towers, lighthouses
  tube: 7, // a stiff core, columns at the corners and belts tying them together
  lattice: 7, // open steelwork: little for the wind to push on
  stack: 10, // factory chimneys
};
export const SPAN = 2.5; // the furthest any part may be from something that stands on the ground under it

// How many whole storeys, `want` at most, a building `width` wide (its narrower side) may have with `crown` blocks
// of roof, hut or mast on top and `cap` blocks of air over the lot (a highway deck). Never less than one.
export function storeysFor(system, want, width, crown = 0, cap = Infinity) {
  const tallest = Math.min(SLENDER[system] * width, cap) - crown;
  return Math.max(1, Math.min(want, Math.floor(tallest + 1e-6)));
}
