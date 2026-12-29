// A whole street on the 2D map (game/street.js, 440 × 286 tiles). Close by, the cells on screen are drawn layer by layer
// with everything that moves; further out one picture of the whole street stands in for them, which fills in as its
// cells are made (ui/outerStreets.js). Everything here draws in street tiles of T pixels; canvas.js sets the scale.
import { W, H, T, SPAN } from '../game/world.js';
import { STREET, gather } from '../game/street.js';
import { cellsInView } from '../game/mapCamera.js';
import { streetTerritoryAt } from '../game/territory.js';
import { liveTraffic } from './traffic.js';
import { paintTerritory, softCellSteps, softStreetSteps } from './territoryLayer.js';
import { runSteps } from '../game/steps.js';
import { artStyle } from './artStyle.js';
import { drawSmoothLand } from './smoothStreet.js';
import {
  paintCell,
  drawSea,
  drawTraffic,
  drawCrowd,
  drawWildlife,
  drawLights,
  drawSubway,
  drawElevated,
  drawHighways,
  drawCableCars,
  drawAirAndSea,
  drawSky,
  drawDark,
  drawWindows,
  nightNow,
} from './streetLayers.js';

const DETAIL = 5; // pixels a tile from which the cells themselves are drawn
const PICTURE = 4; // pixels a tile in the picture of the whole street
const KEPT = 30; // cell pictures kept, 1 MB each: a screenful at DETAIL is 20
const PAINT_MS = 5; // of a frame, for painting cells into the picture
const LOOK_EVERY = 400; // ms between looks for cells made meanwhile

const within = (ctx, [x, y], draw) => {
  ctx.save();
  ctx.translate(x * T, y * T);
  draw();
  ctx.restore();
};

// The pictures of single cells, the ones used last at the end.
const pictures = new Map();
function cellPicture(view) {
  const picture = pictures.get(view.g) ?? paintCell(view);
  pictures.delete(view.g);
  pictures.set(view.g, picture);
  if (pictures.size > KEPT) pictures.delete(pictures.keys().next().value);
  return picture;
}

const newCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

// The picture of the whole street: the colour of its land at first, then cell by cell what stands there.
let whole = { cells: null };
function wholePicture(street) {
  if (whole.cells !== street.cells) {
    const canvas = newCanvas(STREET.w * PICTURE, STREET.h * PICTURE);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    for (let j = 0; j < SPAN; j++)
      for (let i = 0; i < SPAN; i++) {
        ctx.fillStyle = street.landColour(i, j);
        ctx.fillRect(i * W * PICTURE, j * H * PICTURE, W * PICTURE, H * PICTURE);
      }
    whole = { cells: street.cells, canvas, ctx, painted: new Set(), waiting: [], lookedAt: -Infinity };
  }
  fillIn(street);
  return whole.canvas;
}
function fillIn(street) {
  const now = performance.now();
  if (whole.painted.size < SPAN * SPAN && now - whole.lookedAt > LOOK_EVERY) {
    whole.lookedAt = now;
    gather(street);
    whole.waiting = [...street.cells.keys()].filter((id) => !whole.painted.has(id));
  }
  while (whole.waiting.length && performance.now() - now < PAINT_MS) {
    const id = whole.waiting.shift();
    const view = street.cells.get(id);
    const [x, y] = view.origin;
    const cell = paintCell(view);
    const ctx = cell.getContext('2d');
    drawElevated(ctx, view, null);
    drawHighways(ctx, view);
    whole.ctx.drawImage(cell, x * PICTURE, y * PICTURE, W * PICTURE, H * PICTURE);
    whole.painted.add(id);
  }
}

