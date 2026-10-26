import { describe, it, expect } from 'vitest';
import { systemCiv, galaxyCiv } from './spaceCiv.js';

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
