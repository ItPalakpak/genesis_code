// The sea on the smooth 2D street map, over a cell's picture (smoothCell.js), whose land runs on under it: its shores, painted again
// as the tide moves, and what moves all the time: breakers coming in and glinting ripples.
import { W, H, T, MIDDLE } from '../game/world.js';
import { LOOP, SHORE, crestFrom } from '../game/waves.js';
import { contour } from '../game/shoreline.js';
import { LAVA_FOAM, WHITE, clamp, css, ease, mix } from './mapPaint.js';
import { drawGlints, seaNow } from './streetLayers.js';

// --- Shores: flat colours by how deep the bed lies, foam where the water meets the land -----------------------------
export const BED = 4; // steps a tile between the places a bank's height is asked at, as in 3D
const SOFT = 0.1; // blocks deep over which land turns to water
const FOAM = 0.24; // …where it breaks
const DEEP = 0.95; // …and where the shallows end
const SHALLOW = 0.3; // how much paler they are
const WET = 0.3; // how much darker sand is that the sea has just left

export const shoreColours = (deep, liquid) => ({
  deep,
  shallow: mix(deep, WHITE, SHALLOW),
  foam: liquid === 'lava' ? LAVA_FOAM : WHITE,
});

// Paints a tile of T × T pixels into `data`. `under`: how deep the water is at (BED + 1)² places, negative on land; `wet`: how
// far above the water, in blocks, the land is still dark.
export function paintBank(data, under, { deep, shallow, foam }, wet = 0) {
  for (let py = 0; py < T; py++)
    for (let px = 0; px < T; px++) {
      const u = ((px + 0.5) / T) * BED,
        v = ((py + 0.5) / T) * BED;
      const i = Math.floor(u),
        j = Math.floor(v);
      const fx = u - i,
        fy = v - j;
      const a = j * (BED + 1) + i,
        c = a + BED + 1;
      const here =
        (under[a] * (1 - fx) + under[a + 1] * fx) * (1 - fy) + (under[c] * (1 - fx) + under[c + 1] * fx) * fy;
      const breaks = 1 - ease(clamp(here / FOAM - 0.5, 0, 1));
      const depth = ease(clamp((here - FOAM) / (DEEP - FOAM), 0, 1));
      const at = (py * T + px) * 4;
      if (here <= 0) {
        data[at] = data[at + 1] = data[at + 2] = 0;
        data[at + 3] = 255 * WET * ease(clamp((here + wet) / SOFT, 0, 1));
        continue;
      }
      for (let q = 0; q < 3; q++) {
        const water = shallow[q] + (deep[q] - shallow[q]) * depth;
        data[at + q] = water + (foam[q] - water) * breaks;
      }
      data[at + 3] = 255 * Math.max(ease(clamp(here / SOFT, 0, 1)), wet > 0 ? WET : 0);
    }
}

// A cell's shores the tide moves: `tiles` [{ x, y, under, felt }], `under` at the middle level and `felt` the share of the tide
// there, as paintBank's places. Into `ctx`, the cell's own picture of them.
export function paintShores(ctx, { tiles, colours }, tide, wet) {
  const image = new ImageData(T, T);
  const now = new Float32Array((BED + 1) ** 2);
  for (const { x, y, under, felt } of tiles) {
    for (let k = 0; k < now.length; k++) now[k] = under[k] + tide * felt[k];
    paintBank(image.data, now, colours, wet - tide);
    ctx.putImageData(image, x * T, y * T);
  }
}

// The shores of a kept cell as they are now. Painted anew when the tide has moved a step, one cell a frame.
const STEP = 0.0375; // blocks: about half a pixel of beach
let paintedAt = 0; // the frame that last painted some anew
export function drawShores(ctx, picture, view, frame) {
  const { shores } = picture;
  if (!shores?.tiles.length) return;
  const { tide, wet } = seaNow(view);
  const step = Math.round(tide / STEP);
  if (!picture.layer || (picture.step !== step && paintedAt !== frame)) {
    picture.layer ??= Object.assign(document.createElement('canvas'), { width: W * T, height: H * T });
    paintShores(picture.layer.getContext('2d'), shores, step * STEP, wet);
    picture.step = step;
    paintedAt = frame;
  }
  ctx.drawImage(picture.layer, 0, 0);
}

// --- Breakers: lines of equal distance from the land, each lit up as a wave passes it ------------------------------
const LINES = { from: 0.3, to: 2.7, apart: 0.2 }; // tiles from the land
const BUCKETS = 10; // stretches of a line take their wave's place in so many steps
const TRAIL = 0.55; // tiles behind a crest that still show
const OPEN = 0.4; // how open the sea must be (three/waves.js has the same)

// The lines of a cell: [{ far, bucket, path }]. `coastAt(x, y)`: streetTerrain.js; `origin`: the cell's corner on its street.
export function breakersOf(coastAt, [ox, oy]) {
  const lines = [];
  for (let far = LINES.from; far <= LINES.to; far += LINES.apart) {
    const paths = new Map();
    for (const [x0, y0, x1, y1] of contour((x, y) => coastAt(x, y).far, far)) {
      const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
      if (coastAt(Math.round(x), Math.round(y)).open < OPEN) continue;
      // as the 3D scene counts places, so the same waves come in on both
      const late = crestFrom(x + ox - MIDDLE * W - W / 2, y + oy - MIDDLE * H - H / 2, 0) / SHORE.long;
      const bucket = Math.floor(late * BUCKETS) % BUCKETS;
      if (!paths.has(bucket)) paths.set(bucket, new Path2D());
      paths.get(bucket).moveTo(x0 * T, y0 * T);
      paths.get(bucket).lineTo(x1 * T, y1 * T);
    }
    for (const [bucket, path] of paths) lines.push({ far, bucket, path });
  }
  return lines;
}

export function drawSmoothSea(ctx, { shores }, view) {
  if (!shores) return;
  const { seconds, bare } = seaNow(view);
  const { breakers, glints, colours } = shores;
  ctx.strokeStyle = css(colours.foam);
  ctx.lineCap = 'round';
  const waves = (seconds * SHORE.beats) / LOOP;
  for (const { far, bucket, path } of breakers) {
    if (far < bare + 0.2) continue; // it has run up the sand by there
    const crest = SHORE.long * ((((bucket + 0.5) / BUCKETS - waves) % 1) + 1);
    const behind = (far - crest + 2 * SHORE.long) % SHORE.long; // tiles since the crest came by
    if (behind > TRAIL) continue;
    const fades = clamp((LINES.to - far) / 0.8, 0, 1);
    ctx.globalAlpha = 0.85 * (1 - behind / TRAIL) * fades;
    ctx.lineWidth = 2.6 - 1.6 * (behind / TRAIL);
    ctx.stroke(path);
  }
  ctx.lineCap = 'butt';
  ctx.globalAlpha = 1;
  drawGlints(ctx, glints, css(colours.foam), seconds);
}
