// Map rendering: pixel-art tiles (flat colour in space), then characters with a tier ring, sprite, selection box and name label.
import { TIERS, BASE, W, H, T } from '../game/world.js';
import { state, characters, colourOf } from '../game/state.js';
import { clamp } from '../game/sim.js';
import { THEME_EVENT } from './theme.js';
import { hasPattern, tileVariant, lookOf, SPRITE_H } from '../game/pixelPatterns.js';
import { tileCanvas, spriteCanvas } from './pixelArt.js';
import { territoryOf } from '../game/territory.js';
import { onWater, BOAT_PARTS } from '../game/figure.js';
import { streetRoads } from '../game/roads.js';
import { stepPosition } from '../game/motion.js';
import { worldTime } from './clock.js';

const MAX_RING = 6;
const SPRITE_RISE = SPRITE_H - T;
const LABEL_FONT = '600 10px "IBM Plex Mono", monospace';
const WASH_ALPHA = 0.22; // faint, so the pixel art still reads under it
const EDGE = 2; // px of border drawn inside a tile where the holder changes
let showTerritory = true;
let territoryLayer = { g: null, canvas: null };
let roadLayer = { g: null, canvas: null };

// F key: show or hide faction territory on the 2D map.
export function toggleTerritory() {
  showTerritory = !showTerritory;
  return showTerritory;
}

// Labels, markers and the selection box follow the Draftline theme; map tiles keep their game colours.
const theme = { ink: '#201b17', paper: '#eee6d8', accent: '#1547c5' };
function refreshThemeColours() {
  const css = getComputedStyle(document.documentElement);
  for (const k of Object.keys(theme)) theme[k] = css.getPropertyValue('--' + k).trim() || theme[k];
  territoryLayer = { g: null, canvas: null }; // banner poles use the theme ink
}

const HULL = BOAT_PARTS.find((p) => p.name === 'hull').colour;
const RIM = BOAT_PARTS.find((p) => p.name === 'gunwaleL').colour;
const BOAT_RISE = 2; // px the sprite sits up, standing in the boat

// A little rowboat under a character on water, in the same browns as the 3D boat.
function drawBoat(ctx, px, py) {
  ctx.fillStyle = HULL;
  ctx.fillRect(px + 1, py + 11, 14, 3);
  ctx.fillRect(px + 3, py + 14, 10, 1);
  ctx.fillStyle = RIM;
  ctx.fillRect(px, py + 10, 16, 1);
}

function drawCharacter(ctx, c, layer) {
  const at = stepPosition(c, worldTime());
  const px = Math.round(at.x * T);
  const afloat = onWater(state.view.g[c.y * W + c.x]);
  const py = Math.round(at.y * T) - (afloat ? BOAT_RISE : 0);
  const ring = clamp(c.t - BASE[layer], 0, MAX_RING); // bigger ring = stronger than this layer's base tier
  const colour = colourOf(c);

  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(px + 8, py + 14, 6 + ring * 1.5, 3 + ring * 0.75, 0, 0, 6.3); // ground ring at the feet
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Sprites are 1.5 tiles tall: the feet sit on the character's tile, the head pokes into the tile above.
  const frame = afloat || !at.moving ? 0 : Math.floor(at.k * 4) % 2; // two steps per tile while walking
  ctx.drawImage(spriteCanvas(frame, lookOf(c.name, colour, c.hurt)), px, py - SPRITE_RISE);
  if (afloat) drawBoat(ctx, px, py + BOAT_RISE);

  if (c === state.selected) {
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 1, py - SPRITE_RISE + 1, T - 2, T + SPRITE_RISE - 2);
  }
  if (c === state.controlled) {
    ctx.fillStyle = theme.paper;
    ctx.fillRect(px + 6, py - SPRITE_RISE - 4 - (state.frame % 2), 4, 2);
  }
  if (c === state.selected || c === state.controlled) {
    ctx.font = LABEL_FONT;
    ctx.fillStyle = theme.paper;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 3;
    const label = c.name + ' · ' + TIERS[c.t].name;
    ctx.strokeText(label, px - 6, py - SPRITE_RISE - 7);
    ctx.fillText(label, px - 6, py - SPRITE_RISE - 7);
  }
}

