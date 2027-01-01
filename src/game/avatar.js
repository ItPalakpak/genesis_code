// The player's own character (Rex, 2027-01-01): what it looks like, as the character maker sets it and the save keeps it.
// Drawn from the same figure as everyone else (figure.js), made wider or narrower, shorter or taller, with the player's
// colours, one of six hairstyles and one of six outfits. The outfits' extra pieces are data here, like FIGURE_PARTS,
// so tests can check them; ui/three/avatar.js turns them into meshes and ui/meDialog.js into the maker's preview.
import { rng } from './world.js';
import { FIGURE_HEIGHT } from './figure.js';

export const NAME_MAX = 24;

// [width, depth] scale of the body.
export const BUILDS = { slim: [0.86, 0.92], average: [1, 1], broad: [1.2, 1.1] };
export const HEIGHTS = { short: 0.9, medium: 1, tall: 1.1 };
export const SKINS = ['#f6d7c3', '#f1c9a0', '#e0ac7e', '#c68a5c', '#8d5a3b', '#5e3a24', '#b9d4f0', '#a8d8a0'];
// short, bob and ponytail are everyone's (smoothFigure.js); spiky and long add pieces; bald has no hair.
export const HAIRSTYLES = ['short', 'bob', 'ponytail', 'spiky', 'long', 'bald'];
export const OUTFITS = ['casual', 'hoodie', 'suit', 'robe', 'armour', 'cape'];
export const LABELS = {
  slim: 'Slim',
  average: 'Average',
  broad: 'Broad',
  short: 'Short',
  medium: 'Medium',
  tall: 'Tall',
  bob: 'Bob',
  ponytail: 'Ponytail',
  spiky: 'Spiky',
  long: 'Long',
  bald: 'Bald',
  casual: 'Casual',
  hoodie: 'Hoodie',
  suit: 'Suit and tie',
  robe: 'Robe',
  armour: 'Armour',
  cape: 'Cape',
};
const COLOURS = ['hair', 'top', 'bottom', 'shoes', 'accent'];

export const DEFAULT_LOOK = Object.freeze({
  name: 'You',
  build: 'average',
  height: 'medium',
  skin: SKINS[2],
  hairstyle: 'short',
  hair: '#2b1d14',
  outfit: 'casual',
  top: '#1547c5',
  bottom: '#3b3f58',
  shoes: '#4a3426',
  accent: '#e0b03d',
});

// Which hairstyle of the shared figure a look wears underneath its own pieces (none when bald).
const BASE_HAIR = {
  short: 'short',
  bob: 'bob',
  ponytail: 'ponytail',
  spiky: 'short',
  long: 'bob',
  bald: null,
};
export const baseHair = (style) => (style in BASE_HAIR ? BASE_HAIR[style] : 'short');

// Pieces that go on top of the figure, in figure units (feet at 0, front +z) like FIGURE_PARTS, before the body is
// scaled. `role`: which of the look's colours. `pivot`/`side`: they swing with that limb. `sway`: a cape, which trails.
const SHOULDER = 1.08;
export const OUTFIT_PARTS = {
  casual: [],
  hoodie: [
    { name: 'hood', role: 'top', size: [0.44, 0.3, 0.12], at: [0, 1.2, -0.2] },
    { name: 'pocket', role: 'top', size: [0.3, 0.12, 0.04], at: [0, 0.68, 0.14] },
    { name: 'stringL', role: 'accent', size: [0.03, 0.16, 0.03], at: [-0.06, 0.93, 0.145] },
    { name: 'stringR', role: 'accent', size: [0.03, 0.16, 0.03], at: [0.06, 0.93, 0.145] },
  ],
  suit: [
    { name: 'collar', role: 'shirt', size: [0.24, 0.1, 0.04], at: [0, 1.04, 0.14] },
    { name: 'tie', role: 'accent', size: [0.07, 0.36, 0.03], at: [0, 0.86, 0.15] },
    { name: 'lapelL', role: 'top', size: [0.08, 0.3, 0.03], at: [-0.12, 0.9, 0.145] },
    { name: 'lapelR', role: 'top', size: [0.08, 0.3, 0.03], at: [0.12, 0.9, 0.145] },
  ],
  robe: [
    { name: 'skirt', role: 'top', size: [0.52, 0.46, 0.32], at: [0, 0.36, 0] },
    { name: 'sash', role: 'accent', size: [0.48, 0.07, 0.28], at: [0, 0.6, 0] },
  ],
  armour: [
    { name: 'plate', role: 'accent', size: [0.5, 0.36, 0.08], at: [0, 0.88, 0.13] },
    { name: 'belt', role: 'accent', size: [0.5, 0.08, 0.3], at: [0, 0.58, 0] },
    {
      name: 'padL',
      role: 'accent',
      size: [0.2, 0.12, 0.26],
      at: [-0.31, SHOULDER, 0],
      pivot: 'arm',
      side: 1,
    },
    {
      name: 'padR',
      role: 'accent',
      size: [0.2, 0.12, 0.26],
      at: [0.31, SHOULDER, 0],
      pivot: 'arm',
      side: -1,
    },
  ],
  cape: [
    { name: 'cape', role: 'accent', size: [0.5, 0.86, 0.04], at: [0, 0.66, -0.17], sway: true },
    { name: 'clasp', role: 'accent', size: [0.5, 0.06, 0.2], at: [0, SHOULDER, -0.05] },
  ],
};
// Pieces some hairstyles add over the base hair, in figure units. Spikes are points (cones), the rest boxes.
export const HAIR_PARTS = {
  spiky: [-0.14, -0.05, 0.05, 0.14].map((x, i) => ({
    name: 'spike' + i,
    spike: true,
    size: [0.11, 0.18, 0.11],
    at: [x, FIGURE_HEIGHT + 0.05, -0.02 - (i % 2) * 0.06],
  })),
  long: [{ name: 'long', size: [0.42, 0.5, 0.08], at: [0, 1.05, -0.2] }],
};

