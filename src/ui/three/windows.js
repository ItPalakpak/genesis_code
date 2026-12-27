// Windows and lamps that light up after dark. Each window compares its own fixed number with the lit share, so a
// street's windows come on one by one; it is worked out in the shader, so thousands of them cost no extra meshes.
import * as THREE from 'three';
import { NAMES } from '../../game/world.js';
import { GLASS_LIT, LAMP_GLASS } from '../../game/pixelPatterns.js';
import { windowCanvas } from '../pixelArt.js';

// Shared by every lit material: how dark it is and the share of windows lit (both 0 to 1).
export const windowLight = { uDark: { value: 0 }, uLitShare: { value: 0 } };
const PANE_ROWS = { [NAMES.bld]: 1, glass: 2 }; // windows up a block's face; two across on both
const masks = new Map(); // kept across views, like the block textures

export function setWindowLight(dark, share) {
  windowLight.uDark.value = dark;
  windowLight.uLitShare.value = share;
}

function maskOf(name) {
  if (!masks.has(name)) {
    const t = new THREE.CanvasTexture(windowCanvas(name));
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    masks.set(name, t);
  }
  return masks.get(name);
}

// The numbers belong to the block's place and the way the face looks, so they are the same all over a face.
const VERTEX = `#include <begin_vertex>
  vec3 litAt = instanceMatrix[3].xyz + normal * 0.37;
  vec4 litSeed = vec4(0.0, 1.7, 3.1, 4.9) + dot(litAt, vec3(12.9898, 78.233, 37.719));
  vWindow = fract(sin(litSeed) * 4375.5453);`;
const FRAGMENT = `#include <emissivemap_fragment>
  #ifdef LAMP
    totalEmissiveRadiance *= uDark;
  #else
    vec2 paneAt = step(0.5, vEmissiveMapUv);
    float pane = paneAt.x + (PANE_ROWS > 1 ? 2.0 * paneAt.y : 0.0);
    float rank = pane < 0.5 ? vWindow.x : pane < 1.5 ? vWindow.y : pane < 2.5 ? vWindow.z : vWindow.w;
    totalEmissiveRadiance *= step(rank, uLitShare) * (0.65 + 0.35 * fract(rank * 57.0));
  #endif`;

function addLight(shader) {
  Object.assign(shader.uniforms, windowLight);
  shader.vertexShader =
    'varying vec4 vWindow;\n' + shader.vertexShader.replace('#include <begin_vertex>', VERTEX);
  shader.fragmentShader =
    'varying vec4 vWindow;\nuniform float uDark;\nuniform float uLitShare;\n' +
    shader.fragmentShader.replace('#include <emissivemap_fragment>', FRAGMENT);
}

// Makes a block side's material light up after dark, when its kind has windows.
export function lightWindows(material, name, colour) {
  if (!PANE_ROWS[name]) return material;
  material.emissive.set(GLASS_LIT);
  material.emissiveMap = maskOf(name);
  material.defines = colour === LAMP_GLASS ? { LAMP: '' } : { PANE_ROWS: PANE_ROWS[name] };
  material.onBeforeCompile = addLight;
  return material;
}

// Makes a plain material a lamp: it glows after dark.
export function lampLight(material) {
  material.emissive.set(GLASS_LIT);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDark = windowLight.uDark;
    shader.fragmentShader =
      'uniform float uDark;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= uDark;',
      );
  };
  material.customProgramCacheKey = () => 'lamp';
  return material;
}
