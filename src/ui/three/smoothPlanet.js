// The planet's land and sea in the smooth style: two curved surfaces (game/globeTerrain.js) instead of block columns.
// The sea is its own even surface, paler over the shallows. Clicks go to a third, coarse and never drawn.
import * as THREE from 'three';
import { W, NAMES } from '../../game/world.js';
import { globeUp } from '../../game/space.js';
import { SEA_LEVEL, globeGrid, globeTerrain, globeTile, layerRadius } from '../../game/globeTerrain.js';

const SHALLOWS = 0.45; // how much of the shore's colour shows through the water right at the coast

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

// A surface to look at. `colourAt(i)`: the colour of a corner, [r, g, b].
function surface(grid, heights, colourAt, material) {
  const geometry = globeGeometry(grid, heights);
  const colours = new Float32Array(heights.length * 3);
  for (let i = 0; i < heights.length; i++) colours.set(colourAt(i), i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.raycast = () => {}; // touchSurface takes the clicks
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
// and `topOf(x, y)`, how far from the globe's centre things on a tile stand.
export function smoothGround(view, seed, type, built) {
  const grid = globeGrid();
  const { heightAt, painter, tileTop } = globeTerrain(view.g, seed, built);
  const heights = grid.spots.map(({ x, y }) => heightAt(x, y));
  const palette = new Map(); // colour text → [r, g, b], linear
  const rgb = (c) => palette.get(c) ?? palette.set(c, new THREE.Color(c).toArray()).get(c);

  const colourAt = painter(type.colours, rgb);

  const group = new THREE.Group();
  group.add(
    touchSurface(heightAt),
    surface(
      grid,
      heights,
      (i) => colourAt(grid.spots[i].x, grid.spots[i].y, heights[i]),
      new THREE.MeshLambertMaterial({ vertexColors: true }),
    ),
  );
  if (view.g.some((cell) => cell.n === NAMES.ocean)) {
    const [water, shore] = [rgb(type.colours[NAMES.ocean][0]), rgb(type.colours[NAMES.sand][0])];
    group.add(
      surface(
        grid,
        heights.map(() => SEA_LEVEL),
        (i) => {
          const shallow = SHALLOWS * Math.max(0, Math.min(1, heights[i])) ** 2;
          return water.map((v, j) => v + (shore[j] - v) * shallow);
        },
        new THREE.MeshLambertMaterial({ vertexColors: true }),
      ),
    );
  }
  return { group, topOf: (x, y) => layerRadius(tileTop(x, y)) };
}
