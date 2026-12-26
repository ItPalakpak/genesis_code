// Day and night on a street: how light it is, the colour of the air and how many windows are lit, all from the time
// of day (0 = midnight, 0.5 = noon, wrapping at 1). Pure rules; ui/daytime.js runs the clock.
import { hs } from './world.js';
import { shade } from './pixelPatterns.js';

export const DAY_SECONDS = 480; // a whole day in real seconds: 4 minutes of light, 4 of dark
export const START_TIME = 14 / 24; // the afternoon light streets always had

const NIGHT_AIR = '#0b1230';
const DUSK_AIR = '#e88a4a';
const NIGHT_TINT = 0.12; // how much of a planet's own sky colour is left at night
const DUSK_TINT = 0.6;
// Share of windows lit on the busiest evening hour, per civilization level (Kardashev 0 to V).
const EVENING_SHARE = [0.35, 0.55, 0.65, 0.75, 0.8, 0.85];
// How that share runs through the day: [hour, part of the evening's share].
const LIT_HOURS = [
  [0, 0.45],
  [2, 0.15],
  [5, 0.15],
  [6.5, 0.4],
  [8, 0],
  [17, 0],
  [20, 1],
  [22, 1],
  [24, 0.45],
];
// Where the T key goes next: [hour, name].
export const DAY_PARTS = [
  [6, 'Dawn'],
  [12, 'Noon'],
  [18, 'Dusk'],
  [22, 'Night'],
];

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (lo, hi, v) => {
  const k = clamp01((v - lo) / (hi - lo));
  return k * k * (3 - 2 * k);
};
const channels = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

// '#rrggbb' part-way from `a` to `b`.
export function mixColour(a, b, k) {
  const to = channels(b);
  const mixed = channels(a).map((v, i) => Math.round(v + (to[i] - v) * k));
  return '#' + mixed.map((v) => v.toString(16).padStart(2, '0')).join('');
}

export const wrapTime = (time) => ((time % 1) + 1) % 1;

// The sun's height: 1 at noon, 0 at sunrise and sunset, -1 at midnight.
const sunHeight = (time) => -Math.cos(time * Math.PI * 2);

// How light it is: 1 by day, 0 at night, changing over dawn and dusk.
export const lightAt = (time) => smooth(-0.25, 0.3, sunHeight(time));

// The sun's place in the sky as a direction: up in the east (+x), over the south, down in the west.
export function sunDirection(time) {
  const a = (wrapTime(time) - 0.25) * Math.PI * 2;
  return { x: Math.cos(a), y: Math.max(0.1, Math.sin(a)), z: 0.375 };
}

// The air's colour over a street whose daytime sky is `sky`. No sunset is seen `underwater`.
export function airColour(sky, time, underwater = false) {
  const night = mixColour(NIGHT_AIR, shade(sky, 0.4), NIGHT_TINT);
  const plain = mixColour(night, sky, lightAt(time));
  const low = clamp01(1 - Math.abs(sunHeight(time)) / 0.35);
  return underwater ? plain : mixColour(plain, DUSK_AIR, low * DUSK_TINT);
}

// The share of windows lit (0 to 1) for a civilization level; null = a natural street, with nobody to light any.
export function litShare(time, civ) {
  if (civ === null) return 0;
  const hour = wrapTime(time) * 24;
  const i = LIT_HOURS.findIndex(([h]) => h > hour);
  const [h0, a] = LIT_HOURS[i - 1],
    [h1, b] = LIT_HOURS[i];
  return EVENING_SHARE[civ] * (a + ((b - a) * (hour - h0)) / (h1 - h0));
}

// When a map tile's window lights: it is lit while the lit share is above this, so windows come on one by one.
export const windowRank = (seed, x, y) => (hs(`${seed}:window:${x},${y}`) % 1000) / 1000;

// The next part of the day after `time`: { time, name }.
export function nextDayPart(time) {
  const hour = wrapTime(time) * 24;
  const [h, name] = DAY_PARTS.find(([start]) => start > hour + 0.01) ?? DAY_PARTS[0];
  return { time: h / 24, name };
}

// '14:05'
export function clockText(time) {
  const minutes = Math.floor(wrapTime(time) * 24 * 60 + 1e-6);
  const two = (n) => String(n).padStart(2, '0');
  return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}
