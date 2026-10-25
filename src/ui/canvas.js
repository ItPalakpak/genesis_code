// Map rendering: pixel-art tiles (flat colour in space), then characters with a tier ring, sprite, selection box and name label.
import { TIERS, BASE, W, H, T } from '../game/world.js';
import { state, characters, colourOf } from '../game/state.js';
import { clamp } from '../game/sim.js';
import { THEME_EVENT } from './theme.js';
import { hasPattern, tileVariant, lookOf, SPRITE_H } from '../game/pixelPatterns.js';
import { tileCanvas, spriteCanvas } from './pixelArt.js';

const MAX_RING = 6;
const SPRITE_RISE = SPRITE_H - T;
const LABEL_FONT = '600 10px "IBM Plex Mono", monospace';

// Labels, markers and the selection box follow the Draftline theme; map tiles keep their game colours.
const theme = { ink: '#201b17', paper: '#eee6d8', accent: '#1547c5' };
function refreshThemeColours() {
  const css = getComputedStyle(document.documentElement);
  for (const k of Object.keys(theme)) theme[k] = css.getPropertyValue('--' + k).trim() || theme[k];
}

function drawCharacter(ctx, c, layer) {
  const px = c.x * T;
  const py = c.y * T;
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
  const frame = (state.frame + c.x) % 2; // two-frame walk cycle
  ctx.drawImage(spriteCanvas(frame, lookOf(c.name, colour, c.hurt)), px, py - SPRITE_RISE);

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
