// The great works that really stand on a planet (Rex, 2027-01-02: "actually real in the urban cities or even rural", not
// paintings on the horizon): in fixed places planet-wide, so every street and cell that sees one sees the same, near or far.
//   - Towers and world trees in the middles of big blocks of the road grid (as the sports venues are, venues.js):
//     supertall and megatall towers in towns, in place of the lots there, observation towers out in the country, a world
//     tree here and there. Their ground is paved (`cell.mega`), nothing else grows or stands there, and their feet are
//     solid (megaSolidBoxes).
//     The block's room sets the foot, and the foot how tall the form may stand (skyline.js SLENDER): up to about a
//     kilometre and a half in a 64-tile block.
//   - On the open sea, far from any coast: arcology mountains (Type II) and hive towers (Type III and up) kilometres
//     high, whose feet no block could hold, and island cities on reclaimed land (Type I); in the sky, golden citadels on
//     floating rocks (Type III).
// Shapes come from skyline.js; ui/three/skyline.js draws them. Pure data from the planet; nothing is saved.
import { W, H, SPAN, NAMES, hs, rng, isInTown, isDryLand, isWindow, streetLayout, roadFloor, roadPos, ROAD_PERIOD } from './world.js'; // prettier-ignore
import { realFrame } from './blocks.js';
import { landAt } from './mountainRoutes.js';
import { isKeptOut, keepOutVersion } from './keepOut.js';
import { venueOf } from './venues.js';
import { designTower, formsFor, worldTreeParts, islandCityParts, citadelParts, SLENDER, TALLEST, METRE } from './skyline.js'; // prettier-ignore
import { horizonGround } from './mountains.js';

export const MEGA_REACH = 1500; // tiles from a street's middle: what it sees of them (the horizon's terrain ends at 1600)
const LEAST_BLOCK = 32; // tiles: smaller blocks have no room for one
const MARGIN = 6; // tiles kept from the block's roads: the buildings along them, their pavements and some room
const SAMPLE = 2; // tiles between the places whose ground is looked at (a country road is two wide)
const ONE_IN = { town: 6, country: 60 }; // blocks that get a tower, by a roll of their number
const TREE_IN = 160; // …and country blocks that get a world tree
export const MEGA_PAVING = '#c9c4b8';
const mod = (v, n) => ((v % n) + n) % n;
const lerp = (a, b, t) => a + (b - a) * t;
const TOWER_FORMS = ['setback', 'twisting', 'bundled', 'diagrid', 'needle', 'buttressed', 'megaframe'];

// ---- in the blocks --------------------------------------------------------------------------------------------------

// What block (a, b) holds, or null: { id, kind: 'tower' | 'worldTree', rect { u, v, w, h } (tiles from the block's corner, a
// square), isTown }. The same whatever the civilization: a natural planet has no towers, but the block stays theirs.
const blocks = new Map();
export function megaBlockOf(f, a, b) {
  if (!isWindow(f.base)) return null;
  const roads = ROAD_PERIOD * (f.round / (W * W)); // a block keeps its number across the seam
  const id = `${f.name}:mega:${mod(a, roads)},${b}`;
  const key = f.base + '|' + id + '|' + keepOutVersion();
  if (!blocks.has(key)) {
    if (blocks.size > 4000) blocks.delete(blocks.keys().next().value);
    blocks.set(key, planBlock(f, a, b, id));
  }
  return blocks.get(key);
}

