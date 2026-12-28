// Who holds the land on one map (or one cell of a street), painted into a canvas of its own.
import { W, H, T } from '../game/world.js';
import { holderAt, territoryOf } from '../game/territory.js';

const WASH_ALPHA = 0.22; // faint, so the pixel art still reads under it
const EDGE = 2; // px of border drawn inside a tile where the holder changes

// Territory is drawn once per map into its own canvas, then copied each frame.
export function paintTerritory(view) {
  const { owner } = territoryOf(view);
  const canvas = document.createElement('canvas');
  canvas.width = W * T;
  canvas.height = H * T;
  const ctx = canvas.getContext('2d');
  const at = (x, y) =>
    x < 0 || y < 0 || x >= W || y >= H ? (view.street ? holderAt(view, x, y) : -1) : owner[y * W + x];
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
  return canvas;
}
