// The 2D maps of the realms in space in the smooth style, seen from above: a star system, a galaxy, a universe and a
// multiverse, each painted onto ctx by a generator (it yields where a frame may end) from the placements its 3D view uses (game/space.js, game/spaceCiv.js).
// What can be entered sits on its own tile. A planet stays there too, while in 3D it moves along its orbit.
import { W, H, T, NAMES, hs, rng, multiverseSeeds } from '../game/world.js';
import {
  SYSTEM_ROW,
  GALAXY_ROW,
  GALAXY_BODIES,
  MULTIVERSE_ROW,
  bubbleLinks,
  bubbles,
  filamentLinks,
  galaxyHalo,
  galaxyStars,
  orbitOf,
  scatter,
  webNodes,
} from '../game/space.js';
import { galaxyCiv, multiverseCiv, systemCiv, universeCiv } from '../game/spaceCiv.js';

const [WIDE, HIGH] = [W * T, H * T];
const TURN = 2 * Math.PI;
const NEBULAE = ['#6b4fa0', '#a04f8a', '#4f6ba0'];
const METAL = '#b4bcc4';
const GATE = '#7fe0ff';

const middleOf = ({ x, y }) => [(x + 0.5) * T, (y + 0.5) * T];
// A point of a 3D disc (its centre on the middle tile, `row` units a row) on the map.
const fromDisc = ({ x, z }, row) => middleOf({ x: x + W / 2, y: z / row + H / 2 });
// Where on its tile something is drawn: a little off the middle, or things stand in rows and columns.
const OFF = 0.6;
const placeOf = (seed, { x, y }) => {
  const r = rng(hs(`${seed}:mapplace:${x},${y}`));
  return middleOf({ x: x + (r() - 0.5) * OFF, y: y + (r() - 0.5) * OFF });
};
// Every tile of one kind, [{ x, y, c }].
const tilesOf = (g, name) =>
  g.flatMap((cell, i) => (cell.n === name ? [{ x: i % W, y: Math.floor(i / W), c: cell.c }] : []));

function disc(ctx, x, y, r, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TURN);
  ctx.fill();
}
function ring(ctx, x, y, rx, ry, colour, width, turn = 0) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, turn, 0, TURN);
  ctx.stroke();
}
const clear = (colour, share) => `color-mix(in srgb, ${colour} ${share * 100}%, transparent)`;

// A soft light: `colour` at `strength` in the middle, nothing at r. Lights add up.
function glow(ctx, x, y, r, colour, strength = 1) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, clear(colour, strength));
  light.addColorStop(0.35, clear(colour, strength * 0.4));
  light.addColorStop(1, clear(colour, 0));
  ctx.globalCompositeOperation = 'lighter';
  disc(ctx, x, y, r, light);
  ctx.globalCompositeOperation = 'source-over';
}

// A ball lit from the upper left.
function ball(ctx, x, y, r, colour) {
  const lit = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
  lit.addColorStop(0, `color-mix(in srgb, ${colour}, white 45%)`);
  lit.addColorStop(0.5, colour);
  lit.addColorStop(1, `color-mix(in srgb, ${colour}, black 55%)`);
  disc(ctx, x, y, r, lit);
}

function sky(ctx, seed, colour, stars = 260) {
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, WIDE, HIGH);
  const r = rng(hs(seed + ':mapsky'));
  for (let i = 0; i < stars; i++)
    disc(ctx, r() * WIDE, r() * HIGH, 0.5 + r() * 0.7, `rgb(255 255 255 / ${0.2 + r() * 0.5})`);
}

