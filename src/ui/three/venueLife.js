// Life at the venues, bus stops and roadside stops in 3D (game/venueLife.js): the players, referees and fans, those who wait at
// the stops and get on and off the buses that stand there (traffic.js atBusStop), the customers and drivers at the roadside, and
// what moves there besides them (the ball, the race cars, a car in the car wash). Drawn for the cells whose passers-by are out
// (ui/traffic.js folk), every frame from the street's clock. Nothing here can be clicked.
import * as THREE from 'three';
import { W, H, streetFrame } from '../../game/world.js';
import { GROUND } from '../../game/space.js';
import { realFrame } from '../../game/blocks.js';
import { venuesIn } from '../../game/venues.js';
import { busStopsIn } from '../../game/busStops.js';
import { sitesIn } from '../../game/roadside.js';
import { venueLife, venueLifeLocal, stopLife, siteLife } from '../../game/venueLife.js';
import { STREET_FIGURE_SIZE, figureColours, hairstyleOf, limbSwing } from '../../game/figure.js';
import { lookOf } from '../../game/pixelPatterns.js';
import { liveTraffic } from '../traffic.js';
import { peopleMeshes } from './people.js';
import { toon } from './toon.js';

const CROWD = 260; // figures for everyone in plain clothes
const SIDE = 14; // figures in each side's shirts
const THINGS = 120; // balls, race cars, washed cars
const SHIRTS = ['#c0392b', '#2e6fb5', '#2f8a4c', '#f0b429', '#7a4a3a', '#5f6870', '#f2f2ee', '#3a3f48', '#8e44ad', '#e67e22']; // prettier-ignore

// `placeOf(view)`: where a cell's corner lies in the scene, as for the passers-by (folk.js).
export function venueLifeGroup(placeOf, smooth) {
  const group = new THREE.Group();
  group.userData.keepSolid = true;
  const crowd = pool(
    Array.from({ length: CROWD }, (_, i) => `fan${i}`).map((name, i) => ({
      colours: figureColours(lookOf(name, SHIRTS[i % SHIRTS.length])),
      hair: hairstyleOf(name),
    })),
    smooth,
  );
  group.add(crowd.group);
  const sides = new Map(); // shirt colour → its pool
  const sideOf = (shirt) => {
    if (!sides.has(shirt)) {
      const p = pool(
        Array.from({ length: SIDE }, (_, i) => ({
          colours: figureColours(lookOf(`${shirt}:${i}`, shirt)),
          hair: hairstyleOf(`${shirt}:${i}`),
        })),
        smooth,
      );
      sides.set(shirt, p);
      group.add(p.group);
    }
    return sides.get(shirt);
  };
  const things = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), toon(), THINGS);
  things.frustumCulled = false;
  things.count = 0;
  group.add(things);
  const m = new THREE.Matrix4();
  const turn = new THREE.Matrix4();
  const colour = new THREE.Color();

  const update = () => {
    const live = liveTraffic();
    const all = [crowd, ...sides.values()];
    all.forEach((p) => p.begin());
    let n = 0;
    if (live) {
      const t = live.t;
      const buses = new Map();
      for (const v of live.traffic.vehicles) if (v.atStop) buses.set(v.atStop.stop.id, v.atStop);
      const seen = new Set();
      for (const { view } of live.folk.values()) {
        const place = placeOf(view);
        const at = (x, y, z) => [place.x + x - W / 2, place.y + GROUND + y, place.z + z - H / 2];
        const person = (p, x, z, own) =>
          (p.shirt ? sideOf(p.shirt) : crowd).add(at(x, p.y ?? 0.05, z), p.face, p.walking, own);
        const thing = (q, x, z) => {
          if (n >= THINGS) return;
          const [px, py, pz] = at(x, q.y + q.h / 2, z);
          m.makeTranslation(px, py, pz).multiply(turn.makeRotationY(-(q.yaw ?? 0))).scale(new THREE.Vector3(q.w, q.h, q.d)); // prettier-ignore
          things.setMatrixAt(n, m);
          things.setColorAt(n, colour.set(q.c));
          n++;
        };
        const rf = realFrame(view.seed);
        for (const { X0, Y0, venue } of venuesIn(view.seed)) {
          if (seen.has(venue.id)) continue;
          seen.add(venue.id);
          const [ox, oz] = [X0 + venue.rect.u - rf.ox, Y0 + venue.rect.v - rf.gy0];
          const life = venueLife(venue, t);
          life.people.forEach((p, k) => person(p, ox + p.x, oz + p.z, t + k * 0.37));
          for (const q of life.things) thing(q, ox + q.x, oz + q.z);
        }
        const f = streetFrame(view.seed);
        for (const stop of busStopsIn(f.base, f.gx0, f.gy0, W, H)) {
          if (seen.has(stop.id)) continue;
          seen.add(stop.id);
          stopLife(stop, t, buses.get(stop.id) ?? null).forEach((p, k) =>
            person(p, p.x - f.gx0, p.z - f.gy0, t + k * 0.41),
          );
        }
        for (const site of sitesIn(f.base, f.gx0, f.gy0, W, H)) {
          if (seen.has(site.id)) continue;
          seen.add(site.id);
          const life = siteLife(site, t);
          life.people.forEach((p, k) => person(p, p.x - f.gx0, p.z - f.gy0, t + k * 0.29));
          for (const q of life.things) thing(q, q.x - f.gx0, q.z - f.gy0);
        }
      }
    }
    all.forEach((p) => p.end());
    things.count = n;
    things.instanceMatrix.needsUpdate = true;
    if (things.instanceColor) things.instanceColor.needsUpdate = true;
  };
  group.userData.tick = update;
  return Object.assign(group, { update });
}

