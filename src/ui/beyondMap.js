// The 2D maps of the layers past the Multiverse in the smooth style: what ui/three/beyond.js shows, seen from above,
// from the same centres (game/beyondMap.js). Every realm sits on its own tiles, so clicks still go by tiles.
import { W, H, T, hs, rng } from '../game/world.js';
import { beyondCentres, levelOf } from '../game/beyondMap.js';
import { disc } from './mapPaint.js';

const [WIDE, HIGH] = [W * T, H * T];
const TURN = 2 * Math.PI;
const ROW = 1.2;
const middleOf = (x, y) => [(x + 0.5) * T, (y + 0.5) * T];
const clear = (colour, share) => `color-mix(in srgb, ${colour} ${share * 100}%, transparent)`;
const hsl = (h, s, l, a = 1) => `hsl(${Math.round(h)} ${s}% ${l}% / ${a})`;

function glow(ctx, x, y, r, colour, strength = 1) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, clear(colour, strength));
  light.addColorStop(0.4, clear(colour, strength * 0.35));
  light.addColorStop(1, clear(colour, 0));
  ctx.globalCompositeOperation = 'lighter';
  disc(ctx, x, y, r, light);
  ctx.globalCompositeOperation = 'source-over';
}
function ring(ctx, x, y, rx, ry, colour, width, dash = []) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TURN);
  ctx.stroke();
  ctx.setLineDash([]);
}
function line(ctx, ax, ay, bx, by, colour, width) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
}
function polygon(ctx, x, y, r, sides, fill, turn = 0) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let k = 0; k < sides; k++) {
    const a = turn + (k / sides) * TURN;
    ctx[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
}

// The medium under everything, by motif: the sea's swell, strata, Boundary rings, a grid, threads, terraces…
function medium(ctx, level, seed, list) {
  const tone = level.look.medium;
  const r = rng(hs(seed + ':mapmedium'));
  ctx.fillStyle = level.look.sky;
  ctx.fillRect(0, 0, WIDE, HIGH);
  for (let i = 0; i < 180; i++)
    disc(ctx, r() * WIDE, r() * HIGH, 0.4 + r() * 0.6, `rgb(255 255 255 / ${0.15 + r() * 0.4})`);
  const [cx, cy] = middleOf(W / 2 - 0.5, H / 2 - 0.5);
  const motif = level.look.motif;
  if (motif === 'sea' || motif === 'folds') {
    ctx.fillStyle = clear(tone, motif === 'sea' ? 0.85 : 0.45);
    ctx.fillRect(0, 0, WIDE, HIGH);
    for (let y = 6; y < HIGH; y += 9) {
      ctx.strokeStyle = clear('#ffffff', motif === 'sea' ? 0.06 : 0.1);
      ctx.lineWidth = motif === 'sea' ? 1 : 3;
      ctx.beginPath();
      for (let x = 0; x <= WIDE; x += 8)
        ctx[x ? 'lineTo' : 'moveTo'](x, y + Math.sin(x * 0.04 + y) * (motif === 'sea' ? 2 : 6));
      ctx.stroke();
    }
  } else if (motif === 'strata') {
    for (let k = 0; k < 9; k++) {
      ctx.fillStyle = clear(tone, 0.08 + (k % 3) * 0.05);
      ctx.fillRect(0, (k / 9) * HIGH, WIDE, HIGH / 9 - 2);
    }
  } else if (motif === 'rings' || motif === 'scales') {
    for (let k = 1; k <= 9; k++)
      ring(
        ctx,
        cx,
        cy,
        k * 2.4 * T,
        (k * 2.4 * T) / ROW,
        k % 3 === 0 ? 'rgb(255 210 122 / 0.5)' : clear(tone, 0.8),
        1.5,
      );
  } else if (motif === 'crystal') {
    for (let k = 0; k < 14; k++) line(ctx, r() * WIDE, 0, r() * WIDE, HIGH, 'rgb(207 224 255 / 0.07)', 3);
  } else if (motif === 'triad') {
    ['#c84040', '#4a2a7a', '#4080d0'].forEach((colour, k) => {
      const a = (k / 3) * TURN;
      glow(ctx, cx + Math.cos(a) * 12 * T, cy + Math.sin(a) * 7.5 * T, 15 * T, colour, 0.5);
    });
  } else if (motif === 'atlas' || motif === 'lattice') {
    const step = motif === 'atlas' ? T * 1.4 : T * 4;
    ctx.strokeStyle = motif === 'atlas' ? 'rgb(42 127 138 / 0.45)' : 'rgb(90 90 255 / 0.3)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= WIDE; x += step) line(ctx, x, 0, x, HIGH, ctx.strokeStyle, 1);
    for (let y = 0; y <= HIGH; y += step) line(ctx, 0, y, WIDE, y, ctx.strokeStyle, 1);
  } else if (motif === 'wheel') {
    ring(ctx, cx, cy, 15 * T, 10.5 * T, '#a8823a', 6);
    const hub = list[0];
    if (hub)
      for (const p of list.slice(1))
        line(ctx, ...middleOf(hub.x - 0.5, hub.y - 0.5), ...middleOf(p.x - 0.5, p.y - 0.5), '#8a6a2a', 3);
  } else if (motif === 'threads') {
    for (let x = 0; x <= WIDE; x += T * 2) line(ctx, x, 0, x, HIGH, 'rgb(192 96 144 / 0.35)', 1.5);
    for (let y = 0; y <= HIGH; y += T * 1.6) line(ctx, 0, y, WIDE, y, 'rgb(192 96 144 / 0.35)', 1.5);
  } else if (motif === 'gap') {
    glow(ctx, 0, cy, 30 * T, '#ff6a1a', 0.45);
    glow(ctx, WIDE, cy, 30 * T, '#6ad0ff', 0.45);
  } else if (motif === 'pillars' || motif === 'spires' || motif === 'range') {
    ctx.fillStyle = clear(tone, 0.9);
    ctx.fillRect(0, 0, WIDE, HIGH);
    if (motif === 'spires') for (const x of [-8, 6]) glow(ctx, cx + x * T, T * 2, 5 * T, '#ffd84a', 0.8);
  } else if (motif === 'mountain') {
    for (let k = 0; k < 13; k++) {
      const share = k / 13;
      const reach = 17 * (1 - share) * T;
      ctx.fillStyle = `color-mix(in srgb, #4a5464, #e8eef5 ${Math.round(share * share * 100)}%)`;
      ctx.beginPath();
      ctx.ellipse(cx, cy, reach, (reach * 0.62) / ROW, 0, 0, TURN);
      ctx.fill();
    }
    glow(ctx, cx, cy, 3 * T, '#ffffff', 0.7);
  }
}

// One realm on the map, by motif, at its centre: as big as its tiles reach.
function body(ctx, motif, p, size, seed) {
  const [x, y] = middleOf(p.x - 0.5, p.y - 0.5);
  const c = hsl(p.hue, 55, 60);
  const r = size * T;
  if (motif === 'sea' || motif === 'wheel') {
    disc(ctx, x, y, r, hsl(p.hue, 45, 55, 0.3));
    ring(ctx, x, y, r, r, hsl(p.hue, 55, 70, 0.9), 1.5);
    glow(ctx, x - r * 0.3, y - r * 0.3, r * 0.5, '#ffffff', 0.3);
  } else if (motif === 'strata') {
    for (let k = 0; k < 4; k++)
      polygon(ctx, x, y - k * 3, r * (0.9 - k * 0.15), 6, hsl(p.hue, 50, 55, 0.3 + k * 0.1), k * 0.4);
  } else if (motif === 'rings') {
    disc(ctx, x, y, r * 0.45, p.hue % 2 ? '#2a2440' : c);
    glow(ctx, x, y, r, p.hue % 2 ? '#4a3a70' : '#ffd890', 0.5);
  } else if (motif === 'crystal') {
    polygon(ctx, x, y, r * 0.7, 4, c, Math.PI / 4);
    glow(ctx, x, y, r, c, 0.4);
  } else if (motif === 'triad') {
    const rr = rng(hs(seed + ':mapcluster' + p.hue));
    for (let k = 0; k < 60; k++) {
      const [d, a] = [Math.sqrt(rr()) * r, rr() * TURN];
      disc(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, 0.8, c);
    }
  } else if (motif === 'atlas') {
    ctx.fillStyle = hsl(p.hue, 60, 45);
    ctx.fillRect(x - r * 0.65, y - r * 0.65, r * 1.3, r * 1.3);
    ring(ctx, x, y, r * 0.38, r * 0.38, '#bff8ff', 2);
  } else if (motif === 'folds' || motif === 'threads') {
    ring(ctx, x, y, r * 0.5, r * 0.3, c, 4);
    ring(ctx, x, y, r * 0.3, r * 0.5, c, 4);
    glow(ctx, x, y, r, c, 0.3);
  } else if (motif === 'gap') {
    const hot = p.hue < 100 || p.hue > 300;
    glow(ctx, x, y, r, hot ? '#ff7a2a' : '#8fe0ff', 0.9);
  } else if (motif === 'scales') {
    disc(ctx, x, y, r * 0.75, hsl(p.hue, 50, 50));
    ring(ctx, x, y, r * 0.3, r * 0.3, '#ffffff', 2);
  } else if (motif === 'pillars') {
    disc(ctx, x, y, r * 0.6, c);
    glow(ctx, x, y, r * 1.3, c, 0.8);
  } else if (motif === 'spires') {
    polygon(ctx, x, y, r * 0.4, 5, '#3a3214');
    glow(ctx, x, y, r * 0.5, '#ffe066', 0.6);
  } else if (motif === 'lattice') {
    ctx.strokeStyle = c;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x - r * 0.5, y - r * 0.5, r, r);
    ctx.strokeRect(x - r * 0.25, y - r * 0.25, r * 0.5, r * 0.5);
  } else if (motif === 'mountain') {
    ctx.fillStyle = hsl(p.hue, 30, 70);
    ctx.fillRect(x - 4, y - 4, 8, 8);
  } else if (motif === 'range') {
    polygon(ctx, x, y, r * 0.9, 7, '#5a6070');
    polygon(ctx, x, y, r * 0.32, 7, '#e8eef5');
  }
}

