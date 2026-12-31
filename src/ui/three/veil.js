// What the player passes through between two layers, over the picture (crossing.js): clouds above a street, the glow
// of a planet's air, a star or a cluster, the skin of a universe's bubble. Painted once per crossing and moved by CSS,
// so it hides the wait while the next layer is built. Nothing here is clickable.
import * as THREE from 'three';
import { isBeyondRoot } from '../../game/beyondMap.js';
import { hs, rng } from '../../game/world.js';
import { realmKey } from '../../game/realms.js';
import { planetType, PLANET_TYPES } from '../../game/planetTypes.js';

const HEIGHT = 480; // small and smooth: it is all soft shapes, stretched over the window
const PUFFS = 260;
const PLANET_STEPS = 4; // a planet's path has this many steps from the multiverse
const FADE_MS = 700;
const DRIFT_MS = 3500; // longer than the slowest layer takes to build

// Per kind: how thick it gets, and its size from start to end on the way in (the way out runs backwards). Clouds must
// always cover the window, so never below 1.
const KINDS = {
  clouds: { opacity: 1, grow: [1, 1.9] },
  glow: { opacity: 0.85, grow: [0.6, 2.4] },
  bubble: { opacity: 0.9, grow: [0.5, 3] },
};

// Which veil lies between a realm and the one inside it. `path` is the inner realm's path; `colour` its tile's on the
// outer map.
export function veilFor(root, path, colour) {
  if (isBeyondRoot(root)) return { kind: 'glow', colour }; // past the Multiverse: the light of the realm passed into
  if (path.length < PLANET_STEPS) return { kind: path.length === 1 ? 'bubble' : 'glow', colour };
  const key = realmKey(root, path.slice(0, PLANET_STEPS));
  const type = PLANET_TYPES[planetType(key)];
  return path.length > PLANET_STEPS
    ? { kind: 'clouds', colour: type.clouds[0], seed: realmKey(root, path) }
    : { kind: 'glow', colour: type.air };
}

const ink = (colour, alpha, shade = 1) => {
  const c = new THREE.Color(colour).convertLinearToSRGB();
  const part = (v) => Math.round(Math.min(1, v * shade) * 255);
  return `rgba(${part(c.r)}, ${part(c.g)}, ${part(c.b)}, ${alpha})`;
};

function spot(pen, x, y, r, stops) {
  const g = pen.createRadialGradient(x, y, 0, x, y, r);
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  pen.fillStyle = g;
  pen.fillRect(x - r, y - r, r * 2, r * 2);
}

const PAINT = {
  // Round puffs heaped from the top down, each lit from above and shaded below, like the planet's own clouds.
  clouds(pen, { colour, seed }) {
    const { width, height } = pen.canvas;
    pen.fillStyle = ink(colour, 1, 0.8);
    pen.fillRect(0, 0, width, height);
    const r = rng(hs(seed + ':veil'));
    for (let i = 0; i < PUFFS; i++) {
      const size = 26 + r() * 44;
      const [x, y] = [r() * width, (i / PUFFS) * (height + 80) - 40 + r() * 30];
      const g = pen.createRadialGradient(x - size * 0.25, y - size * 0.45, size * 0.1, x, y, size);
      g.addColorStop(0, ink(colour, 1, 1.12));
      g.addColorStop(0.55, ink(colour, 1, 0.98));
      g.addColorStop(0.95, ink(colour, 1, 0.87));
      g.addColorStop(1, ink(colour, 0, 0.87));
      pen.fillStyle = g;
      pen.fillRect(x - size, y - size, size * 2, size * 2);
    }
  },
  glow(pen, { colour }) {
    const { width, height } = pen.canvas;
    spot(pen, width / 2, height / 2, height / 2, [
      [0, 'rgba(255, 255, 255, 1)'],
      [0.25, ink(colour, 0.9)],
      [0.6, ink(colour, 0.35)],
      [1, ink(colour, 0)],
    ]);
  },
  bubble(pen, { colour }) {
    const { width, height } = pen.canvas;
    spot(pen, width / 2, height / 2, height / 2, [
      [0, ink(colour, 0.12)],
      [0.7, ink(colour, 0.25)],
      [0.92, ink(colour, 0.85, 1.3)],
      [0.96, 'rgba(255, 255, 255, 0.9)'],
      [1, ink(colour, 0)],
    ]);
  },
};

// `below`: the element it lies over.
export function createVeil(below) {
  const veil = document.createElement('canvas');
  veil.className = 'map3d map3d--veil';
  veil.hidden = true;
  below.after(veil);
  const pen = veil.getContext('2d');

  function clear() {
    veil.getAnimations().forEach((a) => a.cancel());
    veil.hidden = true;
  }

  return {
    // Thickens over `ms`, as the camera leaves.
    rise(way, look, ms) {
      clear();
      veil.height = HEIGHT; // setting the size also wipes it
      veil.width = Math.round((HEIGHT * innerWidth) / innerHeight);
      PAINT[look.kind](pen, look);
      const { opacity, grow } = KINDS[look.kind];
      const [start, end] = way === 'in' ? grow : [...grow].reverse();
      veil.hidden = false;
      veil.animate([{ opacity: 0 }, { opacity }], { duration: ms, easing: 'ease-in', fill: 'forwards' });
      veil.animate([{ transform: `scale(${start})` }, { transform: `scale(${end})` }], {
        duration: DRIFT_MS,
        easing: 'ease-out',
        fill: 'forwards',
      });
    },
    fade() {
      if (veil.hidden) return;
      const thin = veil.animate([{ opacity: 0 }], {
        duration: FADE_MS,
        easing: 'ease-out',
        fill: 'forwards',
      });
      thin.onfinish = clear;
    },
  };
}
