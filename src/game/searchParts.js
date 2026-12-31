// Everything a realm holds, down to the smallest thing, for search: the ground, buildings, trees, street furniture,
// railways and highways of a street; the land, cities, orbiters and islands of a planet; the bodies and megastructures
// of space. It asks the same functions the views draw from, so search finds what is really there. Things of one name
// are one entry with a count and the tile nearest the middle of the map, or no tile when they hang in the sky.
import { W, H, NAMES, planetCityClusters, streetFrame, hs } from './world.js';
import { streetStructures, parkFeatures } from './structures.js';
import { RUIN_KINDS } from './ruins.js';
import { PIECES } from './urbanParks.js';
import { streetRoads } from './roads.js';
import { streetBoats } from './streetLook.js';
import { grownPlants } from './solids.js';
import { carParks } from './parking.js';
import { streetSubway } from './subway.js';
import { elevatedLines } from './elevated.js';
import { cableCarsNear, offLine } from './cableCar.js';
import { streetHighways, highwayBoxes } from './highways.js';
import {
  GROUND,
  WALK_THROUGH,
  planetPlants,
  webNodes,
  bubbles,
  systemBodies,
  GALAXY_BODIES,
  UNIVERSE_BODIES,
  MULTIVERSE_POCKETS,
  MULTIVERSE_ROW,
  bubbleLinks,
} from './space.js';
import { PLANET_TYPES, planetType, planetCities, oceanTileMode } from './planetTypes.js';
import { planetIslands } from './islands.js';
import { civSites, civOrbiters, orbitalRing, hoverCities, warships } from './planetCiv.js';
import { systemCiv, galaxyCiv, universeCiv, multiverseCiv } from './spaceCiv.js';

const xy = (i) => ({ x: i % W, y: Math.floor(i / W) });
const capital = (s) => s[0].toUpperCase() + s.slice(1);
// 'glassTower' -> 'Glass tower'
const words = (id) => capital(id.replace(/([A-Z])/g, ' $1').toLowerCase());

const BUILDING_NAMES = {
  tower: 'Tower block',
  lBlock: 'L-shaped building',
  courtyard: 'Courtyard building',
  hoverBlock: 'Raised block',
  bigFountain: 'Park fountain',
  playground: 'Playground',
  gazebo: 'Gazebo',
};
const PLANT_NAMES = {
  snowpine: 'Snow pine',
  deadtree: 'Dead tree',
  tallgrass: 'Tall grass',
  jungle: 'Jungle tree',
};
const NOT_TREES = new Set(['bush', 'cactus', 'mushroom', 'crystal', 'bamboo', 'deadtree', 'jungle']);
const plantName = (kind) => {
  const name = PLANT_NAMES[kind] ?? capital(kind);
  return WALK_THROUGH.has(kind) || NOT_TREES.has(kind) ? name : name + ' tree';
};
const FEATURE_NAMES = {
  fountain: 'Fountain',
  lamp: 'Park lamp',
  bench: 'Bench',
  tent: 'Tent',
  campfire: 'Campfire',
  log: 'Log seat',
  crate: 'Crate',
};

// Collects things by name: add(name, tile or null, how many, words it can also be found by).
export function tally() {
  const found = new Map();
  const off = (t) => Math.hypot(t.x - W / 2, t.y - H / 2);
  const add = (name, tile = null, count = 1, also = '') => {
    if (!count) return;
    const at = tile && {
      x: Math.min(W - 1, Math.max(0, Math.floor(tile.x))),
      y: Math.min(H - 1, Math.max(0, Math.floor(tile.y))),
    };
    const entry = found.get(name);
    if (!entry) return void found.set(name, { name, tile: at, count, also });
    entry.count += count;
    if (at && (!entry.tile || off(at) < off(entry.tile))) entry.tile = at;
  };
  return { add, list: () => [...found.values()] };
}