const SUN = '#ffd24a';
const SUN_REACH = 2.2; // tiles from the middle that gen() makes part of the sun
export function* paintSystem(ctx, view, seed, civ) {
  sky(ctx, seed, '#05060f');
  const [cx, cy] = middleOf({ x: W / 2, y: H / 2 });
  const planets = tilesOf(view.g, NAMES.planet);
  for (const p of planets) {
    const { r } = orbitOf(p.x, p.y);
    ring(ctx, cx, cy, r * T, (r / SYSTEM_ROW) * T, '#3a4170', 1.4);
  }
  const r = rng(hs(seed + ':mapbelt'));
  for (const tile of tilesOf(view.g, NAMES.belt)) {
    const [x, y] = middleOf(tile);
    for (let k = 0; k < 5; k++)
      disc(ctx, x + (r() - 0.5) * T * 1.3, y + (r() - 0.5) * T * 1.3, 1 + r() * 1.6, ['#8a8a8a', '#6a6660', '#9a8f80'][k % 3]);
  } // prettier-ignore

  yield;
  const built = systemCiv(seed, civ);
  const suns = tilesOf(view.g, NAMES.sun);
  if (suns.some((s) => orbitOf(s.x, s.y).r <= SUN_REACH)) drawSun(ctx, cx, cy, 1.9 * T);
  for (const s of suns) if (orbitOf(s.x, s.y).r > SUN_REACH) drawSun(ctx, ...middleOf(s), 0.55 * T);
  if (built) drawSwarm(ctx, seed, built, cx, cy);

  for (const p of planets) {
    const [x, y] = middleOf(p);
    const h = hs(`${seed}:planet:${p.x},${p.y}`); // size and ring as in 3D
    const size = (0.55 + (h % 3) * 0.18) * T;
    ball(ctx, x, y, size, p.c);
    if (h % 4 === 0) ring(ctx, x, y, size * 1.7, size * 0.6, clear(p.c, 0.7), 3, -0.3);
  }
}
function drawSun(ctx, x, y, r) {
  glow(ctx, x, y, r * 3.2, SUN, 0.7);
  const face = ctx.createRadialGradient(x, y, 0, x, y, r);
  face.addColorStop(0, '#fff6d0');
  face.addColorStop(0.75, SUN);
  face.addColorStop(1, '#ffb52e');
  disc(ctx, x, y, r, face);
}
// Collectors round the sun, and stations.
function drawSwarm(ctx, seed, { swarm, stations }, cx, cy) {
  const r = rng(hs(seed + ':mapswarm'));
  for (let i = 0; i < swarm.count; i++) {
    const [far, a] = [(swarm.inner + r() * (swarm.outer - swarm.inner)) * T, r() * TURN];
    disc(ctx, cx + Math.cos(a) * far, cy + (Math.sin(a) * far) / SYSTEM_ROW, 1.2, '#7fa4ea');
  }
  for (const s of stations) {
    const [x, y] = [cx + Math.cos(s.angle) * s.radius * T, cy + (Math.sin(s.angle) * s.radius * T) / SYSTEM_ROW];
    ring(ctx, x, y, 4, 4, METAL, 1.6);
    disc(ctx, x, y, 1.6, GATE);
  } // prettier-ignore
}

