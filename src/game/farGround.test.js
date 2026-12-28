import { describe, it, expect } from 'vitest';
import { W, H, NAMES } from './world.js';
import { GROUND } from './space.js';
import { ORIGINAL, buildView, realmKey } from './realms.js';
import { getPlanetSea } from './coastalLine.js';
import { farGround } from './farGround.js';

const world = { root: ORIGINAL, small: true, multiverses: [ORIGINAL], realms: {}, views: {} };
const planet = [[12, 8], [25, 14], [19, 9], [14, 20]].map(([x, y]) => ({ x, y })); // prettier-ignore
const base = realmKey(ORIGINAL, planet);
const { planetG } = getPlanetSea(base, W * W);
const coasts = planetG.flatMap((cell, i) => {
  const beside = [i + 1, i - 1, i + W, i - W].some((k) => planetG[k]?.n === NAMES.ocean);
  return cell.n !== NAMES.ocean && cell.n !== NAMES.mtn && beside && i > 3 * W && i < 23 * W ? [i] : [];
});

describe('the far land of the smooth style', () => {
  it('has its coasts where the streets there have theirs', () => {
    const groundAt = farGround(`${base}/0,0`);
    let [same, all] = [0, 0];
    for (const i of coasts.slice(0, 40).filter((_, n) => n % 8 === 0)) {
      const [sx, sy] = [i % W, Math.floor(i / W)];
      const { g } = buildView(world, ORIGINAL, planet.concat({ x: sx, y: sy }));
      g.forEach((cell, k) => {
        const isSea = cell.label === 'open sea';
        if (!isSea && cell.label !== 'beach') return; // the shore itself: canals and ponds are the streets' own
        all++;
        const far = groundAt(sx * W + (k % W), sy * H + Math.floor(k / W));
        same += far.water === isSea;
        expect(far.h).toBe(far.water ? 1 : GROUND);
      });
    }
    expect(all).toBeGreaterThan(300);
    expect(same / all).toBeGreaterThan(0.98);
  });

  it('is the same from any street, joins up round the planet, and ends at the poles', () => {
    const [here, there] = [farGround(`${base}/3,4`), farGround(`${base}/30,20`)];
    for (let n = 0; n < 200; n++) {
      const [x, y] = [n * 7.9, 100 + n * 2.1];
      expect(here(x, y)).toEqual(there(x, y));
      expect(here(x + W * W, y)).toEqual(here(x, y));
    }
    expect(here(5, -1)).toBeNull();
    expect(here(5, H * H)).toBeNull();
    expect(farGround('street')).toBeNull(); // no planet round it
  });
});