// The ground itself: every kind of tile on the map, by the name the hint line gives it.
const addGround = (add, view) =>
  view.g.forEach((cell, i) => add(capital(cell.label || cell.n), xy(i), 1, cell.n));

// What is built on a street, each worked out once however many ask (search.js lists places from the same).
export function streetBuilt({ g, seed }, civ) {
  const once = (make) => {
    let made;
    return () => (made ??= make());
  };
  return {
    structures: once(() => streetStructures(g, seed, civ).structures),
    subway: once(() => streetSubway(g, seed, civ)),
    elevated: once(() => elevatedLines(g, seed, civ)),
    highways: once(() => streetHighways(g, seed, civ)),
  };
}
const alongLine = (line, k) => (line.axis === 'ns' ? { x: line.road, y: k } : { x: k, y: line.road });
const middleOf = (line) => alongLine(line, line.axis === 'ns' ? H / 2 : W / 2);

function addBuildings(add, built) {
  for (const { kind, rect } of built.structures())
    add(
      BUILDING_NAMES[kind] ?? words(kind),
      { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 },
      1,
      RUIN_KINDS.includes(kind) ? 'ruins' : PIECES[kind] ? 'park' : 'building',
    );
}

function addPark(add, view, built) {
  const { g, seed, look } = view;
  if (look) {
    const { plants, taken } = grownPlants(view, look, built.subway().openings);
    for (const p of plants)
      add(
        (p.giant ? 'Giant ' : '') + (p.giant ? plantName(p.kind).toLowerCase() : plantName(p.kind)),
        p,
        1,
        'plant',
      );
    for (const f of parkFeatures(g, seed, taken))
      add(FEATURE_NAMES[f.kind], f, 1, g[f.y * W + f.x].camp ? 'camp' : 'park');
    for (const b of streetBoats(g, seed, look)) add('Rowing boat', b, 1, 'rowboat sea');
  }
}

function addRoads(add, { g, seed }) {
  for (const p of streetRoads(g, seed).parts) add(p.name, p, 1, p.also);
  for (const park of carParks(g, W, streetFrame(seed)))
    for (const bay of park.bays) add('Parking bay', bay, 1, 'car park');
}

function addRailways(add, built) {
  for (const line of built.subway().lines) {
    add(line.name, middleOf(line), 1, 'subway line underground train tunnel');
    for (const s of line.stations) {
      for (const e of s.entrances)
        add(
          'Subway entrance',
          line.axis === 'ns' ? { x: e.across, y: e.tiles[0] } : { x: e.tiles[0], y: e.across },
          1,
          'stairs escalator ticket hall fare gates ticket machines',
        );
      for (const o of s.openings) if (o.kind === 'skylight') add('Subway skylight', o, 1, 'station glass');
    }
  }
  for (const line of built.elevated()) {
    add(line.name, middleOf(line), 1, 'elevated railway line train beam');
    for (const k of line.pylons) add('Railway pylon', alongLine(line, k), 1, line.kind);
  }
}

function addCableCars(add, { seed }) {
  for (const line of cableCarsNear(streetFrame(seed))) {
    const tileAt = (along) => {
      const [x, y] = offLine(line, along, 0);
      return { x, y };
    };
    const also = 'cable car gondola aerial tram ropeway mountain';
    const near = [...line.stations].sort(
      (a, b) =>
        Math.abs(tileAt(a.at).x - W / 2) +
        Math.abs(tileAt(a.at).y - H / 2) -
        Math.abs(tileAt(b.at).x - W / 2) -
        Math.abs(tileAt(b.at).y - H / 2),
    );
    for (const s of near)
      if (inMap(tileAt(s.at)))
        add(`Cable car ${s.kind === 'foot' ? 'valley' : s.kind} station`, tileAt(s.at), 1, also);
    for (const s of line.supports)
      if (s.tower && inMap(tileAt(s.at))) add('Cable car tower', tileAt(s.at), 1, also);
    for (let along = line.from; along < line.to; along += 1)
      if (inMap(tileAt(along))) {
        add(line.name, tileAt(along), 1, also);
        break;
      }
  }
}

