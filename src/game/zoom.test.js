import { describe, it, expect } from 'vitest';
import { crossing } from './zoom.js';

const at = (root, ...tiles) => ({ root, path: tiles.map(([x, y]) => ({ x, y, n: 'x' })) });

describe('crossing', () => {
  it('goes in through the tile that was entered', () => {
    expect(crossing(at('root', [12, 8]), at('root', [12, 8], [25, 14]))).toEqual({
      way: 'in',
      tile: { x: 25, y: 14 },
    });
  });

  it('comes out at the tile that leads back in', () => {
    expect(crossing(at('root', [12, 8], [25, 14]), at('root', [12, 8]))).toEqual({
      way: 'out',
      tile: { x: 25, y: 14 },
    });
  });

  it('crosses several layers at once by the outermost tile between them', () => {
    const street = at('root', [1, 1], [2, 2], [3, 3]);
    expect(crossing(street, at('root'))).toEqual({ way: 'out', tile: { x: 1, y: 1 } });
    expect(crossing(at('root'), street)).toEqual({ way: 'in', tile: { x: 1, y: 1 } });
  });

  it('is no crossing between neighbours, other multiverses or the same realm', () => {
    expect(crossing(at('root', [1, 1], [2, 2]), at('root', [1, 1], [3, 2]))).toBe(null);
    expect(crossing(at('root', [1, 1], [2, 2]), at('root', [5, 5]))).toBe(null);
    expect(crossing(at('root'), at('mv2', [1, 1]))).toBe(null);
    expect(crossing(at('root', [1, 1]), at('root', [1, 1]))).toBe(null);
  });
});
