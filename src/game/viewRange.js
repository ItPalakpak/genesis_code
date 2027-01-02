// How much land the 3D view of a street draws: the one place that says so. No DOM. Cells are counted from the middle
// cell of the street (world.js SPAN), dx east and dy south.
import { W, H, MIDDLE } from './world.js';

export const MARGIN = { x: 2, y: 3 }; // cells drawn past the street's own edges
export const FAR_STREETS = { x: 13, y: 16 }; // the far land's cells out each way: 520 and 416 tiles, well past the drawn ones (farLand.js)
export const OUTER = { x: MIDDLE + MARGIN.x, y: MIDDLE + MARGIN.y };
export const NEAR_RINGS = 2; // cells round the player that are drawn before they arrive
export const FULL_RINGS = 1; // …and round the camera that are drawn in full detail
export const BATCH = 3; // the others are drawn in simple shapes, BATCH × BATCH cells together

const isDrawn = ({ dx, dy }) => Math.abs(dx) <= OUTER.x && Math.abs(dy) <= OUTER.y;
const ringOf = (a, b) => Math.max(Math.abs(a.dx - b.dx), Math.abs(a.dy - b.dy));

const nearest = (from) => {
  const far = ({ dx, dy }) => Math.hypot((dx - from.dx) * W, (dy - from.dy) * H);
  return (a, b) => far(a) - far(b);
};
const square = (x, y) =>
  Array.from({ length: (2 * x + 1) * (2 * y + 1) }, (_, n) => ({
    dx: (n % (2 * x + 1)) - x,
    dy: Math.floor(n / (2 * x + 1)) - y,
  }));

// Every cell drawn, those nearest to `from` first.
export const drawnCells = (from = { dx: 0, dy: 0 }) => square(OUTER.x, OUTER.y).sort(nearest(from));

// The cells within `rings` of `from`, nearest first.
export const cellsRound = (from, rings) =>
  square(rings, rings)
    .map(({ dx, dy }) => ({ dx: from.dx + dx, dy: from.dy + dy }))
    .filter(isDrawn)
    .sort(nearest(from));

// Which cells to draw in full, the camera being over `from`: those round it, and of the ones in full already (`now`) those a
// ring further out too, so going to and fro over an edge changes nothing.
export const fullCells = (from, now = []) => {
  const cells = cellsRound(from, FULL_RINGS);
  const kept = now.filter((cell) => ringOf(cell, from) === FULL_RINGS + 1);
  return [...cells, ...kept].filter(isDrawn);
};

// The drawn cell a spot (x, y) of the middle cell's tiles is on, or the nearest one.
const within = (v, most) => Math.max(-most, Math.min(most, v));
export const drawnCellAt = (x, y) => ({
  dx: within(Math.floor(x / W), OUTER.x),
  dy: within(Math.floor(y / H), OUTER.y),
});
// Whether the cell at { dx, dy } is the one that draws an interchange with its middle at (x, y) of that cell's tiles: several
// cells know of it, as it is wider than one.
export function drawsCrossing({ dx, dy }, { x, y }) {
  const owner = drawnCellAt(dx * W + x, dy * H + y);
  return owner.dx === dx && owner.dy === dy;
}

export const batchOf = ({ dx, dy }) =>
  Math.floor((dx + OUTER.x) / BATCH) + ',' + Math.floor((dy + OUTER.y) / BATCH);

// Half the width and depth, in tiles, of all the land drawn.
export const OUTER_HALF = { x: (OUTER.x + 0.5) * W, z: (OUTER.y + 0.5) * H };
