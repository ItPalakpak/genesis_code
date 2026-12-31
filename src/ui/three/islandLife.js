// The life on a street's sky islands in 3D (game/islandLife.js): cars, flying cars, passers-by and herds, placed each frame
// from the timetable on the street's live clock. An island's traffic is worked out only while the camera is near enough to
// make it out, and its people and animals only from close by. Nothing here can be clicked.
import * as THREE from 'three';
import { VEHICLE_PARTS, PART_COLOURS } from '../../game/traffic.js';
import { SKY_PARTS, SKY_COLOURS } from '../../game/skyTraffic.js';
import { ANIMALS } from '../../game/animals.js';
import { animalAt, carAt, flyerAt, islandLife, walkerAt } from '../../game/islandLife.js';
import { STREET_FIGURE_SIZE, figureColours, hairstyleOf, limbSwing } from '../../game/figure.js';
import { lookOf } from '../../game/pixelPatterns.js';
import { liveTraffic } from '../traffic.js';
import { boxesOf, fleet } from './fleet.js';
import { peopleMeshes } from './people.js';
import { COLOURS, animalTurn, creatureMeshes } from './wildlife.js';
import { islandVenueLife } from './venueLife.js';

const FLOOR = 0.5; // the level ground of an island, from its top layer's middle
const TRAFFIC_FROM = 650; // blocks from the camera to the island's nearest edge: past this a car is under two pixels
const PEOPLE_FROM = 130; // ...and to a person or an animal
const PEOPLE = 160; // drawn at once, on one island

function fleets(group, vehicles, parts, colours, style) {
  return [...Map.groupBy(vehicles, (v) => v.type)].map(([type, list]) => {
    const drawn = fleet(group, boxesOf(parts[type], colours), list.length, { own: 'body', glow: colours.glow, style }); // prettier-ignore
    list.forEach((v, i) => drawn.paint(i, v.colour));
    return { list, drawn };
  });
}

// The passers-by near the camera, each keeping the same figure while in sight. Returns update(eye, t).
function crowd(group, walks, isSmooth) {
  if (!walks.some((walk) => walk.people.length)) return () => {};
  const looks = Array.from({ length: PEOPLE }, (_, i) => {
    const shirts = walks.flatMap((walk) => walk.people.slice(0, 1)); // the figures wear what people here wear
    return { colours: figureColours(lookOf('island' + i, shirts[i % shirts.length].shirt)), hair: hairstyleOf('island' + i) }; // prettier-ignore
  });
  const meshes = peopleMeshes(looks, { smooth: isSmooth });
  for (const mesh of meshes.group.children) mesh.frustumCulled = false; // the instances move
  group.add(meshes.group);
  const size = new THREE.Matrix4().makeScale(STREET_FIGURE_SIZE, STREET_FIGURE_SIZE, STREET_FIGURE_SIZE);
  const body = new THREE.Matrix4();
  const figures = new Map(); // person's id → their figure
  const free = looks.map((_, i) => i);
  for (const i of free) meshes.place(i, null);
  return (eye, t) => {
    const seen = new Map();
    for (const walk of walks) {
      const [x0, x1, z0, z1] = walk.box;
      if (Math.hypot(Math.max(x0 - eye.x, 0, eye.x - x1), eye.y, Math.max(z0 - eye.z, 0, eye.z - z1)) > PEOPLE_FROM) continue; // prettier-ignore
      for (const person of walk.people) {
        const at = walkerAt(walk, person, t);
        if (Math.hypot(at.x - eye.x, eye.y, at.z - eye.z) < PEOPLE_FROM) seen.set(person.id, at);
      }
    }
    for (const [id, i] of figures)
      if (!seen.has(id)) {
        meshes.place(i, null);
        figures.delete(id);
        free.push(i);
      }
    for (const [id, at] of seen) {
      if (!figures.has(id)) {
        if (!free.length) continue;
        figures.set(id, free.pop());
      }
      const i = figures.get(id);
      // the figure faces +z; `face` is a map angle
      body
        .makeRotationY(Math.PI / 2 - at.face)
        .setPosition(at.x, FLOOR, at.z)
        .multiply(size);
      meshes.place(i, body, (pivot, side) => limbSwing(t + i / 7, side, pivot, 1));
    }
    meshes.placed();
  };
}

function herds(group, animals, isSmooth) {
  const body = new THREE.Matrix4();
  const kinds = [...Map.groupBy(animals, (a) => a.kind)].map(([kind, list]) => ({
    list,
    place: creatureMeshes(group, ANIMALS[kind].parts, list, (a, role) => COLOURS[role](a), isSmooth),
  }));
  return (t) => {
    for (const { list, place } of kinds)
      list.forEach((a, i) => {
        const at = animalAt(a, t);
        body.makeRotationY(Math.PI / 2 - at.face).setPosition(at.x, at.y, at.z);
        place(i, body, animalTurn({ ...at, kind: a.kind }));
      });
  };
}

// `isle`, `dressed`: game/skyIslands.js. The group stands at the island's middle.
export function islandLifeGroup(isle, dressed, look, civ, isSmooth) {
  const life = islandLife(isle.seed, dressed, look, civ);
  const group = new THREE.Group();
  const [traffic, near] = [new THREE.Group(), new THREE.Group()];
  group.add(traffic, near);
  group.userData.keepSolid = true; // stays solid in the underground view
  const style = { smooth: isSmooth };
  const cars = fleets(traffic, life.cars, VEHICLE_PARTS, PART_COLOURS, style);
  const flyers = fleets(traffic, life.flyers, SKY_PARTS, SKY_COLOURS, style);
  const walk = crowd(near, life.walks, isSmooth);
  const graze = herds(near, life.animals, isSmooth);
  const games = islandVenueLife(near, dressed.venues, isSmooth); // matches and races at its venues
  const place = new THREE.Matrix4();
  const drive = ({ list, drawn }, spotAt, t) => {
    list.forEach((v, i) => {
      const { x, y = FLOOR, z, yaw } = spotAt(v, t);
      drawn.place(i, place.makeRotationY(-yaw).setPosition(x, y, z));
    });
    drawn.moved();
  };
  const eye = new THREE.Vector3();
  traffic.visible = near.visible = false;
  group.userData.tick = (_, camera) => {
    group.worldToLocal(eye.copy(camera.position));
    const away = Math.hypot(Math.max(0, Math.hypot(eye.x, eye.z) - isle.reach), eye.y);
    traffic.visible = eye.y > 0 && away < TRAFFIC_FROM; // from the street below, an island hides its own roads
    near.visible = traffic.visible && away < PEOPLE_FROM;
    if (!traffic.visible) return;
    const t = liveTraffic()?.t ?? 0;
    for (const f of cars) drive(f, carAt, t);
    for (const f of flyers) drive(f, flyerAt, t);
    if (!near.visible) return;
    walk(eye, t);
    graze(t);
    games(t);
  };
  return group;
}