// A set of figures, filled anew each frame: add() places the next one, end() hides the rest.
function pool(looks, smooth) {
  const meshes = peopleMeshes(looks, { smooth, outlines: true });
  for (const mesh of meshes.group.children) mesh.frustumCulled = false;
  const body = new THREE.Matrix4();
  const scale = new THREE.Matrix4().makeScale(STREET_FIGURE_SIZE, STREET_FIGURE_SIZE, STREET_FIGURE_SIZE);
  let used = 0;
  return {
    group: meshes.group,
    begin() {
      used = 0;
    },
    add([x, y, z], face, walking, own) {
      if (used >= looks.length) return;
      // the figure faces +z; its map heading (x east, z south) is `face`
      body
        .makeRotationY(Math.atan2(Math.cos(face), Math.sin(face)))
        .setPosition(x, y, z)
        .multiply(scale);
      meshes.place(used++, body, (pivot, side) => limbSwing(own, side, pivot, walking ? 1 : 0));
    },
    end() {
      for (let i = used; i < looks.length; i++) meshes.place(i, null);
      meshes.placed();
    },
  };
}

// The same at the small venues of a sky island (game/skyIslands.js dressSkyIsland `venues`), in the island's own blocks: a pool
// of figures and things added to `group`. Returns tick(t).
export function islandVenueLife(group, venues, smooth) {
  if (!venues?.length) return () => {};
  const crowd = pool(
    Array.from({ length: 120 }, (_, i) => `isleFan${i}`).map((name, i) => ({
      colours: figureColours(lookOf(name, SHIRTS[i % SHIRTS.length])),
      hair: hairstyleOf(name),
    })),
    smooth,
  );
  const sides = new Map(
    venues
      .flatMap((v) => [v.colours.home, v.colours.away])
      .map((shirt) => [
        shirt,
        pool(
          Array.from({ length: SIDE }, (_, i) => ({
            colours: figureColours(lookOf(`${shirt}:${i}`, shirt)),
            hair: hairstyleOf(`${shirt}:${i}`),
          })),
          smooth,
        ),
      ]),
  );
  const things = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), toon(), 20 * venues.length);
  things.frustumCulled = false;
  group.add(crowd.group, ...[...sides.values()].map((p) => p.group), things);
  const m = new THREE.Matrix4();
  const turn = new THREE.Matrix4();
  const colour = new THREE.Color();
  const swap = (a) => Math.PI / 2 - a;
  return (t) => {
    const all = [crowd, ...sides.values()];
    all.forEach((p) => p.begin());
    let n = 0;
    venues.forEach((v, k) => {
      const life = venueLifeLocal(v.kind, v.L, v.S, v.colours, `isle${k}:${v.x},${v.z}`, t);
      const across = v.along === 'x';
      const at = (q) => (across ? [v.x + q.x, v.z + q.z] : [v.x + q.z, v.z + q.x]);
      life.people.forEach((p, i) => {
        const [x, z] = at(p);
        (sides.get(p.shirt) ?? crowd).add([x, v.floor + (p.y ?? 0.05), z], across ? p.face : swap(p.face), p.walking, t + i * 0.37); // prettier-ignore
      });
      for (const q of life.things) {
        if (n >= things.count) break;
        const [x, z] = at(q);
        const [w, d] = across ? [q.w, q.d] : [q.d, q.w];
        m.makeTranslation(x, v.floor + q.y + q.h / 2, z).multiply(turn.makeRotationY(-(across ? q.yaw : swap(q.yaw)))).scale(new THREE.Vector3(w, q.h, d)); // prettier-ignore
        things.setMatrixAt(n, m);
        things.setColorAt(n++, colour.set(q.c));
      }
    });
    all.forEach((p) => p.end());
    for (let i = n; i < things.count; i++) things.setMatrixAt(i, HIDDEN);
    things.instanceMatrix.needsUpdate = true;
    if (things.instanceColor) things.instanceColor.needsUpdate = true;
  };
}
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
