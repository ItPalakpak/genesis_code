// The planet's land and sea in the smooth style: two curved surfaces (game/globeTerrain.js) instead of block columns.
// The sea is its own even surface, paler over the shallows, with foam at the coast. Clicks go to a third, coarse and never drawn.
import * as THREE from 'three';
import { W, NAMES } from '../../game/world.js';
import { globeUp } from '../../game/space.js';
import { SEA_LEVEL, globeGrid, globeTerrain, globeTile, layerRadius } from '../../game/globeTerrain.js';
import { outlineOf, toonMaterial, vivid, waterMaterial } from './toon.js';

// The line where the sea meets the land and the shallows' hue: water turns greener, lava glows yellower.
const WATER_EDGE = { foam: '#ffffff', turn: -0.03 };
const LAVA_EDGE = { foam: '#ffd24a', turn: 0.04 };
const OUTLINE_WIDTH = 0.045; // world units

const TOUCH_DETAIL = 2; // mesh steps per tile of the surface clicks hit: hovering tests every triangle

export const tileNumbers = (tiles) => new Set(tiles.map((t) => t.y * W + t.x));

// The globe's grid pulled out to `heights`, one per corner.
function globeGeometry({ spots, index }, heights) {
  const positions = new Float32Array(spots.length * 3);
  spots.forEach(({ x, y }, i) => {
    const up = globeUp(x, y);
    const r = layerRadius(heights[i]);
    positions.set([up.x * r, up.y * r, up.z * r], i * 3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

// A surface to look at, not to click: touchSurface takes the clicks.
function surface(grid, heights, material) {
  const geometry = globeGeometry(grid, heights);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.raycast = () => {};
  return mesh;
}

// What clicks and hovers hit: land and sea in one, in far fewer triangles. It says which tile is there.
function touchSurface(heightAt) {
  const grid = globeGrid(TOUCH_DETAIL);
  const heights = grid.spots.map(({ x, y }) => Math.max(SEA_LEVEL, heightAt(x, y)));
  const mesh = new THREE.Mesh(globeGeometry(grid, heights));
  mesh.visible = false; // the raycaster still finds it
  mesh.userData.pick = (hit) => globeTile(mesh.worldToLocal(hit.point.clone()));
  return mesh;
}

// The ground of a planet of `type` (game/planetTypes.js), level under the `built` tile numbers. Returns its meshes
// and how far from the globe's centre things stand: `topOf(x, y)` on a tile, `groundAt(x, y)` anywhere on the land
// (whole numbers are tile centres).
export function smoothGround(view, seed, type, built) {
  const grid = globeGrid();
  const { heightAt, painter, tileTop } = globeTerrain(view.g, seed, built);
  const heights = grid.spots.map(({ x, y }) => heightAt(x, y));
  const palette = new Map(); // colour text → [r, g, b], linear
  const rgb = (c) => palette.get(c) ?? palette.set(c, vivid(c).toArray()).get(c);

  const colourAt = painter(type.colours, rgb);

  const colours = new Float32Array(heights.length * 3);
  grid.spots.forEach(({ x, y }, i) => colours.set(colourAt(x, y, heights[i]), i * 3));

  const land = surface(grid, heights, toonMaterial(type.air, { vertexColors: true }));
  land.geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const group = new THREE.Group();
  group.add(touchSurface(heightAt), land, outlineOf(land, OUTLINE_WIDTH));
  if (view.g.some((cell) => cell.n === NAMES.ocean)) {
    const water = waterMaterial(
      type.air,
      vivid(type.colours[NAMES.ocean][0]),
      type.liquid === 'lava' ? LAVA_EDGE : WATER_EDGE,
    );
    const level = heights.map(() => SEA_LEVEL);
    const sea = surface(grid, level, water);
    sea.geometry.setAttribute('bed', new THREE.BufferAttribute(Float32Array.from(heights), 1));
    group.add(sea);
  }
  return {
    group,
    topOf: (x, y) => layerRadius(tileTop(x, y)),
    groundAt: (x, y) => layerRadius(heightAt(x, y)),
  };
}