const CLOUD_STARS = 6000;
const HALO_STARS = 300;
export function* paintGalaxy(ctx, view, seed, civ) {
  sky(ctx, seed, '#03030a');
  const on = (p) => fromDisc(p, GALAXY_ROW);
  for (const tile of tilesOf(view.g, NAMES.dust))
    glow(ctx, ...middleOf(tile), 2.2 * T, NEBULAE[hs(`${seed}:neb:${tile.x},${tile.y}`) % 3], 0.16);
  const clouds = scatter(seed + ':clouds', GALAXY_BODIES.clouds, { inner: 5, outer: 18, height: 1 });
  clouds.forEach((p, i) => glow(ctx, ...on(p), (3 + p.k * 2) * T, NEBULAE[i % 3], 0.35));

  yield;
  for (const s of galaxyHalo(seed, HALO_STARS)) disc(ctx, ...on(s), 0.6, 'rgb(255 207 154 / 0.6)');
  yield;
  const cloud = galaxyStars(seed, CLOUD_STARS);
  for (const [i, s] of cloud.entries()) {
    if (i % 500 === 0) yield;
    const [x, y] = on(s);
    // young and blue out in the arms, old and warm in the middle
    ctx.fillStyle = `rgb(${159 + 96 * s.heat} ${184 + 33 * s.heat} ${255 - 95 * s.heat} / 0.65)`;
    ctx.fillRect(x - 0.6, y - 0.6, 1.2, 1.2);
  }
  const [cx, cy] = on({ x: 0, z: 0 });
  glow(ctx, cx, cy, 5 * T, '#ffe2b0', 0.75);

  yield;
  const stars = tilesOf(view.g, NAMES.star);
  for (const [i, s] of stars.entries()) {
    if (i % 20 === 0) yield;
    const [x, y] = placeOf(seed, s);
    glow(ctx, x, y, T * 0.95, s.c, 0.8);
    disc(ctx, x, y, 2.6, s.c);
  }
  disc(ctx, cx, cy, 0.55 * T, '#000000'); // the black hole at the heart
  ring(ctx, cx, cy, 0.7 * T, 0.7 * T, '#ffc070', 2.4);

  const built = galaxyCiv(seed, civ, stars);
  if (!built) return;
  for (const s of built.dimmed) ring(ctx, ...placeOf(seed, s), 5, 5, '#8a7a5a', 1.6);
  const [x, y] = placeOf(seed, built.ringworld.at);
  ring(ctx, x, y, built.ringworld.radius * T, (built.ringworld.radius * T) / GALAXY_ROW, METAL, 2.6);
}

export function* paintUniverse(ctx, view, seed, civ) {
  sky(ctx, seed, '#020208');
  const r = rng(hs(seed + ':mapweb'));
  const filaments = tilesOf(view.g, NAMES.fil);
  for (const tile of filaments) glow(ctx, ...placeOf(seed, tile), 1.7 * T, tile.c, 0.22);
  yield;
  // the strands themselves, joined tile to tile
  ctx.beginPath();
  for (const [a, b] of filamentLinks(view.g)) {
    ctx.moveTo(...placeOf(seed, a));
    ctx.lineTo(...placeOf(seed, b));
  }
  ctx.strokeStyle = 'rgb(157 139 228 / 0.22)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  for (const tile of filaments) {
    const [x, y] = middleOf(tile);
    for (let k = 0; k < 6; k++)
      disc(ctx, x + (r() - 0.5) * T * 1.2, y + (r() - 0.5) * T * 1.2, 0.6 + r() * 0.9, k % 2 ? tile.c : '#f0eaff');
  } // prettier-ignore
  yield;
  const nodes = webNodes(view.g);
  for (const node of nodes) glow(ctx, ...placeOf(seed, node), 0.9 * T, '#d8ccff', 0.3);

  for (const tile of tilesOf(view.g, NAMES.clus)) {
    const [x, y] = placeOf(seed, tile);
    glow(ctx, x, y, T, tile.c, 0.8);
    disc(ctx, x, y, 2.8, tile.c);
    for (let k = 0; k < 5; k++)
      disc(ctx, x + (r() - 0.5) * T * 1.3, y + (r() - 0.5) * T * 1.3, 0.8, '#ffffff');
  }
  for (const gate of universeCiv(seed, civ, nodes)?.gates ?? [])
    ring(ctx, ...placeOf(seed, gate), 7, 7, GATE, 2);
}

