import { describe, it, expect } from 'vitest';
import { W, H, SPAN, MIDDLE } from './world.js';
import { FAR_STREETS } from './farLand.js';
import {
  OUTER,
  OUTER_HALF,
  MARGIN,
  drawnCells,
  cellsRound,
  fullCells,
  batchOf,
  drawnCellAt,
  drawsCrossing,
} from './viewRange.js';

const id = ({ dx, dy }) => dx + ',' + dy;

describe('how much a street view draws', () => {
  it('covers the whole street and some land past it, but less than the far land', () => {
    const ids = new Set(drawnCells().map(id));
    expect(ids.size).toBe((SPAN + 2 * MARGIN.x) * (SPAN + 2 * MARGIN.y));
    for (let dy = -MIDDLE; dy <= MIDDLE; dy++)
      for (let dx = -MIDDLE; dx <= MIDDLE; dx++) expect(ids.has(id({ dx, dy }))).toBe(true);
    expect(OUTER_HALF.x).toBe((SPAN / 2 + MARGIN.x) * W);
    expect(OUTER.x).toBeLessThan(FAR_STREETS.x);
    expect(OUTER.y).toBeLessThan(FAR_STREETS.y);
  });

  it('lists the cells nearest the player first', () => {
    const from = { dx: 3, dy: -4 };
    const list = drawnCells(from);
    expect(list[0]).toEqual(from);
    const far = list.map(({ dx, dy }) => Math.hypot((dx - from.dx) * W, (dy - from.dy) * H));
    expect(far).toEqual([...far].sort((a, b) => a - b));
    expect(cellsRound(from, 1)).toHaveLength(9);
    expect(cellsRound({ dx: OUTER.x, dy: 0 }, 1)).toHaveLength(6); // nothing past the edge of what is drawn
  });

  it('keeps full detail one ring longer than it gives it, so an edge walked to and fro changes nothing', () => {
    const [a, b] = [
      { dx: 0, dy: 0 },
      { dx: 1, dy: 0 },
    ];
    const first = fullCells(a);
    expect(first).toHaveLength(9);
    const second = fullCells(b, first);
    expect(second).toHaveLength(12);
    expect(new Set(fullCells(a, second).map(id))).toEqual(new Set(second.map(id)));
    expect(fullCells({ dx: 5, dy: 0 }, second)).toHaveLength(9);
  });

  it('puts every cell in one batch', () => {
    const batches = Map.groupBy(drawnCells(), batchOf);
    expect([...batches.values()].every((cells) => cells.length <= 9)).toBe(true);
    expect(batches.size).toBe(Math.ceil((2 * OUTER.x + 1) / 3) * Math.ceil((2 * OUTER.y + 1) / 3));
  });

  it('lets one cell draw each interchange, whichever cells know of it', () => {
    for (const middle of [
      [-30, -70],
      [12, 5],
      [40, 26],
      [OUTER.x * W + 90, 3],
    ]) {
      // prettier-ignore
      const owners = drawnCells().filter(({ dx, dy }) =>
        drawsCrossing({ dx, dy }, { x: middle[0] - dx * W, y: middle[1] - dy * H }),
      );
      expect(owners).toEqual([drawnCellAt(...middle)]);
    }
  });
});
