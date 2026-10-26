import { describe, it, expect } from 'vitest';
import { systemCiv, galaxyCiv, universeCiv, multiverseCiv } from './spaceCiv.js';

const stars = Array.from({ length: 60 }, (_, i) => ({ x: i % 40, y: Math.floor(i / 40) * 5 }));

describe('civilization in a star system', () => {
  it('builds nothing below Type II', () => {
    expect(systemCiv('s', 0)).toBeNull();
    expect(systemCiv('s', 1)).toBeNull();
  });

  it('puts a Dyson swarm round the sun from Type II, a partial Dyson sphere from Type III', () => {
    const two = systemCiv('s', 2),
      three = systemCiv('s', 3);
    expect(two.swarm.count).toBeGreaterThan(0);
    expect(two.sphere).toBeNull();
    expect(three.sphere.cover).toBeGreaterThan(0);
    expect(three.sphere.cover).toBeLessThan(1);
    expect(three.swarm.count).toBeGreaterThan(two.swarm.count);
    expect(two.swarm.inner).toBeGreaterThan(2.2); // outside the sun (radius 2.2)
    expect(three.sphere.radius).toBeGreaterThan(two.swarm.inner);
  });

  it('adds stations and traffic the more advanced, the same every visit', () => {
    expect(systemCiv('s', 4).stations.length).toBeGreaterThan(systemCiv('s', 2).stations.length);
    expect(systemCiv('s', 4).traffic).toBeGreaterThan(systemCiv('s', 2).traffic);
    expect(systemCiv('s', 3)).toEqual(systemCiv('s', 3));
  });
});

describe('civilization in a galaxy', () => {
  it('builds nothing below Type III or without stars', () => {
    expect(galaxyCiv('g', 2, stars)).toBeNull();
    expect(galaxyCiv('g', 3, [])).toBeNull();
  });

  it('rings one star, cages more stars and runs more fleets the more advanced, all between real stars', () => {
    const three = galaxyCiv('g', 3, stars),
      four = galaxyCiv('g', 4, stars);
    expect(stars).toContainEqual(three.ringworld.at);
    expect(three.dimmed.length).toBeGreaterThan(0);
    expect(four.dimmed.length).toBeGreaterThan(three.dimmed.length);
    expect(four.routes.length).toBeGreaterThan(three.routes.length);
    for (const route of four.routes) {
      expect(stars).toContainEqual(route.from);
      expect(stars).toContainEqual(route.to);
    }
  });
});

describe('civilization across universes', () => {
  const nodes = Array.from({ length: 20 }, (_, i) => ({ x: i * 2, y: i % 26 }));

  it('builds star-gates on web junctions from Type IV, with routes between different gates', () => {
    expect(universeCiv('u', 3, nodes)).toBeNull();
    const four = universeCiv('u', 4, nodes);
    expect(four.gates.length).toBe(8);
    for (const gate of four.gates) expect(nodes).toContainEqual(gate);
    for (const route of four.routes) {
      expect(route.from).not.toBe(route.to);
      expect(four.gates[route.to]).toBeDefined();
    }
  });

  it('joins bubble universes with a lattice from Type V, each link once, to near neighbours', () => {
    const centres = [
      { x: 0, y: 0, z: 0 },
      { x: 5, y: 0, z: 0 },
      { x: 50, y: 0, z: 0 },
      { x: 55, y: 0, z: 0 },
    ];
    expect(multiverseCiv(4, centres)).toBeNull();
    const { links } = multiverseCiv(5, centres);
    const keys = links.map(([a, b]) => a + ',' + b);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain('0,1');
    expect(keys).toContain('2,3');
  });
});
