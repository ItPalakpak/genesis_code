import { describe, it, expect } from 'vitest';
import { crossing, wheelPush, thingsOn, isSolidMap } from './zoom.js';
import { mk, NAMES, W } from './world.js';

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

describe('wheelPush', () => {
  const near = { near: true, far: false };
  const far = { near: false, far: true };
  const open = { near: false, far: false };

  it('gives way after about three notches against the limit', () => {
    const push = wheelPush();
    expect([0, 1, 2].map((i) => push.add(-100, near, i * 50))).toEqual([null, null, 'in']);
    expect([3, 4, 5].map((i) => push.add(100, far, i * 50))).toEqual([null, null, 'out']);
  });

  it('starts over after a pause, a turn, or room to zoom', () => {
    const push = wheelPush();
    push.add(-200, near, 0);
    expect(push.add(-200, near, 5000)).toBe(null); // paused
    expect(push.add(200, { near: true, far: true }, 5050)).toBe(null); // turned
    push.add(200, open, 5100);
    expect(push.add(200, far, 5150)).toBe(null);
    push.reset();
    expect(push.add(200, far, 5200)).toBe(null);
  });

  it('never crosses while there is still room to zoom', () => {
    const push = wheelPush();
    for (let i = 0; i < 50; i++) expect(push.add(-120, open, i * 10)).toBe(null);
  });
});

describe('thingsOn', () => {
  it('lists planets but not suns, empty space or erased realms', () => {
    const view = mk(2, '1,1/2,2/3,3');
    const things = thingsOn(view);
    expect(things.length).toBeGreaterThan(0);
    for (const { x, y } of things) expect(view.g[y * W + x].n).toBe(NAMES.planet);
    const [{ x, y }] = things;
    const g = view.g.slice();
    g[y * W + x] = { ...g[y * W + x], erased: true };
    expect(thingsOn({ ...view, g })).toHaveLength(things.length - 1);
  });

  it('leaves planets and multiverses to the tile under the pointer', () => {
    expect([1, 2, 3, 4, 5].map(isSolidMap)).toEqual([true, false, false, false, true]);
  });
});
