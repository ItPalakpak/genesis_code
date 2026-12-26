// Paints the pixel patterns from game/pixelPatterns.js into small canvases, cached, for the 2D map and 3D textures.
import { TILE, SPRITE_W, SPRITE_H, tilePixels, spritePixels, windowPixels } from '../game/pixelPatterns.js';

const cache = new Map();

function paint(pixels, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  pixels.forEach((c, i) => {
    if (!c) return; // transparent
    img.data[i * 4] = parseInt(c.slice(1, 3), 16);
    img.data[i * 4 + 1] = parseInt(c.slice(3, 5), 16);
    img.data[i * 4 + 2] = parseInt(c.slice(5, 7), 16);
    img.data[i * 4 + 3] = 255;
  });
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function cached(key, make) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}

export const tileCanvas = (name, face, colour, variant) =>
  cached(`t|${name}|${face}|${colour}|${variant}`, () =>
    paint(tilePixels(name, face, colour, variant), TILE, TILE),
  );

// The panes of a block kind's windows, white on black (see windowPixels).
export const windowCanvas = (name) => cached(`w|${name}`, () => paint(windowPixels(name), TILE, TILE));

export const spriteCanvas = (frame, look) =>
  cached(`s|${frame}|${look.cloth}|${look.skin}|${look.hair}|${look.hurt}`, () =>
    paint(spritePixels(frame, look), SPRITE_W, SPRITE_H),
  );