function addHighways(add, { g, seed }, built) {
  const hw = built.highways();
  for (const road of hw.roads.filter((r) => !r.isBeside))
    add(
      road.axis === 'ns' ? 'North–south highway' : 'East–west highway',
      road.axis === 'ns' ? { x: road.centre, y: H / 2 } : { x: W / 2, y: road.centre },
      1,
      'motorway elevated road deck',
    );
  for (const curve of hw.coastalCurves) {
    const middle = curve.pts[Math.floor(curve.pts.length / 2)];
    if (inMap(middle)) add('Highway bend', middle, 1, 'detour parkway curve elevated road deck');
  }
  for (const r of hw.ramps)
    if (r.kind === 'ramp' && inMap(r.pts[0]))
      add('Highway ramp', r.pts[0], 1, 'interchange flyover helix access on off exit entrance');
  if (hw.crossings.length || hw.ramps.some((r) => r.part === 'access'))
    for (const s of highwayBoxes(hw, g, seed, GROUND).signs)
      if (inMap({ x: s.x, y: s.z }))
        add(`Highway sign “${s.text.join(' ')}”`, { x: s.x, y: s.z }, 1, 'gantry');
}
const inMap = ({ x, y }) => x >= 0 && y >= 0 && x < W && y < H;

function planetParts(add, view, key, civ) {
  const typeName = planetType(key);
  const type = PLANET_TYPES[typeName];
  view.g.forEach((cell, i) => {
    if (cell.n !== NAMES.ocean) return;
    const mode = oceanTileMode(view.g, i % W, Math.floor(i / W), key, civ);
    if (mode === 'abyss') add('Deep ocean abyss', xy(i), 1, 'sea');
    else if (mode === 'floating' || mode === 'underwater')
      add(capital(mode) + ' city', xy(i), 1, 'ocean sea');
  });
  for (const c of planetCityClusters(view.g, key, civ)) add('City', c.centre, 1, 'town');
  if (type.trees) {
    const cities = planetCities(view.g, key, civ);
    const { bases, ports } = civSites(view.g, key, civ, cities);
    const built = new Set([...cities, ...bases, ...ports].map((t) => t.y * W + t.x));
    // a type with trees of its own draws those instead of the usual ones (ui/three/planet.js)
    for (const p of planetPlants(view.g, key))
      if (!built.has(p.y * W + p.x)) {
        const kinds = type.treeKinds;
        const kind = kinds ? kinds[hs(key + p.x + ',' + p.y) % kinds.length] : p.kind;
        add(plantName(kind), p, 1, 'plant forest tree');
      }
  }
  add('Floating island', null, planetIslands(key, typeName).length, 'sky');
  add('Clouds', null, 1, 'sky air');
  if (civ === null || civ === undefined) return;
  for (const o of civOrbiters(key, civ))
    add(o.kind === 'station' ? 'Orbital station' : 'Satellite', null, 1, 'orbit');
  const ring = orbitalRing(key, civ);
  if (ring) {
    add('Orbital ring', null, 1, 'orbit');
    add('Space elevator', null, ring.elevators.length, 'orbit cable');
  }
  add('Hovering city', null, hoverCities(key, civ).length, 'sky');
  warships(key, civ).forEach((_, i) =>
    add(i ? 'Escort warship' : 'Flagship', null, 1, 'warship fleet orbit'),
  );
}

function systemParts(add, view, key, civ) {
  const { dead, comets, ring } = systemBodies(key);
  add('Dead planet', null, dead, 'dead world');
  add('Comet', null, comets);
  if (ring) add('Outer rock ring', null, 1, 'asteroids');
  add('Dust cloud', null, 2, 'nebula');
  add('Distant hot star', null, 1, 'sun');
  const info = systemCiv(key, civ ?? 0);
  if (!info) return;
  const middle = { x: W / 2, y: H / 2 };
  if (view.g[middle.y * W + middle.x].n === NAMES.sun) {
    add('Dyson swarm', middle, 1, 'solar collectors sun megastructure');
    if (info.sphere) add('Dyson sphere', middle, 1, 'sun shell megastructure');
  }
  add('Space station', null, info.stations.length, 'orbit');
  if (view.g.filter((c) => c.n === NAMES.planet).length > 1)
    add('Spaceship', null, info.traffic, 'traffic ship');
}