// The sea of the cell `view` (i, j), which goes by the tiles round it too.
const ROUND = [-1, 0, 1].flatMap((dj) => [-1, 0, 1].map((di) => [di, dj]));
function drawSeaOf(ctx, street, view) {
  const [i, j] = [view.origin[0] / W, view.origin[1] / H];
  const maps = ROUND.map(([di, dj]) =>
    i + di >= 0 && j + dj >= 0 && i + di < SPAN && j + dj < SPAN && street.isMade(i + di, j + dj)
      ? street.cellAt(i + di, j + dj).g
      : null,
  );
  const cellAt = (x, y) => {
    const [di, dj] = [Math.floor(x / W), Math.floor(y / H)];
    return maps[(dj + 1) * 3 + di + 1]?.[(y - dj * H) * W + x - di * W];
  };
  drawSea(ctx, view, cellAt, maps.filter(Boolean).length);
}

// Draws the street round `camera` (game/mapCamera.js), all but its people and its territory.
export function drawStreet(ctx, view, camera) {
  const { street, civ } = view;
  const live = liveTraffic();
  const t = live?.t ?? 0;
  const isNear = camera.scale >= DETAIL;
  // a place in the tiles that begin at a corner of the street: is it on the map now?
  const isIn =
    ([ox, oy]) =>
    (x, y, reach = 2) =>
      x + ox > camera.x - reach &&
      y + oy > camera.y - reach &&
      x + ox < camera.x + camera.w + reach &&
      y + oy < camera.y + camera.h + reach;
  const { dark, share } = nightNow(civ);

  const isSmooth = artStyle() === 'smooth';
  if (isSmooth) drawSmoothLand(ctx, street, camera, isNear);
  else ctx.drawImage(wholePicture(street), 0, 0, STREET.w * T, STREET.h * T);
  const cells = isNear
    ? cellsInView(camera)
        .filter(({ i, j }) => street.isMade(i, j))
        .map(({ i, j }) => street.cellAt(i, j))
    : [];
  const eachCell = (draw) => cells.forEach((cell) => within(ctx, cell.origin, () => draw(cell)));
  if (!isSmooth) eachCell((cell) => ctx.drawImage(cellPicture(cell), 0, 0));
  if (!isSmooth) eachCell((cell) => drawSeaOf(ctx, street, cell));
  if (live) within(ctx, live.origin, () => drawTraffic(ctx, live, isIn(live.origin), !isNear));
  if (live && isNear)
    for (const folk of live.folk.values())
      within(ctx, folk.view.origin, () => {
        drawCrowd(ctx, folk.crowd, t);
        drawWildlife(ctx, folk);
      });
  eachCell((cell) => {
    drawLights(ctx, cell, t);
    drawSubway(ctx, cell, t);
    drawElevated(ctx, cell, t);
  });
  eachCell((cell) => drawHighways(ctx, cell, simOf(live, cell)));
  within(ctx, view.origin, () => {
    drawCableCars(ctx, view, t);
    drawAirAndSea(ctx, view, t, isIn(view.origin));
  });
  if (live && isNear) within(ctx, live.origin, () => drawSky(ctx, live.sky));
  drawDark(ctx, dark, camera);
  eachCell((cell) => drawWindows(ctx, cell, share));
}

// The live traffic on a cell's highways: it runs there and on the cells round the one in sight (ui/traffic.js).
function simOf(live, cell) {
  if (!live) return undefined;
  const [dx, dy] = [(cell.origin[0] - live.origin[0]) / W, (cell.origin[1] - live.origin[1]) / H];
  return live.highways.sims.find((sim) => sim.dx === dx && sim.dy === dy)?.tr;
}