function planBlock(f, a, b, id) {
  const [X0, Y0] = [roadPos(a, 'x'), roadPos(b, 'y')];
  const [w, h] = [roadPos(a + 1, 'x') - X0, roadPos(b + 1, 'y') - Y0];
  if (Math.min(w, h) < LEAST_BLOCK) return null;
  const roll = hs(id) % 1000;
  const gxOf = (u) => X0 + u - f.offset;
  const isTown = isInTown(f.base, gxOf(w / 2), Y0 + h / 2);
  const kind =
    roll < 1000 / ONE_IN[isTown ? 'town' : 'country'] ? 'tower' : !isTown && roll >= 1000 - 1000 / TREE_IN ? 'worldTree' : null; // prettier-ignore
  if (!kind) return null;
  if (venueOf(f, a, b)) return null; // a stadium got there first
  const side = Math.min(w, h) - 2 * MARGIN;
  const rect = { u: Math.floor((w - side) / 2), v: Math.floor((h - side) / 2), w: side, h: side };
  // dry, level ground all over, open or (in a town) lots a tower takes the place of: no road, river, lake, coast or
  // mountain slope in it
  const isFree = (kind) => kind === 'grass' || (isTown && kind === 'bld');
  for (let v = rect.v; v <= rect.v + side; v += SAMPLE)
    for (let u = rect.u; u <= rect.u + side; u += SAMPLE) {
      const [gx, gy] = [gxOf(Math.min(u, rect.u + side - 1)), Y0 + Math.min(v, rect.v + side - 1)];
      if (!isFree(streetLayout(f, gx, gy)) || !isDryLand(f.base, gx, gy) || landAt(f.base, gx, gy))
        return null;
    }
  if (isKeptOut(f.base, { gx: gxOf(rect.u), gy: Y0 + rect.v, w: side, h: side })) return null;
  return { id, kind, rect, isTown };
}

// The blocks with one reaching into the tiles [x0, x1) × [y0, y1) of `seed`'s window (planet-wide): [{ X0, Y0, site }].
function blocksIn(f, x0, x1, y0, y1) {
  const out = [];
  for (let a = roadFloor(x0, 'x'); roadPos(a, 'x') < x1; a++)
    for (let b = roadFloor(y0, 'y'); roadPos(b, 'y') < y1; b++) {
      const site = megaBlockOf(f, a, b);
      if (site) out.push({ X0: roadPos(a, 'x'), Y0: roadPos(b, 'y'), site });
    }
  return out;
}

// What stands on a block for a civilization (null: none but the world trees): { kind, label, parts, height }, its foot
// in the middle of the rect, on the ground at 0. Cached.
const designs = new Map();
export function megaDesign(site, civ) {
  if (site.kind === 'tower' && (civ === null || civ === undefined)) return null;
  const key = site.id + '|' + civ;
  if (designs.has(key)) return designs.get(key);
  const r = rng(hs(site.id + ':design'));
  const side = site.rect.w;
  let out;
  if (site.kind === 'worldTree') {
    // the trunk's flared foot and its roots stay on the block; the boughs spread high over the streets round it
    const height = Math.min(side * 5.2, 300) * (0.75 + 0.25 * r());
    const tree = worldTreeParts(r, height, null, '#6b4a32', { reach: side / 2 - 1 });
    out = { kind: 'worldTree', label: `World tree, ${km(height)} tall`, parts: tree.parts, height };
  } else {
    const room = side * 0.95; // the foot's widest
    const most = (form) => (SLENDER[form] * room) / METRE; // metres
    // in a town a skyscraper (an observation tower now and then), out in the country an observation tower; as tall as
    // the level builds, at most what its form can stand on the block
    const options = site.isTown
      ? r() < 0.12
        ? ['needle']
        : TOWER_FORMS.filter((f) => f !== 'needle')
      : ['needle'];
    const cap = Math.min(TALLEST[civ], site.isTown ? Infinity : 600, Math.max(...options.map(most)));
    let metres = lerp(Math.min(150, cap), cap, r() ** (site.isTown ? 1.4 : 1));
    let forms = options.filter((f) => formsFor(metres).includes(f) && most(f) >= metres);
    for (; !forms.length && metres > 60; metres *= 0.9)
      forms = options.filter((f) => formsFor(metres * 0.9).includes(f) && most(f) >= metres * 0.9);
    if (!forms.length) return null;
    const tower = designTower(r, metres, forms[Math.floor(r() * forms.length)]);
    out = { kind: 'tower', form: tower.form, label: `${FORM_NAMES[tower.form]}, ${km(tower.height)} tall`, parts: tower.parts, height: tower.height }; // prettier-ignore
  }
  if (designs.size > 2000) designs.delete(designs.keys().next().value);
  designs.set(key, out);
  return out;
}

