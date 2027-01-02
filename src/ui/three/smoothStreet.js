// A street's natural ground in the smooth style: one surface over the street and its neighbours (game/streetTerrain.js)
// instead of block columns, with a flat sheet of water in the shores. Clicks go to a coarse one, never drawn.
import * as THREE from 'three';
import { W } from '../../game/world.js';
import { SHORE, hasWaves } from '../../game/waves.js';
import { GROUND_DETAIL, withDetail } from './detail.js';
import { ICE_EDGE, LAVA_EDGE, WATER_EDGE, groundTone, groundMaterial, seaMaterial, vivid, waterMaterial } from './toon.js'; // prettier-ignore

const NEAR_DETAIL = 4; // mesh steps per tile, on the street itself and along every shore
const FAR_DETAIL = 2; // …on land far off, where level tiles are plain squares; even, so tile middles are corners of the mesh
const EARTH = '#7a5230'; // where the ground is cut to a wall
const SIDES = [
  { to: [0, -1], from: [0, 0], along: [1, 0] },
  { to: [0, 1], from: [1, 1], along: [-1, 0] },
  { to: [-1, 0], from: [0, 1], along: [0, -1] },
  { to: [1, 0], from: [1, 0], along: [0, 1] },
]; // each side of a tile: the tile beyond it, and its edge, walked with the outside on the right

// Collects triangles with a colour (or a bed height, for water; both with how much of the tide is felt) at every corner.
export function sheet() {
  const [positions, normals, extra, index] = [[], [], [], []];
  return {
    index,
    corner(x, y, z, normal, more) {
      positions.push(x, y, z);
      normals.push(...normal);
      extra.push(...more);
      return positions.length / 3 - 1;
    },
    // A grid of (n + 1) × (n + 1) corners whose first is number `first`, facing up.
    grid(first, n) {
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const a = first + j * (n + 1) + i;
          index.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
        }
    },
    geometry(name, size) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      if (size) geometry.setAttribute(name, new THREE.Float32BufferAttribute(extra, size));
      geometry.setIndex(index);
      return geometry;
    },
  };
}

const UP = [0, 1, 0];
const uphill = ([east, south]) => {
  const long = Math.hypot(east, 1, south);
  return [-east / long, 1 / long, -south / long];
};

export const tilePicked = ({ x, y, dx, dy }, rows) => ({
  x: x - dx * W,
  y: y - dy * rows,
  ...(dx || dy ? { street: { dx, dy } } : {}),
});

export const CORNERS_A_STEP = 1500; // the ground is laid in steps of some ms (game/steps.js)

