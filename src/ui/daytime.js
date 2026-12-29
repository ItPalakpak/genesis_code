// The street's time of day, shared by the 3D view and the 2D map: it runs on real time while a street is on screen,
// stops at tempo 0, and T skips to the next part of the day. A view setting: kept for this page visit, not saved.
import { DAY_SECONDS, START_TIME, nextDayPart, wrapTime } from '../game/dayNight.js';
import { tempo } from './controls.js';

const MAX_DT = 1; // seconds: a hidden tab or a trip to another layer does not skip hours
let clock = START_TIME; // days since the visit began, at its first midnight
let last = performance.now();

export const dayTime = () => wrapTime(clock);
export const clockDays = () => clock; // for the tides, which come later every day

// Called by every draw loop that shows a street; it only moves time on once.
export function stepDayTime() {
  const now = performance.now();
  if (tempo() > 0) clock += Math.min(MAX_DT, (now - last) / 1000) / DAY_SECONDS;
  last = now;
  return dayTime();
}

// Returns the name of the part of the day it is now.
export function skipDayPart() {
  const next = nextDayPart(clock);
  clock += wrapTime(next.time - clock);
  return next.name;
}
