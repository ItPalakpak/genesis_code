// The maps of the layers past the Multiverse (6 Reality … 24 the Megaverses, lore.js): each one's tiles hold the realms
// of the level below (a Reality's hold Cosmoses), grown round a few centres as the Multiverse grows its universes, with
// the level's medium between them (the Ruination Sea, the Barren Lands…), now and then a hidden realm and an anomaly.
// Where the centres lie depends on how the level is drawn (its look's motif): round a hub on a Wheel, in terraces up
// THE Mountain, scattered everywhere else. Pure and seeded; ui/three/beyond.js and ui/beyondMap.js draw the same.
//
// A place past the Multiverse is { root: '^' + stack, path }: `stack` is the multiverse whose universe stack it is
// (the original one's is Osmontian), `path` the tiles from the Megaverses down. Each multiverse sits in its own stack at
// `homeSteps(stack)`; a Reality's other Cosmoses are multiverses of their own (`cosmosId`).
import { hs, rng, cap, SYL, W, H, stepKey, MANY_MARK } from './world.js';
import { STACK, LAYER_RANK, OUTER_TOP, TOP_LAYER, HOME_NAME } from './lore.js';

export const BEYOND_MARK = '^';
export const isBeyondRoot = (root) => typeof root === 'string' && root.startsWith(BEYOND_MARK);
export const stackOfRoot = (root) => root.slice(BEYOND_MARK.length);
export const beyondRoot = (stack) => BEYOND_MARK + stack;
// The layer a place past the Multiverse is on: the Megaverses at the top, one lower per step.
export const beyondLayer = (path) => OUTER_TOP - path.length;
export const STEPS_TO_COSMOS = OUTER_TOP - TOP_LAYER; // from the Megaverses to a Cosmos (the last one lands on it)

export const levelOf = (L) => STACK[LAYER_RANK[L]];
export const childOf = (L) => STACK[LAYER_RANK[L - 1]];

const ROW = 1.2; // rows are this many units apart in 3D, as in the Multiverse (space.js MULTIVERSE_ROW)
const REACH = 5.2; // how far a realm reaches from its centre, in tiles
const BORDER = 0.9; // tiles where two realms meet are medium

// The centres of the realms on a map: { x, y, hue, size }, by motif.
export function beyondCentres(L, seed) {
  const level = levelOf(L);
  const r = rng(hs(seed + ':centres'));
  const [h0, h1] = level.look.hue;
  const hue = () => (h0 + r() * ((h1 - h0 + 360) % 360 || 360)) % 360;
  const at = (x, y, size = 1) => ({ x, y, hue: hue(), size });
  const [cx, cy] = [W / 2, H / 2];
  const motif = level.look.motif;
  if (motif === 'wheel') {
    const spokes = 9 + Math.floor(r() * 4);
    const turn = r() * Math.PI * 2;
    const list = [at(cx, cy, 1.3)];
    for (let k = 0; k < spokes; k++) {
      const a = turn + (k / spokes) * Math.PI * 2;
      list.push(at(cx + Math.cos(a) * 15, cy + Math.sin(a) * 10.5, 0.8));
    }
    return list;
  }
  if (motif === 'mountain') {
    const list = [at(cx, cy, 0.9)];
    [
      [5, 6],
      [10, 10],
      [15, 13],
    ].forEach(([radius, count], ring) => {
      const turn = r() * Math.PI * 2;
      for (let k = 0; k < count; k++) {
        const a = turn + (k / count) * Math.PI * 2;
        list.push(at(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius * 0.62, 0.7 - ring * 0.1));
      }
    });
    return list;
  }
  const count = motif === 'range' ? 20 : 11 + Math.floor(r() * 5);
  const list = [];
  for (let tries = 0; list.length < count && tries < 400; tries++) {
    const p = { x: 2 + r() * (W - 4), y: 1.5 + r() * (H - 3) };
    if (list.every((q) => Math.hypot(q.x - p.x, (q.y - p.y) * ROW) > 5.5))
      list.push(at(p.x, p.y, 0.8 + r() * 0.5));
  }
  return list;
}

const hsl = (h, s, l) => `hsl(${Math.round(h)},${s}%,${l}%)`;

// The map of layer L (6 or more) with seed key `seed`: W × H cells { c, n, kind, centre?, closed? }. `kind`: 'realm'
// (one of the level below's, to enter), 'secret' (a hidden one, to enter), 'medium' or 'anomaly' (closed).
export function genBeyond(L, seed) {
  const level = levelOf(L);
  const child = childOf(L);
  const centres = beyondCentres(L, seed);
  const g = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let [d1, d2, near] = [Infinity, Infinity, -1];
      centres.forEach((p, i) => {
        const d = Math.hypot(p.x - x - 0.5, (p.y - y - 0.5) * ROW) / p.size;
        if (d < d1) [d2, d1, near] = [d1, d, i];
        else if (d < d2) d2 = d;
      });
      const v = hs(seed + ':t' + x + '_' + y);
      const middle = x === W / 2 && y === Math.floor(H / 2); // Z with nothing pointed at enters here: always a realm
      if (!middle && (d1 > REACH || d2 - d1 < BORDER)) {
        const light = 10 + (v % 6);
        g.push({ c: mix(level.look.medium, light), n: level.medium, kind: 'medium', closed: true });
      } else {
        const p = centres[near];
        g.push({ c: hsl(p.hue, 45, 22 + (v % 6)), n: child.name, kind: 'realm', centre: near });
      }
    }
  const r = rng(hs(seed + ':oddities'));
  const open = g.flatMap((cell, i) => (cell.kind === 'medium' ? [i] : []));
  const take = () => (open.length ? open.splice(Math.floor(r() * open.length), 1)[0] : -1);
  if (r() < 0.7) {
    const i = take();
    if (i >= 0) g[i] = { c: '#f0e6ff', n: level.secret, kind: 'secret', secret: true };
  }
  for (let k = 0, count = 1 + Math.floor(r() * 2); k < count && level.anomalies?.length; k++) {
    const i = take();
    if (i >= 0)
      g[i] = {
        c: '#ff4fd8',
        n: level.anomalies[Math.floor(r() * level.anomalies.length)],
        kind: 'anomaly',
        closed: true,
      };
  }
  return g;
}