const MEMBRANE = [207, 208, 255];
const LIGHT = 0.4; // of a border between two universes…
const LIGHT_REACH = 0.4; // …and how far it reaches, in tiles
const HALF = 2; // the ground of the multiverse is worked out at half size, then blended
export function* paintMultiverse(ctx, view, seed, civ) {
  ctx.drawImage(yield* membranes(view.seed), 0, 0, WIDE, HIGH);
  yield;
  const list = bubbles(seed);
  const on = (b) => fromDisc(b, MULTIVERSE_ROW);
  const link = (a, b, colour, width, dash = []) => {
    const [[ax, ay], [bx, by]] = [on(list[a]), on(list[b])];
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo((ax + bx) / 2 + (by - ay) * 0.12, (ay + by) / 2 - (bx - ax) * 0.12, bx, by);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  const { folds, wormholes } = bubbleLinks(list);
  for (const { i, j } of folds) link(i, j, `hsl(${list[i].hue} 50% 65% / 0.4)`, 9);
  for (const { i, j } of wormholes) link(i, j, `hsl(${list[j].hue} 50% 75% / 0.8)`, 3, [2, 5]);
  for (const [i, j] of multiverseCiv(civ, list)?.links ?? []) link(i, j, GATE, 1.6);

  for (const b of list) drawBubble(ctx, ...on(b), b.r * T, `hsl(${b.hue} 45% 55%)`, `${seed}:${b.hue}`);
  // universes the player added on the membranes: plain colours, where the map's own are hsl()
  for (const u of tilesOf(view.g, NAMES.universe))
    if (u.c[0] === '#') drawBubble(ctx, ...middleOf(u), 0.6 * T, u.c, `${seed}:${u.x},${u.y}`);
}

function drawBubble(ctx, x, y, r, colour, seed) {
  const skin = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
  skin.addColorStop(0, clear(colour, 0.25));
  skin.addColorStop(0.75, clear(colour, 0.45));
  skin.addColorStop(1, clear(colour, 0.95));
  disc(ctx, x, y, r, skin);
  const pick = rng(hs(seed + ':mapbubble'));
  for (let i = 0; i < 26; i++) {
    const [far, a] = [Math.sqrt(pick()) * r * 0.8, pick() * TURN];
    disc(ctx, x + Math.cos(a) * far, y + Math.sin(a) * far, 0.7 + pick() * 0.6, 'rgb(255 255 255 / 0.85)');
  }
  ring(ctx, x, y, r, r, `color-mix(in srgb, ${colour}, white 35%)`, 1.4);
  glow(ctx, x - r * 0.4, y - r * 0.45, r * 0.45, '#ffffff', 0.35);
}

// Each universe's part of space in a dark shade of its colour, with a faint light along the borders between them
// (the same Voronoi cells as gen(), worked out between the tiles too).
function* membranes(seed) {
  const [w, h] = [WIDE / HALF, HIGH / HALF];
  const seeds = multiverseSeeds(seed).map((p) => ({ ...p, rgb: hueRgb(p.hue) }));
  const image = new ImageData(w, h);
  for (let py = 0; py < h; py++) {
    yield;
    for (let px = 0; px < w; px++) {
      const [x, y] = [((px + 0.5) * HALF) / T - 0.5, ((py + 0.5) * HALF) / T - 0.5];
      const far = (p) => (p.x - x) ** 2 + ((p.y - y) * MULTIVERSE_ROW) ** 2;
      let own = seeds[0];
      for (const p of seeds) if (far(p) < far(own)) own = p;
      let border = Infinity; // how far the nearest border is, straight across it
      for (const p of seeds)
        if (p !== own) {
          const apart = Math.hypot(p.x - own.x, (p.y - own.y) * MULTIVERSE_ROW);
          border = Math.min(border, (far(p) - far(own)) / (2 * apart));
        }
      const light = LIGHT * Math.exp(-((border / LIGHT_REACH) ** 2));
      for (let q = 0; q < 3; q++)
        image.data[(py * w + px) * 4 + q] = own.rgb[q] + (MEMBRANE[q] - own.rgb[q]) * light;
      image.data[(py * w + px) * 4 + 3] = 255;
    }
  }
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  canvas.getContext('2d').putImageData(image, 0, 0);
  return canvas;
}
// A dark shade of a hue: hsl(hue, 40%, 8%) as [r, g, b].
function hueRgb(hue) {
  const part = (n) => {
    const k = (n + hue / 30) % 12;
    return 255 * (0.08 - 0.032 * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [part(0), part(8), part(4)];
}
