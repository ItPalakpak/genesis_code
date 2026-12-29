// The tide in a street's sea: how high it stands, how far up the sand is still wet, and what to call it, all from the
// street's clock in days (ui/daytime.js). Two highs and two lows a day, each about 50 minutes later the next day, as on Earth.
// It is for show: people's ways and the saves know nothing of it. Heights are blocks (3 m) from the sea's middle level.
import { NAMES, hs } from './world.js';

export const TIDE_MAX = 0.45; // no planet's sea goes further up or down; beaches are shaped for it (streetTerrain.js)
const TIDE_MIN = 0.3;
const CYCLE = 12.42; // hours from one high to the next
const FIRST_HIGH = 17; // o'clock on the first day: it is coming in when the clock starts, at 14:00
const DRYING = 5; // hours the sand stays dark after the sea has left it: most of a beach at low tide
const TURNING = 0.9; // this near its highest or lowest the sea hardly moves
const TIDAL_LIQUIDS = new Set(['water', 'acid']); // lava is too thick, ice stands still

// Hours since the last high.
const sinceHigh = (days) => (((days * 24 - FIRST_HIGH) % CYCLE) + CYCLE) % CYCLE;
const heightAfter = (hours) => Math.cos((hours / CYCLE) * Math.PI * 2);

// Whether a street tile is sea that rises and falls; canals keep their level.
export const isTidal = (cell) =>
  cell.n === NAMES.water &&
  Boolean(cell.label) &&
  cell.label !== 'canal' &&
  TIDAL_LIQUIDS.has(cell.liquid ?? 'water');

// How far a planet's sea rises over its middle level (and falls under it).
export const tideRange = (planet, liquid = 'water') =>
  TIDAL_LIQUIDS.has(liquid) ? TIDE_MIN + ((TIDE_MAX - TIDE_MIN) * (hs(planet + ':tide') % 1000)) / 999 : 0;

export const tideAt = (days, range) => range * heightAfter(sinceHigh(days));

// The highest the sea stood in the last hours: the sand below it is wet.
export function wetLine(days, range) {
  const hours = sinceHigh(days);
  return hours < DRYING ? range : range * Math.max(heightAfter(hours), heightAfter(hours - DRYING));
}

export function tideName(days) {
  const hours = sinceHigh(days);
  const height = heightAfter(hours);
  if (height > TURNING) return 'High tide';
  if (height < -TURNING) return 'Low tide';
  return hours < CYCLE / 2 ? 'Tide falling' : 'Tide rising';
}
