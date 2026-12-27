import { describe, it, expect } from 'vitest';
import { PLANET_TYPES, planetType } from '../../game/planetTypes.js';
import { realmKey } from '../../game/realms.js';
import { veilFor } from './veil.js';

const steps = (n) => Array.from({ length: n }, (_, i) => ({ x: i + 1, y: i + 2 }));
const RED = '#ff0000';

describe('veilFor', () => {
  it('is a bubble skin round a universe, and a glow in the tile’s colour round a galaxy or a star system', () => {
    expect(veilFor('root', steps(1), RED)).toEqual({ kind: 'bubble', colour: RED });
    for (const n of [2, 3]) expect(veilFor('root', steps(n), RED)).toEqual({ kind: 'glow', colour: RED });
  });

  it('is the planet’s own air and clouds round a planet and its streets', () => {
    const type = PLANET_TYPES[planetType(realmKey('root', steps(4)))];
    expect(veilFor('root', steps(4), RED)).toEqual({ kind: 'glow', colour: type.air });
    expect(veilFor('root', steps(5), RED)).toMatchObject({ kind: 'clouds', colour: type.clouds[0] });
  });
});
