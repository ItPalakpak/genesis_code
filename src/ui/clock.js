// The world's clock as the views see it: whole ticks from the game (state.frame) plus how far we are into the next
// one, so movement can be drawn smoothly between ticks (game/motion.js).
import { state } from '../game/state.js';

export const TICK_MS = 450; // one world step
let lastTick = performance.now();

export const markTick = () => (lastTick = performance.now());
export const worldTime = () => state.frame + Math.min(1, (performance.now() - lastTick) / TICK_MS);