// The colour of each role of the figure (figure.js figureColours) and the outfit's own pieces for a look.
export const lookColours = (look) => ({
  cloth: look.top,
  skin: look.skin,
  hair: look.hair,
  pants: look.outfit === 'robe' ? look.top : look.bottom,
  boots: look.shoes,
  eyes: '#1b1612',
  face: '#ffffff',
  top: look.top,
  accent: look.accent,
  shirt: '#f4f1ea',
});

// How a look scales the figure: [x, y, z].
export const bodyScale = (look) => {
  const [w, d] = BUILDS[look.build] ?? BUILDS.average;
  return [w, HEIGHTS[look.height] ?? 1, d];
};

const pick = (r, list) => list[Math.floor(r() * list.length)];
const hex = (r) =>
  '#' +
  Math.floor(r() * 0x1000000)
    .toString(16)
    .padStart(6, '0');
const HAIR_COLOURS = ['#2b1d14', '#5a3a22', '#a8642c', '#d9b25f', '#e8e2d0', '#6b2c2c', '#3a3f6b', '#c9c9d1'];

// A random look for the maker's Random button; `seed` makes it repeatable (tests).
export function randomLook(seed = Math.random() * 4294967296, name = DEFAULT_LOOK.name) {
  const r = rng(Math.floor(seed) >>> 0);
  return {
    name,
    build: pick(r, Object.keys(BUILDS)),
    height: pick(r, Object.keys(HEIGHTS)),
    skin: pick(r, SKINS),
    hairstyle: pick(r, HAIRSTYLES),
    hair: pick(r, HAIR_COLOURS),
    outfit: pick(r, OUTFITS),
    top: hex(r),
    bottom: hex(r),
    shoes: hex(r),
    accent: hex(r),
  };
}

const fail = (m) => {
  throw new Error(m);
};
const isColour = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const oneOf = (v, list, what) => (list.includes(v) ? v : fail(`${what} must be one of: ${list.join(', ')}.`));

// One rule set for the maker and for loading a save: throws with the first problem, else returns a clean copy.
export function checkLook(look) {
  if (!look || typeof look !== 'object' || Array.isArray(look)) fail('Look is missing.');
  const name = typeof look.name === 'string' ? look.name.trim() : '';
  if (!name || name.length > NAME_MAX) fail(`Name must be 1 to ${NAME_MAX} characters.`);
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) fail('Name cannot contain control characters.');
  const clean = {
    name,
    build: oneOf(look.build, Object.keys(BUILDS), 'Body'),
    height: oneOf(look.height, Object.keys(HEIGHTS), 'Height'),
    skin: isColour(look.skin) ? look.skin.toLowerCase() : fail('Skin must be a colour like #e0ac7e.'),
    hairstyle: oneOf(look.hairstyle, HAIRSTYLES, 'Hair'),
    outfit: oneOf(look.outfit, OUTFITS, 'Outfit'),
  };
  for (const k of COLOURS) {
    if (!isColour(look[k])) fail(`${k[0].toUpperCase() + k.slice(1)} colour must be a colour like #1547c5.`);
    clean[k] = look[k].toLowerCase();
  }
  return clean;
}

// The camera the player sees their character through.
export const CAMERAS = ['third', 'first'];
export const otherCamera = (cam) => (cam === 'first' ? 'third' : 'first');
export const newMe = () => ({ look: { ...DEFAULT_LOOK }, cam: 'third' });
