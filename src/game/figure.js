// 3D characters as block figures: the parts of one figure as data (sizes in figure units, 1 = one block wide),
// and the walk swing. The UI turns these into meshes; keeping them here lets tests check the shape.
import { hs, liquidOf } from './world.js';
import { PANTS, BOOTS, OUTLINE, HURT } from './pixelPatterns.js';

export const FIGURE_HEIGHT = 1.5; // same as the 16×24 sprite: one and a half tiles
const LEG = 0.55,
  BODY = 0.55,
  HEAD = 0.4;

// Each part: a box `size` [w, h, d] centred at `at` [x, y, z] (feet at y = 0, front is +z), coloured by `role`.
// `pivot` parts (arms, legs) swing round their top: shoulder or hip.
export const FIGURE_PARTS = [
  { name: 'legL', role: 'pants', size: [0.2, LEG, 0.24], at: [-0.11, LEG / 2, 0], pivot: 'leg', side: -1 },
  { name: 'legR', role: 'pants', size: [0.2, LEG, 0.24], at: [0.11, LEG / 2, 0], pivot: 'leg', side: 1 },
  { name: 'bootL', role: 'boots', size: [0.21, 0.12, 0.28], at: [-0.11, 0.06, 0.02], pivot: 'leg', side: -1 },
  { name: 'bootR', role: 'boots', size: [0.21, 0.12, 0.28], at: [0.11, 0.06, 0.02], pivot: 'leg', side: 1 },
  { name: 'body', role: 'cloth', size: [0.46, BODY, 0.26], at: [0, LEG + BODY / 2, 0] },
  {
    name: 'armL',
    role: 'cloth',
    size: [0.14, 0.5, 0.18],
    at: [-0.31, LEG + BODY - 0.25, 0],
    pivot: 'arm',
    side: 1,
  },
  {
    name: 'armR',
    role: 'cloth',
    size: [0.14, 0.5, 0.18],
    at: [0.31, LEG + BODY - 0.25, 0],
    pivot: 'arm',
    side: -1,
  },
  {
    name: 'handL',
    role: 'skin',
    size: [0.13, 0.1, 0.16],
    at: [-0.31, LEG + BODY - 0.52, 0],
    pivot: 'arm',
    side: 1,
  },
  {
    name: 'handR',
    role: 'skin',
    size: [0.13, 0.1, 0.16],
    at: [0.31, LEG + BODY - 0.52, 0],
    pivot: 'arm',
    side: -1,
  },
  { name: 'head', role: 'skin', size: [HEAD, HEAD, HEAD], at: [0, LEG + BODY + HEAD / 2, 0] },
  {
    name: 'hair',
    role: 'hair',
    size: [HEAD + 0.04, 0.12, HEAD + 0.04],
    at: [0, FIGURE_HEIGHT - 0.04, -0.01],
  },
  { name: 'hairBack', role: 'hair', size: [HEAD + 0.04, 0.26, 0.08], at: [0, FIGURE_HEIGHT - 0.17, -0.19] },
  { name: 'eyeL', role: 'eyes', size: [0.07, 0.07, 0.02], at: [-0.09, LEG + BODY + 0.22, HEAD / 2 + 0.005] },
  { name: 'eyeR', role: 'eyes', size: [0.07, 0.07, 0.02], at: [0.09, LEG + BODY + 0.22, HEAD / 2 + 0.005] },
];
// Where each swinging limb turns: the hip for legs, the shoulder for arms.
export const PIVOT_Y = { leg: LEG, arm: LEG + BODY - 0.02 };

// The colour of each role for a look from lookOf(); a hurt character's eyes glow red.
export const figureColours = (look) => ({
  cloth: look.cloth,
  skin: look.skin,
  hair: look.hair,
  pants: PANTS,
  boots: BOOTS,
  eyes: look.hurt ? HURT : OUTLINE,
  face: look.hurt ? HURT : '#ffffff', // the smooth style's painted face takes this tint
});

const SWING = 0.7; // radians at full stride
const STRIDE_SPEED = 9; // radians of phase per second

// Swing angle of a limb at time t (seconds): legs and arms on the same side move opposite ways.
export const limbSwing = (t, side, pivot, walking) =>
  walking * SWING * Math.sin(t * STRIDE_SPEED) * side * (pivot === 'arm' ? 0.8 : 1);

// The way a character faces before they first move: a fixed angle from their name, so a crowd doesn't all stare one way.
export const idleTurn = (name) => (hs(name + ':face') / 4294967296) * 2 * Math.PI;

// A person's hairstyle in the smooth style, fixed by their name.
export const HAIRSTYLES = ['short', 'bob', 'ponytail'];
export const hairstyleOf = (name) => HAIRSTYLES[hs(name + ':hairstyle') % HAIRSTYLES.length];

// Real-world scale on the street: one block is one storey, 3 m, so a person of 1.75 m stands 0.58 blocks tall.
export const METRES_PER_BLOCK = 3;
export const PERSON_METRES = 1.75;
export const STREET_FIGURE_SIZE = PERSON_METRES / METRES_PER_BLOCK / FIGURE_HEIGHT;

// Above the street a person is far too small to see at true scale (a planet is millions of times taller), so from
// the Planet layer up a character shows as a map pin instead: a beacon line on their spot with a head marker on top,
// in their colour. Sizes in figure units, like FIGURE_PARTS.
export const usesPin = (L) => L >= 1;
export const PIN = { beacon: [0.06, 1.4, 0.06], head: 0.2 };

// Characters on water sit in a small rowboat: canals, sea streets and planet oceans alike, but never on lava, acid or
// a frozen sea (liquidOf). Seated, the hips rest on the bench (the body drops so the hip joint is at SEAT.y), sitting
// a little aft (SEAT.z), legs straight forward.
export const onWater = (cell) => liquidOf(cell) === 'water';
export const SEAT = { y: 0.3, z: -0.22, legTurn: -Math.PI / 2 };
export const seatedDrop = () => SEAT.y - PIVOT_Y.leg; // how far the body moves (down) to sit

// The rowboat under a figure on water, in figure units like FIGURE_PARTS: long along the facing (z).
export const BOAT_PARTS = [
  { name: 'hull', colour: '#6b4a2b', size: [0.62, 0.2, 1.1], at: [0, 0.1, 0] },
  { name: 'bow', colour: '#6b4a2b', size: [0.4, 0.2, 0.2], at: [0, 0.15, 0.62] },
  { name: 'gunwaleL', colour: '#8a6238', size: [0.08, 0.14, 1.1], at: [-0.31, 0.27, 0] },
  { name: 'gunwaleR', colour: '#8a6238', size: [0.08, 0.14, 1.1], at: [0.31, 0.27, 0] },
  { name: 'bench', colour: '#8a6238', size: [0.54, 0.08, 0.2], at: [0, 0.26, SEAT.z] },
  { name: 'oarL', colour: '#c8a878', size: [0.5, 0.05, 0.08], at: [-0.55, 0.32, 0.05] },
  { name: 'oarR', colour: '#c8a878', size: [0.5, 0.05, 0.08], at: [0.55, 0.32, 0.05] },
];
