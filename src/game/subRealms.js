// How many realms one tile of a map holds (Rex, 2027-01-01: every realm from the Galaxy up to the Megaverses holds
// thousands to quintillions of smaller ones, the number not fixed by its level).
//
// Nothing here is stored. A tile of a map from the Galaxy up stands for a whole region, and the count of realms in it
// is a number worked out from the map's seed. Each of them is a realm of its own: a path's step says which one by `k`,
// its place in the tile (a whole number as text, BigInt-sized; none = the first, the realm the tile always held, so
// keys and saves from before stay as they were). Its key ('x,y§k') is its seed, so it is built only when visited and
// is the same every time; each map keeps its own 40 × 26 tiles, so the huge numbers never reach a position.
import { NAMES, LAYERS, hs } from './world.js';

// A realm's place in its tile, from a step: 0n for the first.
export const indexOf = (step) => (step?.k ? BigInt(step.k) : 0n);
// The step's `k` for place `i`: none for the first.
export const kOf = (i) => (i > 0n ? i.toString() : undefined);
export const K_TEXT = /^[1-9]\d{0,99}$/;

// Layers whose map tiles hold many realms: the Galaxy (3) and every layer above it. A star system's planets, a
// planet's streets and a street's cells are one each (a planet's land is already one seamless layout).
export const FROM_LAYER = 3;
export const holdsMany = (L) => L >= FROM_LAYER;

// How big a realm is, is not fixed by its level (Rex, 2027-01-01): each realm from the Galaxy up to the Megaverses
// holds somewhere from a few thousand to about ten quintillion realms, rolled from its own seed (as many tens,
// hundreds and thousands of billions as any other number of digits: log-uniform). Its tiles share that out by kind:
// a star or a galaxy cluster holds more than empty space, the medium between realms past the Multiverse nothing.
export const FEWEST = 3; // powers of ten: a few thousand
export const MOST = 19; // up to just under 10^19, about ten quintillion
const TILES = 3; // a map's open tiles, as a power of ten (40 × 26 = 1,040)
const WEIGHTS = {
  3: { [NAMES.star]: 4, [NAMES.dust]: 1.5, [NAMES.space]: 0.2 },
  4: { [NAMES.clus]: 4, [NAMES.fil]: 2, [NAMES.void]: 0.5 },
  5: { [NAMES.universe]: 1.2, membrane: 0.1 },
};
const BEYOND_WEIGHT = 3; // a realm's tile past the Multiverse: the medium round them holds none
const ONE = new Set(['secret', 'dyson']); // a hidden realm or a caged star is one of its kind

// The power of ten a realm's whole map holds, from its seed: FEWEST to MOST.
export const sizeOf = (seed) => FEWEST + ((hs(seed + ':size') % 1e6) / 1e6) * (MOST - FEWEST);

// How many realms the tile `cell` at (x, y) of the map of layer L with seed `seed` holds: 0 for one with nothing to
// enter, 1 for a tile that holds a single realm, else its share of the realm's size, 1 at the least.
export function heldBy(L, cell, seed, x, y) {
  if (!cell || cell.erased || cell.closed || cell.n === NAMES.sun) return 0n;
  if (!holdsMany(L) || ONE.has(cell.kind)) return 1n;
  const weight = L > 5 ? (cell.kind === 'realm' ? BEYOND_WEIGHT : null) : WEIGHTS[L]?.[cell.n];
  if (weight == null) return 1n;
  const jitter = 0.5 + (hs(seed + ':many:' + x + ',' + y) % 1e6) / 1e6; // 0.5 to 1.5
  return tenTo(sizeOf(seed) - TILES + Math.log10(weight * jitter));
}
// 10 to the power `v` as a whole number, 1 at the least, exact to nine digits however big.
function tenTo(v) {
  if (v < 9) return BigInt(Math.max(1, Math.floor(10 ** v)));
  const whole = Math.floor(v);
  return BigInt(Math.floor(10 ** (v - whole + 8))) * 10n ** BigInt(whole - 8);
}

// All the realms a map holds.
export function heldIn(L, g, seed, width) {
  let sum = 0n;
  g.forEach((cell, i) => (sum += heldBy(L, cell, seed, i % width, Math.floor(i / width))));
  return sum;
}

// The step next to `step` in its tile, `by` places on (wrapping round), or at place `i`.
export function stepAt(step, i) {
  const out = { ...step };
  delete out.k;
  const k = kOf(i);
  if (k) out.k = k;
  return out;
}
export const stepBy = (step, by, count) =>
  stepAt(step, (((indexOf(step) + BigInt(by)) % count) + count) % count);
// A place picked at random below `count`, from `random` (Math.random by default). Not reproducible on purpose.
export function randomIndex(count, random = Math.random) {
  let n = 0n;
  const digits = count.toString().length + 6; // a few more than the count has, so every place is as likely
  for (let i = 0; i < digits; i += 6) n = n * 1000000n + BigInt(Math.floor(random() * 1e6));
  return n % count;
}
// The place the player typed as a number counting from 1 ("3,482,110"), or null when it is not one of the tile's.
export function readPlace(text, count) {
  const digits = String(text).replace(/[\s,._']/g, '');
  if (!/^\d{1,100}$/.test(digits)) return null;
  const n = BigInt(digits);
  return n >= 1n && n <= count ? n - 1n : null;
}

// What the realms a map layer holds are called: "star systems", "galaxies", "Havens of Extremity"…
export function childWord(L, many = true) {
  const name = LAYERS[L - 1] ?? 'realm';
  const word = name.startsWith('THE ') ? name.slice(4) : name;
  const lower = L - 1 <= 5 ? word.toLowerCase() : word;
  return many ? plural(lower) : lower;
}
function plural(word) {
  const of = word.indexOf(' of ');
  if (of > 0) return plural(word.slice(0, of)) + word.slice(of);
  if (/(s|strata)$/i.test(word)) return word;
  if (/[^aeiou]y$/i.test(word)) return word.slice(0, -1) + 'ies';
  if (/x$/i.test(word)) return word + 'es';
  return word + 's';
}

// Numbers as people say them: "312 billion", "4.27 quadrillion", up to the 10^72 past the Megaverses.
const SCALE = [
  '',
  'thousand',
  'million',
  'billion',
  'trillion',
  'quadrillion',
  'quintillion',
  'sextillion',
  'septillion',
  'octillion',
  'nonillion',
  'decillion',
  'undecillion',
  'duodecillion',
  'tredecillion',
  'quattuordecillion',
  'quindecillion',
  'sexdecillion',
  'septendecillion',
  'octodecillion',
  'novemdecillion',
  'vigintillion',
  'unvigintillion',
  'duovigintillion',
  'trevigintillion',
  'quattuorvigintillion',
];
export function sayCount(n) {
  const digits = n.toString();
  if (digits.length <= 6) return grouped(n);
  const group = Math.min(Math.floor((digits.length - 1) / 3), SCALE.length - 1);
  const whole = digits.length - group * 3;
  const head = digits.slice(0, whole);
  const tail = digits.slice(whole, Math.max(whole, 3)).replace(/0+$/, '');
  return (tail ? head + '.' + tail : head) + ' ' + SCALE[group];
}
// Every digit, in groups of three: "3,482,110,002".
export const grouped = (n) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