export function* paintBeyond(ctx, view, seed) {
  const level = levelOf(view.L);
  const motif = level.look.motif;
  const centres = beyondCentres(view.L, seed);
  const tiles = centres.map(() => 0);
  view.g.forEach((cell) => cell.kind === 'realm' && tiles[cell.centre]++);
  const list = centres.filter((p, i) => tiles[i]);
  medium(ctx, level, seed, list);
  yield;
  // each realm's own part of the map, faintly, so its edges show where the tiles are
  view.g.forEach((cell, i) => {
    if (cell.kind !== 'realm') return;
    ctx.fillStyle = hsl(centres[cell.centre].hue, 45, 40, 0.18);
    ctx.fillRect((i % W) * T, Math.floor(i / W) * T, T, T);
  });
  centres.forEach(
    (p, i) => tiles[i] && body(ctx, motif, p, Math.max(0.6, Math.sqrt(tiles[i] / Math.PI) * 0.75), seed),
  );
  yield;
  view.g.forEach((cell, i) => {
    const [x, y] = middleOf(i % W, Math.floor(i / W));
    if (cell.kind === 'secret') {
      glow(ctx, x, y, T * 1.4, '#d0b0ff', 0.9);
      ring(ctx, x, y, T * 0.45, T * 0.45, '#f0e6ff', 2);
    } else if (cell.kind === 'anomaly') {
      glow(ctx, x, y, T * 1.5, '#ff4fd8', 0.7);
      disc(ctx, x, y, T * 0.3, '#05000a');
      ring(ctx, x, y, T * 0.55, T * 0.3, '#ff4fd8', 1.5);
    }
  });
}
