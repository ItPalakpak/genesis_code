import { describe, it, expect } from 'vitest';
import { W, H } from '../../game/world.js';
import { ORIGINAL, buildView, realmKey } from '../../game/realms.js';
import { grownPlants, plantPlacer, plantStand, crownFit, groundHeights } from '../../game/solids.js';
import { GROUND, plantVoxels, giantVoxels } from '../../game/space.js';
import { streetStructures } from '../../game/structures.js';
import { mergeCubes } from '../../game/mergeCubes.js';
import {
  elevatedLines,
  elevatedBoxes,
  stationBuildingBoxes,
  stationFootprints,
} from '../../game/elevated.js';
import { streetHighways, highwayBoxes } from '../../game/highways.js';
import { streetSubway, subwayBoxes } from '../../game/subway.js';
import { streetRoads } from '../../game/roads.js';
import { levelLots } from '../../game/mountains.js';
import { streetLift, roadHeightAt } from '../../game/mountainRoutes.js';
import { crownOf } from './smoothNature.js';

const STAR = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
];
const [TOWNS, WILDS] = [
  { x: 25, y: 0 },
  { x: 23, y: 12 },
];
const RING = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [dx, dy]));

// Everything built on a street, as boxes in its tiles, y from the bottom of the ground.
function builtOn({ g, seed }, civ, isOwn) {
  const boxes = [];
  const add = (kind, list, up = 0) => {
    for (const b of list) boxes.push({ ...b, kind, y: b.y + up });
  };
  const { structures } = streetStructures(g, seed, civ);
  const lift = levelLots(
    streetLift(seed, H),
    structures.map((s) => s.rect),
  );
  for (const { cubes, rect } of structures)
    add('building', mergeCubes(cubes), GROUND + (lift?.[rect.y * W + rect.x] ?? 0));
  const lines = elevatedLines(g, seed, civ);
  add('elevated line', elevatedBoxes(lines, GROUND));
  add('station', stationBuildingBoxes(lines, GROUND));
  const hw = streetHighways(g, seed, civ);
  if (hw.lanes.length || hw.ramps.length) add('highway', highwayBoxes(hw, g, seed, GROUND).boxes);
  const subway = streetSubway(g, seed, civ);
  const isAbove = (b) => b.y + b.h > GROUND + 0.05;
  if (isOwn && subway.lines.length) add('subway entrance', subwayBoxes(subway, GROUND).filter(isAbove));
  const isTall = (b) => b.h > 0.3; // lamps and lights, not kerbs and paint
  add('street lamp', streetRoads(g, seed).boxes.filter(isTall), GROUND);
  return { boxes, lift, subway };
}

// The plants of the street at `path` that grow into something built, there or on the streets round it.
function clipping(planet, x, y, civ) {
  const realms = { [realmKey(ORIGINAL, planet)]: { civ: civ ?? 'natural' } };
  const viewAt = (dx, dy) =>
    buildView(
      { root: ORIGINAL, small: true, multiverses: [ORIGINAL], realms, views: {}, path: [] },
      ORIGINAL,
      planet.concat({ x: x + dx, y: y + dy }),
    );
  const view = viewAt(0, 0);
  const own = builtOn(view, civ, true);
  const built = RING.flatMap(([dx, dy]) =>
    (dx || dy ? builtOn(viewAt(dx, dy), civ, false) : own).boxes.map((b) => ({
      ...b,
      x: b.x + dx * W,
      z: b.z + dy * H,
      cos: Math.cos(b.yaw ?? 0),
      sin: Math.sin(b.yaw ?? 0),
      tilt: (Math.abs(Math.tan(b.pitch ?? 0)) * b.w) / 2,
    })),
  );
  const { g, seed, look } = view;
  const ground = groundHeights(view, own.lift, own.lift ? roadHeightAt(seed) : null);
  const closed = new Set([...own.subway.openings, ...stationFootprints(g, seed, civ).keys()]);
  const { plants } = grownPlants(view, look, closed);
  const hits = [];
  const EDGE = 0.03;
  for (const p of plants) {
    const key = `${seed}:${p.x},${p.y}`;
    const foot = ground[p.y * W + p.x];
    const near = built.filter(
      (b) => Math.max(Math.abs(b.x - p.x), Math.abs(b.z - p.y)) < 14 + Math.max(b.w, b.d) / 2,
    );
    // how far a spot is from the inside of a box seen from above, along each of its sides
    const apart = (b, px, pz) => {
      const [ex, ez] = [px - b.x, pz - b.z];
      return [
        Math.max(0, Math.abs(ex * b.cos + ez * b.sin) - b.w / 2),
        Math.max(0, Math.abs(ez * b.cos - ex * b.sin) - b.d / 2),
      ];
    };
    const overlaps = (b, y0, y1) => y0 < b.y + b.h + b.tilt - EDGE && y1 > b.y - b.tilt + EDGE;
    const meets = new Set();
    const place = plantPlacer(p, key, g, ground);
    for (const cube of p.giant ? giantVoxels(p.kind, key) : plantVoxels(p.kind, key)) {
      const at = place(cube);
      if (!at) continue;
      for (const b of near)
        if (
          overlaps(b, foot + at.y, foot + at.y + at.s) &&
          apart(b, p.x + 0.5 + at.x, p.y + 0.5 + at.z).every((v) => v < at.s / 2 - EDGE)
        )
          meets.add(b.kind + ' (blocks)');
    }
    if (!p.giant && p.kind !== 'bush') {
      const stand = plantStand(p, key, g, ground);
      const crown = crownOf(p.kind);
      const { across, lift } = stand.small ? { across: 1, lift: 0 } : crownFit(stand, crown);
      const [low, high] = [crown.bottom, crown.top].map((v) => foot + (v + lift) * stand.s);
      for (const b of near)
        if (
          overlaps(b, low, high) &&
          Math.hypot(...apart(b, p.x + 0.5 + stand.dx, p.y + 0.5 + stand.dz)) <
            crown.reach * stand.s * across - 0.05
        )
          meets.add(b.kind + ' (smooth)');
    }
    for (const kind of meets) hits.push(`${p.kind} on ${p.x},${p.y} in a ${kind}`);
  }
  return { hits, plants: plants.length, kinds: new Set(own.boxes.map((b) => b.kind)) };
}

describe('plants and everything built', () => {
  it.each([
    ['a monorail over the grass', TOWNS, 34, 11, 1, 'elevated line'],
    ['a suspended railway', TOWNS, 20, 21, 1, 'elevated line'],
    ['an interchange', TOWNS, 12, 13, 2, 'highway'],
    ["the next street's interchange", TOWNS, 14, 13, 3, 'building'],
    ['a city block', TOWNS, 30, 14, 1, 'building'],
    ['a ruin', WILDS, 2, 16, null, 'building'],
  ])(
    'never meet, in either style: %s',
    (_, planet, x, y, civ, kind) => {
      const { hits, plants, kinds } = clipping(STAR.concat(planet), x, y, civ);
      expect(kinds.has(kind)).toBe(true); // the street really has one
      expect(plants).toBeGreaterThan(40);
      expect(hits).toEqual([]);
    },
    40000, // builds nine streets each
  );
});