// A medium colour a little lighter or darker per tile.
function mix(hex, light) {
  const n = parseInt(hex.slice(1), 16);
  const k = 0.7 + light / 40;
  const ch = (s) => Math.min(255, Math.round(((n >> s) & 255) * k));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

const keyOf = (stack, steps) => beyondRoot(stack) + ':' + (steps.map(stepKey).join('/') || 'root');

// The tile a realm's own home lies on in the map with seed `seed`: the middle of the realm nearest the map's middle.
function homeTile(L, seed) {
  const g = genBeyond(L, seed);
  const centres = beyondCentres(L, seed);
  const order = centres.map((p, i) => i).sort((a, b) => dist(centres[a]) - dist(centres[b]));
  for (const i of order) {
    const p = centres[i];
    const tile = { x: Math.min(W - 1, Math.floor(p.x)), y: Math.min(H - 1, Math.floor(p.y)) };
    if (g[tile.y * W + tile.x].kind === 'realm') return tile;
  }
  return { x: W / 2, y: H / 2 };
}
const dist = (p) => Math.hypot(p.x - W / 2, (p.y - H / 2) * ROW);

// The tiles from the Megaverses down to multiverse `stack` itself (STEPS_TO_COSMOS of them; the last is its tile in
// its Reality). Seeds here never carry an '@gen', so this is the same however the player renamed things.
const homes = new Map();
export function homeSteps(stack) {
  if (!homes.has(stack)) {
    const steps = [];
    for (let L = OUTER_TOP; L > TOP_LAYER; L--) steps.push(homeTile(L, keyOf(stack, steps)));
    homes.set(stack, steps);
  }
  return homes.get(stack);
}
// A step with a `k` is another realm of its tile than the first (subRealms.js), so never the home's.
const sameSteps = (a, b) =>
  a.length <= b.length && a.every((s, i) => s.x === b[i].x && s.y === b[i].y && !s.k);
// Whether these steps from the Megaverses lead along the stack's own home.
export const isHomeChain = (stack, steps) => sameSteps(steps, homeSteps(stack));

// The id of the Cosmos (a multiverse) on the Reality tile at the end of `steps`, for one that is not the stack's own.
export const cosmosId = (stack, steps) => 'c' + hs(keyOf(stack, steps)).toString(36);

// A stack's name: the default world's is the setting's own (Osmontian), any other's is rolled from its multiverse.
export function stackName(stack) {
  if (stack === 'root') return HOME_NAME;
  const r = rng(hs(stack + ':stack'));
  let s = '';
  for (let i = 0; i < 2 + (r() < 0.5); i++) s += SYL[Math.floor(r() * SYL.length)];
  return cap(s);
}

// A level's name along a stack's own home ("Osmontian Reality", "Dimension of Avalon", "THE Osmontian Mountain").
export function homeLevelName(level, stack) {
  if (level.names?.length) {
    const pick = level.names[hs(stack + ':' + level.id) % level.names.length];
    return (level.called || `${level.name} of {name}`).replace('{name}', pick);
  }
  const name = stackName(stack);
  return level.name.startsWith('THE ') ? `THE ${name} ${level.name.slice(4)}` : `${name} ${level.name}`;
}

// The name of the realm on layer L (past the Multiverse) with seed key `key` ('^stack:x,y/…', perhaps with '@gen').
export function beyondName(L, key) {
  const level = levelOf(L);
  const colon = key.indexOf(':');
  const stack = stackOfRoot(key.slice(0, colon));
  const rest = key.slice(colon + 1);
  const steps =
    rest === 'root'
      ? []
      : rest.split('/').map((s) => {
          const [place, k] = s.replace(/@.*$/, '').split(MANY_MARK);
          const [x, y] = place.split(',').map(Number);
          return k ? { x, y, k } : { x, y };
        });
  if (!key.includes('@') && isHomeChain(stack, steps)) return homeLevelName(level, stack);
  const r = rng(hs(key + 'pn'));
  if (level.names?.length) {
    const pick = level.names[Math.floor(r() * level.names.length)];
    return (level.called || `${level.name} of {name}`).replace('{name}', pick);
  }
  let s = '';
  for (let i = 0; i < 2 + (r() < 0.5); i++) s += SYL[Math.floor(r() * SYL.length)];
  return level.name.startsWith('THE ') ? `THE ${cap(s)} ${level.name.slice(4)}` : `${cap(s)} ${level.name}`;
}