// Who holds the land, over the whole street: worked out a few rows a frame, a square of SQUARE tiles at a time.
const SQUARE = 4;
const ROWS_A_FRAME = 4;
const WASH = 0.22; // faint, so the map still reads under it
const LINE = 0.9;
let held = { street: null };
export function drawStreetTerritory(ctx, street, camera) {
  if (artStyle() === 'smooth') return drawSoftTerritory(ctx, street, camera);
  if (camera.scale >= DETAIL) return drawHeldCells(ctx, street, camera);
  if (held.street !== street) {
    const [across, down] = [STREET.w / SQUARE, Math.ceil(STREET.h / SQUARE)];
    const canvas = newCanvas(STREET.w * 2, STREET.h * 2);
    held = { street, canvas, across, down, rows: [] };
  }
  const { canvas, across, down, rows } = held;
  for (let n = 0; n < ROWS_A_FRAME && rows.length < down; n++) {
    const y = rows.length;
    rows.push(
      Array.from({ length: across }, (_, x) =>
        streetTerritoryAt(street, (x + 0.5) * SQUARE, (y + 0.5) * SQUARE),
      ),
    );
    if (y) paintRow(canvas.getContext('2d'), street, rows, y - 1);
    if (y === down - 1) paintRow(canvas.getContext('2d'), street, rows, y);
  }
  ctx.drawImage(canvas, 0, 0, STREET.w * T, STREET.h * T);
}
// Close by, cell by cell with its exact borders; one new cell a frame, as each takes some ms.
const heldCells = new WeakMap();
function drawHeldCells(ctx, street, camera) {
  let isNew = false;
  for (const { i, j } of cellsInView(camera)) {
    if (!street.isMade(i, j)) continue;
    const view = street.cellAt(i, j);
    if (!heldCells.has(view.g)) {
      if (isNew) continue;
      isNew = true;
      heldCells.set(view.g, paintTerritory(view));
    }
    within(ctx, view.origin, () => ctx.drawImage(heldCells.get(view.g), 0, 0));
  }
}
function paintRow(ctx, { fac }, rows, y) {
  const size = SQUARE * 2;
  const at = (x, row) => rows[row]?.[x] ?? -1;
  rows[y].forEach((f, x) => {
    if (f < 0) return;
    const [px, py] = [x * size, y * size];
    ctx.fillStyle = fac[f].c;
    ctx.globalAlpha = WASH;
    ctx.fillRect(px, py, size, size);
    ctx.globalAlpha = LINE;
    if (at(x, y - 1) !== f) ctx.fillRect(px, py, size, 2);
    if (at(x, y + 1) !== f) ctx.fillRect(px, py + size - 2, size, 2);
    if (at(x - 1, y) !== f) ctx.fillRect(px, py, 2, size);
    if (at(x + 1, y) !== f) ctx.fillRect(px + size - 2, py, 2, size);
  });
}

// The same in the smooth style, painted a few ms a frame: the whole street in one picture, and close by the cells in sight.
const SOFT_SCALE = 2; // pixels a tile in the picture of the whole street
const SOFT_MS = 4; // of a frame
const softCells = new WeakMap(); // a cell's map → { canvas, steps }
let softWhole = { street: null };
const paintOn = (layer) => {
  if (!layer.steps) return true;
  const { done, value } = runSteps(layer.steps, SOFT_MS);
  if (done) Object.assign(layer, { canvas: value, steps: null });
  return done;
};
function drawSoftTerritory(ctx, street, camera) {
  if (softWhole.street !== street) softWhole = { street, steps: softStreetSteps(street, SOFT_SCALE) };
  let isFree = paintOn(softWhole); // one picture at a time
  if (camera.scale < DETAIL) {
    if (softWhole.canvas) ctx.drawImage(softWhole.canvas, 0, 0, STREET.w * T, STREET.h * T);
    return;
  }
  for (const { i, j } of cellsInView(camera)) {
    if (!street.isMade(i, j)) continue;
    const view = street.cellAt(i, j);
    if (!softCells.has(view.g)) softCells.set(view.g, { steps: softCellSteps(view) });
    const layer = softCells.get(view.g);
    if (isFree) isFree = paintOn(layer);
    if (layer.canvas) within(ctx, view.origin, () => ctx.drawImage(layer.canvas, 0, 0));
  }
}
