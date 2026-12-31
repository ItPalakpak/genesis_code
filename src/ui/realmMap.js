// The 2D map of a planet or of a realm in space in the smooth style: what its 3D view shows, seen from above, drawn from
// the same data (game/space.js, game/globeTerrain.js). Every thing sits on its own tile, so clicks go by tiles as before.
// A picture is painted in steps, a few ms a frame, and kept for as long as its map; until then the tiles' colours, blurred.
import { W, H, T } from '../game/world.js';
import { state } from '../game/state.js';
import { realmKey } from '../game/realms.js';
import { civLevel } from '../game/civilization.js';
import { runSteps } from '../game/steps.js';
import { planetSteps } from './planetMap.js';
import { paintSystem, paintGalaxy, paintUniverse, paintMultiverse } from './spaceMaps.js';
import { paintBeyond } from './beyondMap.js';
import { paintOddities } from './oddityMap.js';

const PAINT_MS = 8; // of a frame
const [WIDE, HIGH] = [W * T, H * T];
const PAINTERS = { 1: planetSteps, 2: paintSystem, 3: paintGalaxy, 4: paintUniverse, 5: paintMultiverse };

const newCanvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

function* paint(view, seed, civ) {
  const canvas = newCanvas(WIDE, HIGH);
  const ctx = canvas.getContext('2d');
  yield; // the frame a realm is entered in has enough to do
  yield* (PAINTERS[view.L] ?? paintBeyond)(ctx, view, seed, civ); // past the Multiverse: one painter, by look
  if (view.L >= 2 && view.L <= 5) yield* paintOddities(ctx, view, seed); // hidden realms, anomalies, megastructures
  drawErased(ctx, view.g);
  return canvas;
}

// An erased realm: a hole in the map.
function drawErased(ctx, g) {
  g.forEach((cell, i) => {
    if (!cell.erased) return;
    ctx.fillStyle = cell.c;
    ctx.beginPath();
    ctx.arc(((i % W) + 0.5) * T, (Math.floor(i / W) + 0.5) * T, T * 0.48, 0, 2 * Math.PI);
    ctx.fill();
  });
}

function colourSketch(g) {
  const canvas = newCanvas(W, H);
  const ctx = canvas.getContext('2d');
  g.forEach((cell, i) => {
    ctx.fillStyle = cell.c;
    ctx.fillRect(i % W, Math.floor(i / W), 1, 1);
  });
  return canvas;
}

const pictures = new WeakMap(); // a map → { steps, canvas }: canvas is a sketch while there are steps left
export function drawRealm(ctx, view) {
  if (!pictures.has(view.g)) {
    const seed = realmKey(state.root, state.path); // as for the 3D view
    const civ = civLevel(state.root, state.path, state.realms);
    pictures.set(view.g, { canvas: colourSketch(view.g), steps: paint(view, seed, civ) });
  }
  const picture = pictures.get(view.g);
  if (picture.steps) {
    const { done, value } = runSteps(picture.steps, PAINT_MS);
    if (done) Object.assign(picture, { canvas: value, steps: null });
  }
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(picture.canvas, 0, 0, WIDE, HIGH);
  ctx.restore();
}
