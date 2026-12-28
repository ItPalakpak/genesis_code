// Who holds the land on one map (or one cell of a street), painted into a canvas of its own.
import { W, H, T, SPAN } from '../game/world.js';
import { STREET } from '../game/street.js';
import { claimable, claims, holderAt, streetClaims, territoryOf } from '../game/territory.js';
import { softBorders } from '../game/softBorders.js';
import { rgbOf } from './mapPaint.js';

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

const PER_TILE = 2; // spots a tile the factions' claims are worked out at; between them they are blended
// The line along a border, by how near the other side is: [pixels right and down, how solid the line is there].
const LINE = [
  [1, 0, 0.9],
  [1, 1, 0.8],
  [2, 0, 0.45],
];
const AROUND = LINE.flatMap(([a, b, solid]) =>
  [[a, b], [-b, a], [-a, -b], [b, -a]].map(([dx, dy]) => ({ dx, dy, solid })),
); // prettier-ignore

// The same with smooth borders, for the smooth style's maps: from the claims themselves, not from the tiles.
// Generators: they yield between rows and return the canvas.
export function softTerritorySteps(view) {
  const open = view.g.every(claimable);
  const holds = softBorders(view.g.map((cell) => (claimable(cell) ? 0 : -1))); // nobody holds a sun or a hole
  const canHold = open ? null : (x, y) => holds(x, y).owner === 0;
  return softLayer(view.fac, claims(view), {
    x: 0,
    y: 0,
    w: W,
    h: H,
    scale: T,
    every: 1 / PER_TILE,
    canHold,
  });
}
// A whole street at `scale` pixels a tile, and one of its cells at the map's own size.
export const softStreetSteps = (street, scale) =>
  softLayer(street.fac, streetClaims(street), { x: 0, y: 0, ...STREET, scale, every: SPAN / PER_TILE });
export const softCellSteps = ({ street, origin: [x, y] }) =>
  softLayer(street.fac, streetClaims(street), { x, y, w: W, h: H, scale: T, every: SPAN / PER_TILE });

// The w × h tiles from tile (x, y) at `scale` pixels a tile. `every`: tiles between the spots worked out.
function* softLayer(fac, claimed, area) {
  const [wide, high] = [area.w * area.scale, area.h * area.scale];
  const holder = yield* holders(claimed, area, wide, high);
  const colours = fac.map(({ c }) => rgbOf(c));
  const canvas = Object.assign(document.createElement('canvas'), { width: wide, height: high });
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(wide, high);
  for (let y = 0; y < high; y++) {
    yield;
    for (let x = 0; x < wide; x++) {
      const f = holder[y * wide + x];
      if (f < 0) continue;
      let solid = WASH_ALPHA;
      for (const to of AROUND) {
        const [nx, ny] = [x + to.dx, y + to.dy];
        if (nx < 0 || ny < 0 || nx >= wide || ny >= high) continue;
        if (holder[ny * wide + nx] !== f) solid = Math.max(solid, to.solid);
      }
      image.data.set(colours[f], (y * wide + x) * 4);
      image.data[(y * wide + x) * 4 + 3] = 255 * solid;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// Who holds each pixel of the area: a faction's index, or -1.
function* holders({ reach, scoreAt }, { x: left, y: top, w, h, scale, every, canHold }, wide, high) {
  const across = Math.ceil(w / every) + 2;
  const down = Math.ceil(h / every) + 2;
  const spots = [];
  for (const f of reach.keys()) {
    const s = new Float32Array(across * down);
    for (let k = 0; k < s.length; k++)
      s[k] = scoreAt(f, left + (k % across) * every - 0.5, top + Math.floor(k / across) * every - 0.5);
    spots.push(s);
    yield;
  }
  const holder = new Int8Array(wide * high).fill(-1);
  for (let y = 0; y < high; y++) {
    yield;
    for (let x = 0; x < wide; x++) {
      const u = (x + 0.5) / scale / every,
        v = (y + 0.5) / scale / every;
      const i = Math.floor(u),
        j = Math.floor(v);
      const fx = u - i,
        fy = v - j;
      const k = j * across + i;
      let best = -1,
        score = 1; // past it nobody reaches
      for (let f = 0; f < spots.length; f++) {
        const s = spots[f];
        const upper = s[k] * (1 - fx) + s[k + 1] * fx;
        const lower = s[k + across] * (1 - fx) + s[k + across + 1] * fx;
        const here = upper * (1 - fy) + lower * fy;
        if (here <= score) {
          best = f;
          score = here;
        }
      }
      if (best < 0 || (canHold && !canHold((x + 0.5) / scale - 0.5, (y + 0.5) / scale - 0.5))) continue;
      holder[y * wide + x] = best;
    }
  }
  return holder;
}