// Territory is drawn once per map into its own canvas, then copied each frame.
function paintTerritory(view) {
  const { owner, seats } = territoryOf(view);
  const canvas = document.createElement('canvas');
  canvas.width = W * T;
  canvas.height = H * T;
  const ctx = canvas.getContext('2d');
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : owner[y * W + x]);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const f = at(x, y);
      if (f < 0) continue;
      const px = x * T,
        py = y * T;
      ctx.fillStyle = view.fac[f].c;
      ctx.globalAlpha = WASH_ALPHA;
      ctx.fillRect(px, py, T, T);
      ctx.globalAlpha = 0.9;
      if (at(x, y - 1) !== f) ctx.fillRect(px, py, T, EDGE);
      if (at(x, y + 1) !== f) ctx.fillRect(px, py + T - EDGE, T, EDGE);
      if (at(x - 1, y) !== f) ctx.fillRect(px, py, EDGE, T);
      if (at(x + 1, y) !== f) ctx.fillRect(px + T - EDGE, py, EDGE, T);
    }
  ctx.globalAlpha = 1;
  seats.forEach((s, f) => {
    const px = s.x * T,
      py = s.y * T;
    ctx.fillStyle = theme.ink;
    ctx.fillRect(px + 4, py + 2, 2, 12); // banner pole
    ctx.fillRect(px + 6, py + 2, 8, 6);
    ctx.fillStyle = view.fac[f].c;
    ctx.fillRect(px + 7, py + 3, 6, 4);
  });
  return canvas;
}

// Street roads seen from above, matching the 3D street: pier planks, kerbs, the centre dashes and zebra crossings.
// Painted once per map into its own canvas, like territory. Lamps and lights are left out: from above they are dots.
const PLANKS = '#9a7448';
function paintRoads(view, key) {
  const canvas = document.createElement('canvas');
  canvas.width = W * T;
  canvas.height = H * T;
  const ctx = canvas.getContext('2d');
  const { boxes, piers } = streetRoads(view.g, key);
  ctx.fillStyle = PLANKS;
  for (const i of piers) ctx.fillRect((i % W) * T, Math.floor(i / W) * T, T, T);
  for (const b of boxes) {
    if (b.y < 0 || b.y > 0.1 || b.h > 0.1) continue; // posts, poles, lamp heads: not seen from above
    ctx.fillStyle = b.c;
    const w = Math.max(1, Math.round(b.w * T)),
      d = Math.max(1, Math.round(b.d * T));
    ctx.fillRect(Math.round(b.x * T - w / 2), Math.round(b.z * T - d / 2), w, d);
  }
  return canvas;
}

function drawRoads(ctx, view) {
  if (roadLayer.g !== view.g) roadLayer = { g: view.g, canvas: paintRoads(view, view.seed) };
  ctx.drawImage(roadLayer.canvas, 0, 0);
}

function drawTerritory(ctx, view) {
  if (territoryLayer.g !== view.g) territoryLayer = { g: view.g, canvas: paintTerritory(view) };
  ctx.drawImage(territoryLayer.canvas, 0, 0);
}

function drawFrame(ctx) {
  const v = state.view;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const cell = v.g[y * W + x];
      if (hasPattern(cell.n))
        ctx.drawImage(tileCanvas(cell.n, 'top', cell.c, tileVariant(x, y)), x * T, y * T);
      else {
        ctx.fillStyle = cell.c;
        ctx.fillRect(x * T, y * T, T, T);
      }
    }
  }
  if (v.L === 0) drawRoads(ctx, v);
  if (showTerritory) drawTerritory(ctx, v);
  if (state.picked) {
    ctx.setLineDash([3, 2]);
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(state.picked.x * T + 1, state.picked.y * T + 1, T - 2, T - 2);
    ctx.setLineDash([]);
  }
  if (state.hover) {
    ctx.strokeStyle = theme.paper;
    ctx.lineWidth = 1;
    ctx.strokeRect(state.hover.x * T + 0.5, state.hover.y * T + 0.5, T - 1, T - 1);
  }
  for (const c of characters()) drawCharacter(ctx, c, v.L);
}

export function startDrawing(canvas) {
  refreshThemeColours();
  document.addEventListener(THEME_EVENT, refreshThemeColours);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', refreshThemeColours);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const loop = () => {
    drawFrame(ctx);
    requestAnimationFrame(loop);
  };
  loop();
}

// Grid tile under the mouse, clamped to the map.
export function tileFromEvent(canvas, e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: clamp(Math.floor(((e.clientX - r.left) / r.width) * W), 0, W - 1),
    y: clamp(Math.floor(((e.clientY - r.top) / r.height) * H), 0, H - 1),
  };
}
