// What people built, in the smooth planet style: straight-edged boxes and machines in clean flat colours with a thin
// outline, where the block style has pixel textures. Towers get strips of windows.
import * as THREE from 'three';
import { NAMES } from '../../game/world.js';
import { OUTLINE, outlineOf, toon, vivid } from './toon.js';

const LINE = 0.012; // outline width, world units
const STOREY = 0.17; // world units from one strip of windows to the next
const GLASS = '#c4e6f5';
const ROOF_LIGHT = 0.3; // how much paler a roof is than its walls

// Towers: window strips on the sides, a pale roof. Worked out from each box's real size, so strips are the same on
// every tower however tall it is stretched.
function towerMaterial() {
  const material = toon();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGlass = { value: new THREE.Color(GLASS) };
    shader.vertexShader =
      'varying vec3 vSize;\nvarying vec3 vSpot;\nvarying vec3 vFace;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vSpot = position;
  vFace = abs(normal);`,
      );
    shader.fragmentShader =
      'uniform vec3 uGlass;\nvarying vec3 vSize;\nvarying vec3 vSpot;\nvarying vec3 vFace;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  float roof = step(0.5, vFace.y);
  float storeys = max(1.0, floor(vSize.y / ${STOREY}));
  float level = (vSpot.y + 0.5) * storeys;
  float up = abs(fract(level) - 0.5), upSoft = fwidth(level);
  float across = abs(vFace.x > 0.5 ? vSpot.z : vSpot.x), acrossSoft = fwidth(across);
  float pane = (1.0 - smoothstep(0.2 - upSoft, 0.2 + upSoft, up)) *
    (1.0 - smoothstep(0.36 - acrossSoft, 0.36 + acrossSoft, across));
  pane *= 1.0 - smoothstep(0.5, 1.0, upSoft); // far away the strips blur into the wall instead of flickering
  diffuseColor.rgb = mix(diffuseColor.rgb, uGlass, pane * (1.0 - roof));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), roof * ${ROOF_LIGHT});`,
      );
  };
  material.customProgramCacheKey = () => 'tower';
  return material;
}

// Collects boxes like blocks.js blockSet, and can stand in for it: textures and variants make no difference here.
export function toonBoxes() {
  const kinds = { tower: [], plain: [] };
  return {
    add(name, colour, _variant, matrix, tile) {
      kinds[name === NAMES.bld ? 'tower' : 'plain'].push({ colour, matrix: matrix.clone(), tile });
    },
    build() {
      const group = new THREE.Group();
      const box = new THREE.BoxGeometry(1, 1, 1);
      const size = new THREE.Vector3();
      for (const [kind, list] of Object.entries(kinds)) {
        if (!list.length) continue;
        const mesh = new THREE.InstancedMesh(box, kind === 'tower' ? towerMaterial() : toon(), list.length);
        // the outline: a slightly bigger box, seen from the inside, so its corners meet
        const line = new THREE.InstancedMesh(box, lineMaterial(), list.length);
        list.forEach(({ colour, matrix }, i) => {
          mesh.setMatrixAt(i, matrix);
          mesh.setColorAt(i, vivid(colour));
          size.setFromMatrixScale(matrix);
          size.set(1 + (2 * LINE) / size.x, 1 + (2 * LINE) / size.y, 1 + (2 * LINE) / size.z);
          line.setMatrixAt(i, matrix.scale(size));
        });
        mesh.userData.pick = (hit) => list[hit.instanceId].tile;
        line.raycast = () => {};
        group.add(mesh, line);
      }
      return group;
    },
  };
}

const lineMaterial = () => new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide });

function boxLine({ geometry }) {
  const { width, height, depth } = geometry.parameters;
  const bigger = new THREE.BoxGeometry(width + 2 * LINE, height + 2 * LINE, depth + 2 * LINE);
  return new THREE.Mesh(bigger, lineMaterial());
}

// Turns every lit part of a finished model to flat light and outlines it. Glowing parts stay as they are.
export function inToon(model) {
  const lit = [];
  model.traverse((o) => o.isMesh && o.material.isMeshLambertMaterial && lit.push(o));
  for (const part of lit) {
    const { color } = part.material;
    part.material.dispose();
    part.material = toon({ color: vivid(color) });
    part.add(part.geometry.type === 'BoxGeometry' ? boxLine(part) : outlineOf(part, LINE));
  }
  return model;
}