export const FORM_NAMES = {
  setback: 'Setback skyscraper',
  twisting: 'Twisting skyscraper',
  bundled: 'Bundled-tube skyscraper',
  diagrid: 'Diagrid tower',
  needle: 'Observation tower',
  buttressed: 'Buttressed-core supertall',
  megaframe: 'Megaframe megatall',
  cone: 'Arcology mountain',
  hive: 'Hive tower',
};
export const km = (blocks) => {
  const m = blocks / METRE;
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`;
};

// Paves the ground of the towers and world trees reaching into a cell (its seed): `mega` = the kind, nothing to plant, grow,
// farm or stand there. Their shapes are drawn by ui/three/skyline.js for the whole street at once.
export function addMegas(g, seed, civ) {
  const f = realFrame(seed);
  if (!f.wrap || !isWindow(f.base)) return g;
  const rows = g.length / W;
  const found = blocksIn(f, f.ox, f.ox + W, f.gy0, f.gy0 + rows).filter(({ site }) => megaDesign(site, civ));
  if (!found.length) return g;
  const out = g.slice();
  for (const { X0, Y0, site } of found) {
    const { rect } = site;
    for (let v = rect.v; v < rect.v + rect.h; v++)
      for (let u = rect.u; u < rect.u + rect.w; u++) {
        const [x, y] = [X0 + u - f.ox, Y0 + v - f.gy0];
        if (x < 0 || y < 0 || x >= W || y >= rows) continue;
        const { crop, camp, ruin, park, ...rest } = out[y * W + x]; // eslint-disable-line no-unused-vars
        const n = rest.n === NAMES.bld ? NAMES.grass : rest.n; // the tower takes the lots' place
        out[y * W + x] = { ...rest, n, tex: 'stone', c: MEGA_PAVING, mega: site.kind, noPlant: true, noTree: true, noFeature: true }; // prettier-ignore
      }
  }
  return out;
}

// The solid parts near the ground of the towers and world trees reaching into a cell, as boxes in the roads.js format (cell
// tiles, y from the ground): for solids.js, so nobody walks through a tower's foot or a world tree's trunk. Never drawn.
export function megaSolidBoxes(g, seed, civ) {
  if (!g.some((cell) => cell.mega)) return [];
  const f = realFrame(seed);
  const rows = g.length / W;
  const out = [];
  for (const { X0, Y0, site } of blocksIn(f, f.ox, f.ox + W, f.gy0, f.gy0 + rows)) {
    const design = megaDesign(site, civ);
    if (!design) continue;
    const [cx, cz] = [X0 + site.rect.u + site.rect.w / 2 - f.ox, Y0 + site.rect.v + site.rect.h / 2 - f.gy0];
    for (const b of footBoxes(design.parts)) {
      const [x, z] = [cx + b.x, cz + b.z];
      if (x + b.w < -1 || z + b.d < -1 || x - b.w > W + 1 || z - b.d > rows + 1) continue;
      out.push({ ...b, x, z });
    }
  }
  return out;
}

const LOW = 40; // blocks: how high up the solid boxes go (nobody but a flyer goes higher, and flyers keep to open sky)
// Boxes standing in for a design's shapes where they meet the ground: boxes as they are, a square prism as itself, a round
// one as an octagon of two squares, a leg or root as boxes along its low part.
export function footBoxes(parts) {
  const out = [];
  for (const p of parts) {
    if (p.s === 'box' && p.y < 1)
      out.push({ x: p.x, z: p.z, y: 0, w: p.w, d: p.d, h: Math.min(LOW, p.y + p.h), yaw: -(p.ry ?? 0) }); // prettier-ignore
    else if (p.s === 'cyl' && p.y < 1) {
      const h = Math.min(LOW, p.y + p.h);
      if ((p.sides ?? 16) === 4) out.push({ x: p.x, z: p.z, y: 0, w: p.r0 * Math.SQRT2, d: p.r0 * Math.SQRT2, h, yaw: -(p.ry ?? 0) }); // prettier-ignore
      // an octagon round it: one square as wide as it, one turned an eighth with its corners on it
      else for (const [yaw, w] of [[0, 2 * p.r0], [Math.PI / 4, Math.SQRT2 * p.r0]]) out.push({ x: p.x, z: p.z, y: 0, w, d: w, h, yaw }); // prettier-ignore
    } else if (p.s === 'beam' && Math.min(p.from[1], p.to[1]) < 3) {
      const [a, b] = p.from[1] <= p.to[1] ? [p.from, p.to] : [p.to, p.from];
      const rise = b[1] - a[1];
      const steps = 8;
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps;
        const y = a[1] + rise * t;
        if (y > LOW) break;
        const [x, z] = [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t];
        const long = Math.hypot(b[0] - a[0], b[2] - a[2]) / steps;
        const yaw = Math.atan2(b[2] - a[2], b[0] - a[0]);
        out.push({ x, z, y: 0, w: long + p.r, d: p.r * 2, h: y + p.r, yaw });
      }
    }
  }
  return out;
}

// ---- out at sea and in the sky --------------------------------------------------------------------------------------

const GRID = 520; // tiles: the sea and sky sites are one to a square this wide, planet-wide, where the sea or sky allows
// The sea and sky sites round a street, in the street's own frame (blocks from its middle): [{ kind, label, x, y, z, parts,
// height }]. `ground` from mountains.js horizonGround.
function openSites(seed, civ, ground) {
  if (civ === null || civ < 1 || !ground) return [];
  const f = realFrame(seed);
  const [mx, my] = [f.gx0 + W / 2, f.gy0 + H / 2]; // the street's middle, window tiles
  const out = [];
  const round = f.round / GRID;
  for (let j = Math.floor((my - MEGA_REACH) / GRID); j <= Math.floor((my + MEGA_REACH) / GRID); j++)
    for (
      let i = Math.floor((mx + f.offset - MEGA_REACH) / GRID);
      i <= Math.floor((mx + f.offset + MEGA_REACH) / GRID);
      i++
    ) {
      const id = `${f.name}:open:${mod(i, round)},${j}`;
      const r = rng(hs(id));
      const [gx, gy] = [(i + 0.2 + 0.6 * r()) * GRID - f.offset, (j + 0.2 + 0.6 * r()) * GRID];
      const [x, z] = [gx - mx, gy - my];
      if (Math.hypot(x, z) > MEGA_REACH) continue;
      const roll = r();
      const clearSea = (rad) =>
        [[0, 0], ...Array.from({ length: 12 }, (_, k) => [Math.cos((k * Math.PI) / 6), Math.sin((k * Math.PI) / 6)])]
          .flatMap(([u, v]) => [[x + u * rad, z + v * rad], [x + u * rad * 0.5, z + v * rad * 0.5]])
          .every(([u, v]) => ground.isSea(u, v)); // prettier-ignore
      if (civ >= 2 && roll < 0.35) {
        // a city the size of a mountain, standing in the open sea
        const form = civ >= 3 ? 'hive' : 'cone';
        let metres = lerp(civ >= 3 ? 3000 : 1800, TALLEST[civ], r());
        for (let t = 0; t < 6; t++, metres *= 0.8) {
          const foot = (metres * METRE) / SLENDER[form];
          if (!clearSea(foot / 2 + 40)) continue;
          const tower = designTower(r, metres, form);
          out.push({ kind: 'seaArcology', label: `${FORM_NAMES[form]} at sea, ${km(tower.height)} tall`, x, y: 0, z, parts: tower.parts, height: tower.height }); // prettier-ignore
          break;
        }
      } else if (roll < 0.6) {
        const rad = 60 + r() * 50 * civ;
        if (clearSea(rad + 40)) out.push({ kind: 'islandCity', label: `Island city, ${km(rad * 2)} across`, x, y: 1, z, parts: islandCityParts(r, rad, civ), height: rad }); // prettier-ignore
      } else if (civ >= 3 && roll > 0.85) {
        const rad = 150 + r() * 110;
        out.push({ kind: 'skyCitadel', label: 'Sky citadel, a city of gold on a floating rock', x, y: 650 + r() * 200, z, parts: citadelParts(r, rad).parts, height: rad * 1.9 }); // prettier-ignore
      }
    }
  return out;
}

// How far from a street's middle its window of the planet's land reaches (world.js windowOf: W columns and SPAN + 24 rows of
// cells round it): the blocks past it are not known the same from every street, so a street shows none of them.
const KNOWN = { x: (W / 2 - 1) * W, z: (SPAN / 2 + 11.5) * H };

// Everything of these round the street at `seed` (its middle cell), in the street's frame: [{ kind, label, x, y, z, parts,
// height, onGround? }]. The towers and trees stand on the ground (y 0: the caller lifts them onto it), within the street's
// window of the land; the sea and sky ones out to MEGA_REACH. In steps (game/steps.js): the first look at a planet's land
// takes a while.
const around = new Map();
export function* megaSitesSteps(seed, civ) {
  const key = seed + '|' + civ + '|' + keepOutVersion();
  if (around.has(key)) return around.get(key);
  const f = realFrame(seed);
  const out = [];
  if (f.wrap && isWindow(f.base)) {
    const [mx, my] = [f.ox + W / 2, f.gy0 + H / 2]; // real columns for the blocks
    const [x0, x1] = [mx - Math.min(KNOWN.x, MEGA_REACH), mx + Math.min(KNOWN.x, MEGA_REACH)];
    const [y0, y1] = [my - Math.min(KNOWN.z, MEGA_REACH), my + Math.min(KNOWN.z, MEGA_REACH)];
    for (let a = roadFloor(x0, 'x'); roadPos(a, 'x') < x1; a++) {
      for (let b = roadFloor(y0, 'y'); roadPos(b, 'y') < y1; b++) {
        const [X0, Y0] = [roadPos(a, 'x'), roadPos(b, 'y')];
        if (X0 < x0 || Y0 < y0 || roadPos(a + 1, 'x') > x1 || roadPos(b + 1, 'y') > y1) continue; // not all known
        const site = megaBlockOf(f, a, b);
        const design = site && megaDesign(site, civ);
        if (!design) continue;
        const [x, z] = [X0 + site.rect.u + site.rect.w / 2 - mx, Y0 + site.rect.v + site.rect.h / 2 - my];
        out.push({ ...design, x, y: 0, z, onGround: true });
      }
      yield;
    }
    out.push(...openSites(seed, civ, horizonGround(seed)));
  }
  if (around.size > 8) around.delete(around.keys().next().value);
  around.set(key, out);
  return out;
}
// The same all at once.
export function megaSitesAround(seed, civ) {
  const steps = megaSitesSteps(seed, civ);
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

// The highest point of any of them over (x, z) of the street's frame, within `reach` of it: sky islands keep over them.
export function megaTopNear(list, x, z, reach) {
  let top = 0;
  for (const s of list) {
    if (s.kind === 'skyCitadel') continue;
    const spread =
      s.kind === 'worldTree' ? s.height * 0.6 : s.kind === 'islandCity' ? s.height : s.height / 3;
    if (Math.hypot(s.x - x, s.z - z) < reach + spread) top = Math.max(top, s.y + s.height);
  }
  return top;
}
