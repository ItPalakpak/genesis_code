import { describe, it, expect } from 'vitest';
import { beyondFrame, stackName, novelLevel, levelsAbove } from './beyond.js';
import { BEYOND } from './lore.js';
import { ORIGINAL } from './realms.js';
import { homeSteps, genBeyond, beyondRoot, cosmosId, STEPS_TO_COSMOS } from './beyondMap.js';
import { OUTER_TOP } from './lore.js';
import { W, H, keyP } from './world.js';

const world = { realms: {}, cosmoses: {} };

describe('the universe stack past the multiverse', () => {
  it('frames the default world in the Osmontian stack, from its Reality up to the Megaverses', () => {
    const frame = beyondFrame(world, ORIGINAL);
    expect(stackName(ORIGINAL)).toBe('Osmontian');
    expect(frame).toHaveLength(BEYOND.length);
    expect(frame[0].name).toBe('Osmontian Reality');
    expect(frame.at(-1).name).toBe('THE Osmontian Infinite Existential Megaverses');
  });

  it("uses the novel's own names where it has them", () => {
    const frame = beyondFrame(world, ORIGINAL);
    expect(frame.find((l) => l.id === 'dimension').name).toMatch(
      /^Dimension of (Dream|Prana|Avalon|Mirror|Niflheim)$/,
    );
    expect(frame.find((l) => l.id === 'haven').name).toMatch(/ Haven$/);
  });

  it('gives another multiverse a stack of its own, the same every time', () => {
    expect(stackName('mv2:root')).not.toBe('Osmontian');
    expect(beyondFrame(world, 'mv2:root')).toEqual(beyondFrame(world, 'mv2:root'));
  });

  it('names each layer as the novel does, with the levels between layers', () => {
    expect(novelLevel(1).name).toBe('World');
    expect(novelLevel(5).name).toBe('Cosmos');
    expect(levelsAbove(3).map((l) => l.name)).toEqual(['Galactic Filament']);
    expect(levelsAbove(5)).toEqual([]);
  });
});

describe('the maps past the multiverse (beyondMap.js)', () => {
  it('climbs from the default multiverse to the Megaverses by tiles that lead back down', () => {
    const steps = homeSteps('root');
    expect(steps).toHaveLength(STEPS_TO_COSMOS);
    steps.forEach((s, k) => {
      const L = OUTER_TOP - k;
      const cell = genBeyond(L, beyondRoot('root') + ':' + (k ? keyP(steps.slice(0, k)) : 'root'))[
        s.y * W + s.x
      ];
      expect(cell.kind).toBe('realm');
    });
  });

  it('keeps the middle tile of every level a realm, and secrets and anomalies on open ground', () => {
    for (let L = 6; L <= OUTER_TOP; L++)
      for (let i = 0; i < 12; i++) {
        const g = genBeyond(L, 'test' + i);
        expect(g[Math.floor(H / 2) * W + W / 2].kind).toBe('realm');
        for (const cell of g) {
          if (cell.kind === 'anomaly' || cell.kind === 'medium') expect(cell.closed).toBe(true);
          if (cell.kind === 'secret') expect(cell.closed).toBeFalsy();
        }
      }
  });

  it('names every other Cosmos of a Reality by its path, the same every time', () => {
    const steps = homeSteps('root').map((s, k) =>
      k === STEPS_TO_COSMOS - 1 ? { x: (s.x + 1) % W, y: s.y } : s,
    );
    expect(cosmosId('root', steps)).toMatch(/^c[0-9a-z]+$/);
    expect(cosmosId('root', steps)).toBe(cosmosId('root', steps));
  });
});