// `terrain`: game/streetTerrain.js; `look`: the street's (streetLook.js); `rows`: the map's height; `streets`: which of
// the terrain's streets to draw; `isFar`: with fewer corners.
export function* smoothStreetGround(terrain, look, rows, streets, isFar) {
  const palette = new Map(); // colour text → [r, g, b], linear
  const rgb = (c) => palette.get(c) ?? palette.set(c, groundTone(c).toArray()).get(c);
  const colourIn = terrain.painter({ sand: look.sand, rock: look.rock }, rgb);
  const earth = [...rgb(EARTH), 0];
  const [land, water, touch] = [sheet(), sheet(), sheet()];
  const swell = hasWaves(look.liquid) ? swellSheet(terrain) : null;
  const touched = []; // the tile under every two triangles of `touch`
  const place = (into, x, h, y, normal, more = []) => into.corner(x - W / 2, h, y - rows / 2, normal, more);

  let laid = 0;
  for (const t of terrain.softTiles(streets)) {
    const shore = t.water && terrain.hasShore(t);
    const detail = detailOf(t, shore);
    laid += (detail + 1) ** 2;
    if (laid > CORNERS_A_STEP) {
      laid = 0;
      yield;
    }
    const spots = Array.from({ length: (detail + 1) ** 2 }, (_, k) => [
      t.x + (k % (detail + 1)) / detail,
      t.y + Math.floor(k / (detail + 1)) / detail,
    ]);
    const heights = spots.map(([x, y]) => terrain.heightIn(t, x, y));
    if (t.land || shore) {
      const first = spots.map(([x, y], k) => {
        const slope = terrain.slopeAt(t, x, y, heights[k]);
        return place(land, x, heights[k], y, uphill(slope), [
          ...colourIn(t, x, y, slope, heights[k]),
          terrain.tidalIn(t, x, y),
        ]);
      })[0];
      land.grid(first, detail);
    }
    if (t.water) {
      const n = shore ? detail : 1; // open water is one flat square
      const corners = shore ? spots.map((s, k) => [...s, heights[k]]) : [0, 1, 2, 3].map((k) => [t.x + (k % 2), t.y + (k >> 1), -9]); // prettier-ignore
      water.grid(
        corners.map(([x, y, bed]) => place(water, x, t.top, y, UP, [bed, terrain.tidalIn(t, x, y)]))[0],
        n,
      );
      swell?.add(t, corners);
    }
    if (t.land) addWalls(t, detail);
    if (t.deck) continue; // clicks land on the bridge
    const lid = (x, y) => Math.max(t.water ? t.top : -Infinity, terrain.heightIn(t, x, y));
    const first = [0, 1, 2, 3].map((k) => {
      const [x, y] = [t.x + (k % 2), t.y + (k >> 1)];
      return place(touch, x, lid(x, y), y, UP);
    })[0];
    touch.grid(first, 1);
    touched.push(tilePicked(t, rows));
  }

  function detailOf(t, shore) {
    if (isFar) return t.land && terrain.isLevel(t) ? 1 : FAR_DETAIL;
    return shore || t.land ? NEAR_DETAIL : FAR_DETAIL;
  }

  // Where land ends at something built or dug out that lies lower, it is cut straight down.
  function addWalls(t, detail) {
    for (const { to, from, along } of SIDES) {
      const beyond = terrain.tileAt(t.x + to[0], t.y + to[1]);
      if (beyond?.land || beyond?.water) continue;
      const foot = Math.max(0, (beyond?.top ?? 0) - (beyond?.top % 1 ? 1 : 0)); // a climbing road's edge dips
      const edge = Array.from({ length: detail + 1 }, (_, k) => {
        const [x, y] = [t.x + from[0] + (along[0] * k) / detail, t.y + from[1] + (along[1] * k) / detail];
        return [x, y, terrain.heightIn(t, x, y)];
      });
      if (edge.every(([, , h]) => h <= foot + 0.01)) continue;
      const normal = [to[0], 0, to[1]];
      const at = edge.map(([x, y, h]) => [
        place(land, x, h, y, normal, earth),
        place(land, x, Math.min(foot, h), y, normal, earth),
      ]);
      for (let k = 0; k < detail; k++) {
        const [[a, b], [c, d]] = [at[k], at[k + 1]];
        land.index.push(a, c, b, c, d, b);
      }
    }
  }

  const group = new THREE.Group();
  const quiet = (mesh) => {
    mesh.raycast = () => {};
    return mesh;
  };
  group.add(
    quiet(new THREE.Mesh(land.geometry('color', 4), withDetail(groundMaterial(), 'ground', GROUND_DETAIL))),
  );
  if (water.index.length) {
    const geometry = water.geometry('bed', 2);
    swell?.dress(geometry);
    group.add(quiet(new THREE.Mesh(geometry, liquidMaterial(look, Boolean(swell)))));
  }
  const touchMesh = new THREE.Mesh(touch.geometry());
  touchMesh.visible = false; // the raycaster still finds it
  touchMesh.userData.pick = (hit) => touched[hit.faceIndex >> 1];
  group.add(touchMesh);
  return group;
}

// What three/waves.js needs at every corner of the water's mesh, in bytes: a sea has a million corners.
export function swellSheet(terrain) {
  const [coast, open, inTile] = [[], [], []];
  const byte = (share) => Math.round(share * 255);
  return {
    add(t, corners) {
      const [a, b, c, d] = [0, 1, 2, 3].map((k) => terrain.coastAt(t.x + (k % 2), t.y + (k >> 1)));
      const near = (corner) => byte(corner.far / SHORE.reach);
      for (const [x, y] of corners) {
        coast.push(near(a), near(b), near(c), near(d));
        open.push(byte(a.open), byte(b.open), byte(c.open), byte(d.open));
        inTile.push(byte(x - t.x), byte(y - t.y));
      }
    },
    dress(geometry) {
      const put = (name, list, size) =>
        geometry.setAttribute(name, new THREE.Uint8BufferAttribute(list, size, true));
      put('coast', coast, 4);
      put('open', open, 4);
      put('inTile', inTile, 2);
    },
  };
}

// `isRolling`: the mesh has what the waves need (swellSheet).
export function liquidMaterial({ liquid, water, peakColour }, isRolling = false) {
  if (liquid === 'ice') return waterMaterial(null, groundTone(peakColour).offsetHSL(0, 0, -0.12), ICE_EDGE); // bluer than the snow round it
  return (isRolling ? seaMaterial : waterMaterial)(
    null,
    vivid(water),
    liquid === 'lava' ? LAVA_EDGE : WATER_EDGE,
  );
}
