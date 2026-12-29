import { describe, it, expect } from 'vitest';
import { W, NAMES, streetFrame } from './world.js';
import { ORIGINAL, buildView } from './realms.js';
import { roadKind } from './roads.js';
import { carParks, parkingBoxes, addCarParks, CAR_PARK } from './parking.js';

// streets on a Type I planet in the starting star system (Thuri World), as the game builds them
const SYS = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 11, y: 6 },
];
const streetAt = (x, y) => {
  const path = SYS.concat({ x, y });
  return buildView({ root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path }, ORIGINAL, path);
};

describe('car parks', () => {
  const view = streetAt(33, 17);
  const frame = streetFrame(view.seed);
  const parks = carParks(view.g, W, frame);

  it('pave some lots as bays, each with a gate onto a lane, never on the road grid', () => {
    expect(parks.length).toBeGreaterThan(0);
    for (const park of parks) {
      expect(park.gates.length).toBeGreaterThan(0);
      for (const bay of park.bays) {
        const cell = view.g[bay.y * W + bay.x];
        expect(cell).toMatchObject({ n: NAMES.road, label: CAR_PARK });
        expect(roadKind(frame.gx0 + bay.x, frame.gy0 + bay.y)).toBeNull(); // off the lanes
      }
      for (const { x, y, road } of park.gates) {
        expect(Math.abs(road.x - x) + Math.abs(road.y - y)).toBe(1); // the road tile right beside it
        expect(roadKind(frame.gx0 + road.x, frame.gy0 + road.y)?.dir).not.toBe('junction');
      }
    }
  });

  it('are the same on every visit, and a natural world has none', () => {
    expect(carParks(streetAt(33, 17).g, W, frame)).toEqual(parks);
    const natural = view.g.map((c) => (c.label === CAR_PARK ? { n: NAMES.bld, c: '#888888' } : c));
    expect(addCarParks(natural, view.seed, null)).toBe(natural);
  });

  it('paint two side lines per bay', () => {
    const bays = parks.reduce((n, park) => n + park.bays.length, 0);
    const lines = parkingBoxes(view.g, view.seed);
    expect(lines).toHaveLength(bays * 2);
    for (const b of lines) expect(b.h).toBeLessThan(0.05);
  });
});

describe('bays', () => {
  const view = streetAt(33, 17);
  const parks = carParks(view.g, W, streetFrame(view.seed));

  it('take two car park tiles each, with the car set back clear of the sidewalk', () => {
    for (const park of parks)
      for (const bay of park.bays) {
        const [dx, dy] = bay.dir;
        for (const [x, y] of [
          [bay.x, bay.y],
          [bay.x - dx, bay.y - dy],
        ])
          expect(view.g[y * W + x]).toMatchObject({ label: CAR_PARK });
        // from the car's nose to the front edge of its bay, along the way it faces
        const nose = (bay.cx - (bay.x + 0.5)) * dx + (bay.cy - (bay.y + 0.5)) * dy + 0.75;
        expect(0.5 - nose).toBeGreaterThanOrEqual(0.3);
      }
  });
});