function galaxyParts(add, view, key, civ) {
  for (const [name, count, also] of [
    ['Central black hole', 1, 'galactic core'],
    ['Neutron star', GALAXY_BODIES.pulsars, 'pulsar'],
    ['Hot blue star', GALAXY_BODIES.hyper, 'hypergiant'],
    ['Red giant', GALAXY_BODIES.giants, 'star'],
    ['Black hole', GALAXY_BODIES.holes, ''],
    ['Dust cloud', GALAXY_BODIES.clouds, 'nebula'],
    ['Open star cluster', GALAXY_BODIES.clusters, ''],
  ])
    add(name, null, count, also);
  const stars = view.g.flatMap((cell, i) => (cell.n === NAMES.star ? [xy(i)] : []));
  const info = galaxyCiv(key, civ ?? 0, stars);
  if (!info) return;
  add('Ringworld', info.ringworld.at, 1, 'megastructure');
  for (const s of info.dimmed) add('Star in a Dyson sphere', s, 1, 'caged megastructure');
  for (const r of info.routes) add('Star fleet', r.from, 1, 'spaceship route');
}

function universeParts(add, view, key, civ) {
  const nodes = webNodes(view.g);
  for (const n of nodes) add('Cosmic web node', n, 1, 'filament knot');
  add('Quasar', null, UNIVERSE_BODIES.quasars);
  add('Supermassive black hole', null, UNIVERSE_BODIES.holes);
  add('Dust cloud', null, UNIVERSE_BODIES.clouds, 'nebula');
  const info = universeCiv(key, civ ?? 0, nodes);
  if (!info) return;
  for (const at of info.gates) add('Star-gate', at, 1, 'stargate gate portal');
  for (const r of info.routes) add('Spaceship', info.gates[r.from], 1, 'route ship');
}

function multiverseParts(add, view, key, civ) {
  const list = bubbles(key);
  const at = (b) => ({ x: b.x + W / 2, y: Math.min(H - 1, H / 2 + b.z / MULTIVERSE_ROW) });
  for (const b of list) add('Bubble universe', at(b), 1, 'sphere');
  const { folds, wormholes } = bubbleLinks(list);
  for (const { i } of folds) add('Fold in space', at(list[i]), 1, 'link');
  for (const { i } of wormholes) add('Wormhole', at(list[i]), 1, 'tunnel');
  add('Pocket dimension', null, MULTIVERSE_POCKETS);
  const info = multiverseCiv(civ ?? 0, list);
  for (const [i] of info?.links ?? []) add('Lattice link', at(list[i]), 1, 'gate megastructure');
}

const SPACE = { 1: planetParts, 2: systemParts, 3: galaxyParts, 4: universeParts, 5: multiverseParts };

// The work of listing a realm's things, in steps of a few ms each, so it can be spread over idle moments: each step
// takes tally()'s `add`. `key` is the realm key, `civ` its civilization level, `built` streetBuilt() of a street.
export function partSteps(view, key, civ, built) {
  const steps = [(add) => addGround(add, view)];
  if (view.L > 0) return SPACE[view.L] ? [...steps, (add) => SPACE[view.L](add, view, key, civ)] : steps;
  steps.push(
    (add) => addBuildings(add, built),
    (add) => addPark(add, view, built),
  );
  if (civ === null || civ === undefined) return steps; // a natural street: no roads or railways
  return [
    ...steps,
    (add) => addRoads(add, view),
    (add) => addRailways(add, built),
    (add) => addHighways(add, view, built),
    (add) => addCableCars(add, view),
  ];
}
