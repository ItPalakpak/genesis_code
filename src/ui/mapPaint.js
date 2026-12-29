// What the smooth 2D maps share: colours as [r, g, b], soft steps and discs.
export const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
export const ease = (t) => t * t * (3 - 2 * t);
export const rgbOf = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export const css = (rgb) => `rgb(${rgb.map(Math.round).join(' ')})`;
export const WHITE = [255, 255, 255];
export const LAVA_FOAM = [255, 210, 74];
export const SHADOW = 'rgb(20 20 30 / 0.3)';

// A colour (#rrggbb) made lighter (`by` up to 1: white) or darker (down to -1: black).
const tones = new Map();
export function tone(c, by) {
  const key = c + by;
  if (!tones.has(key)) tones.set(key, css(mix(rgbOf(c), by > 0 ? WHITE : [0, 0, 0], Math.abs(by))));
  return tones.get(key);
}

export function disc(ctx, x, y, r, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fill();
}
