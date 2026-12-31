// The oddities of the space layers on the smooth 2D maps (game/oddities.js), over what the layer's painter drew:
// hidden realms shimmer, anomalies show as their kind, Dyson spheres as caged stars, habitats as small cylinders and
// a band world as the ring of land it is, round the sun. Each stays on its own tile, so clicks go by tiles.
import { W, T } from '../game/world.js';
import { bandWorldOf, habitatOf } from '../game/oddities.js';
import { disc } from './mapPaint.js';

const TURN = Math.PI * 2;
const at = (i) => [((i % W) + 0.5) * T, (Math.floor(i / W) + 0.5) * T];
const clear = (colour, share) => `color-mix(in srgb, ${colour} ${share * 100}%, transparent)`;

function glow(ctx, x, y, r, colour, strength) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, clear(colour, strength));
  light.addColorStop(1, clear(colour, 0));
  disc(ctx, x, y, r, light);
}
function ring(ctx, x, y, rx, ry, colour, width, turn = 0) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, turn, 0, TURN);
  ctx.stroke();
}

const LOOKS = {
  'black hole': (ctx, x, y) => {
    ring(ctx, x, y, T * 0.75, T * 0.3, '#ff8a3a', 2.5, 0.3);
    disc(ctx, x, y, T * 0.28, '#000000');
  },
  wormhole: (ctx, x, y) => {
    for (let k = 1; k <= 3; k++)
      ring(ctx, x, y, T * 0.2 * k, T * 0.2 * k, `rgb(154 124 255 / ${1 - k * 0.25})`, 1.5);
    disc(ctx, x, y, T * 0.15, '#000000');
  },
  'white hole': (ctx, x, y) => {
    glow(ctx, x, y, T * 1.2, '#ffffff', 0.9);
    disc(ctx, x, y, T * 0.2, '#ffffff');
  },
  magnetar: (ctx, x, y) => {
    ctx.strokeStyle = '#a0d0ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - T * 0.6, y + T * 0.4);
    ctx.lineTo(x + T * 0.6, y - T * 0.4);
    ctx.stroke();
    disc(ctx, x, y, T * 0.15, '#e8f4ff');
  },
  'cosmic string': (ctx, x, y) => {
    ctx.strokeStyle = '#ffe8ff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 0; k <= 12; k++)
      ctx[k ? 'lineTo' : 'moveTo'](x + (k / 6 - 1) * T * 1.4, y + Math.sin(k) * T * 0.25);
    ctx.stroke();
  },
  tear: (ctx, x, y, colour) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let k = 0; k <= 6; k++)
      ctx[k ? 'lineTo' : 'moveTo'](x + (k % 2 ? 0.2 : -0.2) * T, y + (k / 3 - 1) * T * 0.7);
    ctx.stroke();
  },
  bubble: (ctx, x, y, colour) => {
    disc(ctx, x, y, T * 0.55, clear(colour, 0.35));
    ring(ctx, x, y, T * 0.55, T * 0.55, colour, 1);
  },
  ark: (ctx, x, y) => {
    ctx.fillStyle = '#6a6a70';
    ctx.fillRect(x - T * 0.45, y - T * 0.1, T * 0.9, T * 0.2);
    disc(ctx, x - T * 0.1, y, 1.5, '#ff6030');
  },
};
const ANOMALY_LOOK = {
  'black hole': ['black hole'],
  'rogue black hole': ['black hole'],
  wormhole: ['wormhole'],
  'white hole': ['white hole'],
  magnetar: ['magnetar'],
  'cosmic string': ['cosmic string'],
  'time rift': ['tear', '#7ad0ff'],
  'tear between universes': ['tear', '#ff4fd8'],
  'bleeding membrane': ['tear', '#ff4fd8'],
  'great attractor': ['bubble', '#6a3aa8'],
  'false vacuum bubble': ['bubble', '#3affc8'],
  'dark flow': ['bubble', '#405070'],
  'derelict ark': ['ark'],
};

export function* paintOddities(ctx, view, seed) {
  if (view.L === 2) {
    const band = bandWorldOf(seed);
    if (band) {
      // the band world, round the sun at the middle of the map (tile 20, 13; rows measured 0.7 as in gen)
      const [x, y] = [(W / 2 + 0.5) * T, (13 + 0.5) * T];
      ring(
        ctx,
        x,
        y,
        band.r * T,
        band.r * 0.7 * T,
        `hsl(${band.hue} 35% 38%)`,
        Math.max(2, band.width * T * 0.8),
      );
      ring(
        ctx,
        x,
        y,
        band.r * T,
        band.r * 0.7 * T,
        'rgb(120 170 220 / 0.5)',
        Math.max(1, band.width * T * 0.3),
      );
      if (band.walls) ring(ctx, x, y, band.r * T, band.r * 0.7 * T, 'rgb(200 205 215 / 0.6)', 0.8);
    }
    if (view.from === 'dyson') {
      // the shell round this system's own sun
      const [x, y] = [(W / 2 + 0.5) * T, (13 + 0.5) * T];
      for (let k = 0; k < 10; k++)
        ring(ctx, x, y, T * 3.4, T * 3.4 * (k / 10), 'rgb(224 176 96 / 0.55)', 1, (k / 10) * Math.PI);
    }
  }
  yield;
  view.g.forEach((cell, i) => {
    const [x, y] = at(i);
    if (cell.kind === 'secret') {
      glow(ctx, x, y, T * 1.2, '#d0b0ff', 0.7);
      disc(ctx, x, y, T * 0.18, '#f0e6ff');
    } else if (cell.kind === 'anomaly') {
      const [look, colour] = ANOMALY_LOOK[cell.n] ?? ['bubble', '#ff4fd8'];
      LOOKS[look](ctx, x, y, colour);
    } else if (cell.kind === 'dyson') {
      disc(ctx, x, y, T * 0.18, '#ffd890');
      ring(ctx, x, y, T * 0.4, T * 0.4, '#e0b060', 1.5);
      ring(ctx, x, y, T * 0.4, T * 0.15, '#e0b060', 1);
    } else if (cell.kind === 'habitat') {
      const h = habitatOf(seed, i % W, Math.floor(i / W));
      const [long, wide] = [Math.min(0.9, h.length * 0.35) * T, Math.max(0.12, h.radius * 0.35) * T];
      for (const side of h.twin ? [-1, 1] : [0]) {
        ctx.save();
        ctx.translate(x + side * wide * 1.3, y);
        ctx.rotate(h.tilt);
        ctx.fillStyle = '#8a9098';
        ctx.fillRect(-long / 2, -wide, long, wide * 2);
        ctx.fillStyle = `hsl(${(h.hue % 120) + 80} 45% 40%)`;
        ctx.fillRect(-long / 2 + 1, -wide / 3, long - 2, (wide * 2) / 3);
        ctx.restore();
      }
    }
  });
}
