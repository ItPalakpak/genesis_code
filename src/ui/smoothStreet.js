// The land, buildings and trees of a street on the smooth 2D map: the pictures of its cells (smoothCell.js), made one
// after the other a few ms a frame, those in sight first. Close by they are drawn as they are; further out two pictures of
// the whole street stand in (ground, and what stands on it), which fill in as the cells are made (ui/outerStreets.js).
// Everything is drawn in street tiles of T pixels, as in streetMap.js.
import { W, H, T, SPAN } from '../game/world.js';
import { STREET, gather } from '../game/street.js';
import { cellsInView } from '../game/mapCamera.js';
import { runSteps } from '../game/steps.js';
import { MARGIN, smoothCellSteps } from './smoothCell.js';
import { drawElevated, drawHighways } from './streetLayers.js';
import { drawShores, drawSmoothSea, paintShores } from './smoothSea.js';

const PICTURE = 4; // pixels a tile in the pictures of the whole street
const KEPT = 40; // cells kept, 2.4 MB each: a screenful and those round it is 30
const PAINT_MS = 6; // of a frame
const LOOK_EVERY = 400; // ms between looks for cells made meanwhile
const AROUND = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [dx, dy]));

const isCell = (i, j) => i >= 0 && j >= 0 && i < SPAN && j < SPAN;
// The cells round (i, j) on its street, itself included: those made; and whether that is all of them. A shore or a wood runs
// on into the next cell, so a picture made without them is made again later.
function roundOf(street, i, j) {
  const all = AROUND.filter(([dx, dy]) => isCell(i + dx, j + dy));
  const made = all.filter(([dx, dy]) => street.isMade(i + dx, j + dy));
  return { made, isWhole: made.length === all.length };
}

const pictures = new Map(); // a cell's map → { ground, over, shores, isWhole }, the ones used last at the end
function keep(g, picture) {
  pictures.delete(g);
  pictures.set(g, picture);
  if (pictures.size > KEPT) pictures.delete(pictures.keys().next().value);
}

let whole = { cells: null };
let job = null; // the cell being painted: { cells, i, j, view, isWhole, isNear, steps }

function startStreet(street) {
  const [ground, over] = [0, 1].map(() =>
    Object.assign(document.createElement('canvas'), {
      width: STREET.w * PICTURE,
      height: STREET.h * PICTURE,
    }),
  );
  const colours = document.createElement('canvas'); // the colour of each cell's land, blended, until it is painted
  [colours.width, colours.height] = [SPAN, SPAN];
  const small = colours.getContext('2d');
  for (let j = 0; j < SPAN; j++)
    for (let i = 0; i < SPAN; i++) {
      small.fillStyle = street.landColour(i, j);
      small.fillRect(i, j, 1, 1);
    }
  const contexts = [ground, over].map((canvas) => canvas.getContext('2d'));
  for (const ctx of contexts) ctx.imageSmoothingQuality = 'high';
  contexts[0].drawImage(colours, 0, 0, ground.width, ground.height);
  whole = {
    cells: street.cells,
    ground,
    over,
    contexts,
    painted: new Set(),
    waiting: [],
    lookedAt: -Infinity,
  };
  job = null;
}

function start(street, i, j, isNear) {
  const { made, isWhole } = roundOf(street, i, j);
  const view = street.cellAt(i, j);
  const around = made.map(([dx, dy]) => ({ dx, dy, view: street.cellAt(i + dx, j + dy) }));
  job = { i, j, view, isWhole, isNear, steps: smoothCellSteps(view, around) };
}

// The next cell to paint: one in sight without its (whole) picture, else one the pictures of the street still lack.
function nextJob(street, near) {
  for (const { i, j } of near) {
    const picture = pictures.get(street.cellAt(i, j).g);
    if (!picture || (!picture.isWhole && roundOf(street, i, j).isWhole)) return start(street, i, j, true);
  }
  const now = performance.now();
  if (whole.painted.size < SPAN * SPAN && now - whole.lookedAt > LOOK_EVERY) {
    whole.lookedAt = now;
    gather(street);
    whole.waiting = [...street.cells.keys()]
      .filter((id) => !whole.painted.has(id))
      .map((id) => id.split(',').map(Number))
      .filter(([i, j]) => roundOf(street, i, j).isWhole);
  }
  const next = whole.waiting.shift();
  if (next && !whole.painted.has(next.join())) start(street, ...next, false);
}

function paintOn(street, near) {
  const end = performance.now() + PAINT_MS;
  do {
    if (!job) nextJob(street, near);
    if (!job) return;
    const { done, value } = runSteps(job.steps, end - performance.now());
    if (!done) return;
    const { i, j, view, isWhole, isNear } = job;
    if (isNear) keep(view.g, { ...value, isWhole });
    if (isWhole && !whole.painted.has(i + ',' + j)) addToWhole(view, value, i + ',' + j);
    job = null;
  } while (performance.now() < end);
}

function addToWhole(view, picture, id) {
  const [x, y] = view.origin;
  const [ground, over] = whole.contexts;
  ground.drawImage(picture.ground, x * PICTURE, y * PICTURE, W * PICTURE, H * PICTURE);
  if (picture.shores?.tiles.length) {
    const shores = document.createElement('canvas'); // the tide is too small to show from so far off
    [shores.width, shores.height] = [W * T, H * T];
    paintShores(shores.getContext('2d'), picture.shores, 0, 0);
    ground.drawImage(shores, x * PICTURE, y * PICTURE, W * PICTURE, H * PICTURE);
  }
  over.drawImage(
    picture.over,
    (x - MARGIN) * PICTURE,
    (y - MARGIN) * PICTURE,
    (W + 2 * MARGIN) * PICTURE,
    (H + 2 * MARGIN) * PICTURE,
  );
  over.save();
  over.scale(PICTURE / T, PICTURE / T);
  over.translate(x * T, y * T);
  drawElevated(over, view, null);
  drawHighways(over, view);
  over.restore();
  whole.painted.add(id);
}

let frame = 0;
export function drawSmoothLand(ctx, street, camera, isNear) {
  if (whole.cells !== street.cells) startStreet(street);
  const beside = {
    x: camera.x - MARGIN,
    y: camera.y - MARGIN,
    w: camera.w + 2 * MARGIN,
    h: camera.h + 2 * MARGIN,
  }; // a tree just out of sight may reach in
  const near = isNear ? cellsInView(beside).filter(({ i, j }) => isCell(i, j) && street.isMade(i, j)) : [];
  paintOn(street, near);
  ctx.imageSmoothingQuality = 'high'; // shrunk to a third when all of the street shows: anything less leaves specks
  ctx.drawImage(whole.ground, 0, 0, STREET.w * T, STREET.h * T);
  ctx.drawImage(whole.over, 0, 0, STREET.w * T, STREET.h * T);
  ctx.imageSmoothingQuality = 'low';
  const drawn = near.flatMap(({ i, j }) => {
    const view = street.cellAt(i, j);
    const { g, origin } = view;
    const picture = pictures.get(g);
    if (!picture) return [];
    keep(g, picture);
    return [{ picture, view, x: origin[0] * T, y: origin[1] * T }];
  });
  frame++;
  for (const { picture, view, x, y } of drawn) {
    ctx.drawImage(picture.ground, x, y);
    ctx.save();
    ctx.translate(x, y);
    drawShores(ctx, picture, view, frame);
    drawSmoothSea(ctx, picture, view);
    ctx.restore();
  }
  for (const { picture, x, y } of drawn) ctx.drawImage(picture.over, x - MARGIN * T, y - MARGIN * T);
}
