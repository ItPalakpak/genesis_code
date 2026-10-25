// Map rendering: tiles, then characters with a tier ring, sprite, selection box and name label.
import { TIERS, BASE, W, H, T } from '../game/world.js';
import { state, characters, colourOf } from '../game/state.js';
import { clamp } from '../game/sim.js';
import { THEME_EVENT } from './theme.js';

const MAX_RING = 6;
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
  ctx.arc(px + 8, py + 8, 7 + ring * 1.5, 0, 6.3);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.fillStyle = c.hurt ? '#ff3030' : '#f1c9a0';
  ctx.fillRect(px + 6, py + 2, 4, 4);
  ctx.fillStyle = colour;
  ctx.fillRect(px + 5, py + 6, 6, 6);
  ctx.fillStyle = '#222';
  const step = (state.frame + c.x) % 2; // two-frame walk cycle
  ctx.fillRect(px + 5 + step, py + 12, 2, 3);
  ctx.fillRect(px + 9 - step, py + 12, 2, 3);

  if (c === state.selected) {
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 1, py + 1, T - 2, T - 2);
  }
  if (c === state.controlled) {
    ctx.fillStyle = theme.paper;
    ctx.fillRect(px + 6, py - 3 - (state.frame % 2), 4, 2);
  }
  if (c === state.selected || c === state.controlled) {
    ctx.font = LABEL_FONT;
    ctx.fillStyle = theme.paper;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 3;
    const label = c.name + ' · ' + TIERS[c.t].name;
    ctx.strokeText(label, px - 6, py - 6);
    ctx.fillText(label, px - 6, py - 6);
  }
}

function drawFrame(ctx) {
  const v = state.view;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      ctx.fillStyle = v.g[y * W + x].c;
      ctx.fillRect(x * T, y * T, T, T);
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
