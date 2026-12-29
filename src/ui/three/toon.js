// The smooth style's look: light in three flat bands, a rim of air light round the edges, a thin dark outline and
// brighter, cleaner colours than the pixel art's.
import * as THREE from 'three';
import { seaLevel } from './tide.js';
import { WAVES } from './waves.js';
import { windowLight } from './windows.js';

const BANDS = [0.38, 0.72, 1]; // how bright shade, half light and full light are
const BAND_EDGES = [0.42, 0.68]; // where they meet, from 0 (facing away from the sun) to 1 (facing it)
const EDGE_SOFT = 0.02; // a hard edge would shimmer
const RAMP = 256;
const RIM = 0.38;
const SHALLOWS = 0.13; // how much lighter they are than the deep water
export const OUTLINE = 0x1a1a2e; // near-black with some blue, softer than ink
const VIVID = { saturation: 1.15, lightness: 1.18 };

let ramp = null; // made once and kept, like the block textures

function lightRamp() {
  if (ramp) return ramp;
  const data = Uint8Array.from({ length: RAMP }, (_, i) => {
    const at = i / (RAMP - 1);
    const rise = BAND_EDGES.map((e) => THREE.MathUtils.smoothstep(at, e - EDGE_SOFT, e + EDGE_SOFT));
    return 255 * (BANDS[0] + (BANDS[1] - BANDS[0]) * rise[0] + (BANDS[2] - BANDS[1]) * rise[1]);
  });
  ramp = new THREE.DataTexture(data, RAMP, 1, THREE.RedFormat);
  ramp.magFilter = ramp.minFilter = THREE.LinearFilter;
  ramp.needsUpdate = true;
  return ramp;
}

// A map colour made fit for the smooth style.
export function vivid(c) {
  const colour = new THREE.Color(c);
  const { h, s, l } = colour.getHSL({});
  return colour.setHSL(h, Math.min(1, s * VIVID.saturation), Math.min(0.96, l * VIVID.lightness));
}

// The same for a street's ground. Level snow and ice in full sun would burn out to one white sheet, so they stay a little
// darker, and their shades show.
const PALEST = 0.86;
export function groundTone(c) {
  const colour = vivid(c);
  const { h, s, l } = colour.getHSL({});
  return l > PALEST ? colour.setHSL(h, s, PALEST) : colour;
}

// Flat light in bands; `settings` are MeshToonMaterial's own.
export const toon = (settings) => new THREE.MeshToonMaterial({ gradientMap: lightRamp(), ...settings });

// For shapes centred on a globe. The rim follows the globe's own roundness, not each slope, so it stays one clean arc.
// `air`: its colour, or null for no rim (a street's ground). `settings`: MeshToonMaterial's own. `paint` (optional): shader code that changes `diffuseColor`
// before the light falls on it, with the `uniforms` and `declare`d names it needs.
export function toonMaterial(air, settings, paint = null) {
  const material = toon(settings);
  const rim = { value: new THREE.Color(air ?? 0).multiplyScalar(RIM) };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uRim: rim }, paint?.uniforms);
    shader.vertexShader =
      `varying vec3 vUp;\n${paint?.vertexDeclare ?? ''}` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  vUp = normalMatrix * normalize(position);
  ${paint?.vertex ?? ''}`,
      );
    shader.fragmentShader =
      `uniform vec3 uRim;\nvarying vec3 vUp;\n${paint?.fragmentDeclare ?? ''}` +
      shader.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>\n  ${paint?.fragment ?? ''}`)
        .replace(
          '#include <opaque_fragment>',
          `float rimEdge = 1.0 - clamp(dot(normalize(vUp), normalize(vViewPosition)), 0.0, 1.0);
  outgoingLight += uRim * smoothstep(0.62, 1.0, rimEdge);
  #include <opaque_fragment>`,
        );
  };
  if (paint) material.customProgramCacheKey = () => paint.name; // or three.js reuses the unpainted shader
  return material;
}

// The line where water meets the land and the shallows' hue: water turns greener, lava glows yellower.
export const WATER_EDGE = { foam: '#ffffff', turn: -0.03 };
export const LAVA_EDGE = { foam: '#ffd24a', turn: 0.04 };
export const ICE_EDGE = { foam: '#ffffff', turn: 0 }; // snow along a frozen sea

// A street's natural ground, in its corners' colours; their fourth number is how much of the tide is felt there (0 to 1). Sand the
// sea has just left is darker.
export const groundMaterial = () =>
  toonMaterial(
    null,
    { vertexColors: true },
    {
      name: 'ground',
      uniforms: { uWet: seaLevel.uWet },
      vertexDeclare: 'varying float vHigh;\n',
      vertex: 'vHigh = position.y;',
      fragmentDeclare: 'uniform float uWet;\nvarying float vHigh;\n',
      fragment: `diffuseColor.a = opacity; // not the corners' fourth number
  diffuseColor.rgb *= 1.0 - 0.32 * vColor.a * smoothstep(-0.03, 0.03, uWet - vHigh);`,
    },
  );

// Water in three flat colours: deep, paler shallows where the seabed is high, and a line of `foam` that follows the tide
// along the land. `turn`: how far round the colour wheel the shallows go.
// The `bed` attribute: how high the seabed reaches (in layers, the water's middle level being 1) and how much of the tide
// is felt (0 to 1; planets leave it out: none).
export const waterMaterial = (air, deep, edge) => liquid(air, deep, edge);
// The same with waves (waves.js), whose attributes the mesh needs too.
export const seaMaterial = (air, deep, edge) => liquid(air, deep, edge, WAVES);

const liquid = (air, deep, { foam, turn }, waves = null) =>
  toonMaterial(
    air,
    { color: deep },
    {
      name: waves ? 'sea' : 'water',
      uniforms: {
        ...waves?.uniforms,
        uTide: seaLevel.uTide,
        uFoam: { value: new THREE.Color(foam) },
        uShallows: { value: new THREE.Color(deep).offsetHSL(turn, 0, SHALLOWS) },
      },
      vertexDeclare: `attribute vec2 bed;
uniform float uTide;
varying float vBed;
varying float vEdge;
${waves?.vertexDeclare ?? ''}`,
      vertex: `${waves?.vertex ?? 'float wave = 0.0;'}
  float level = uTide * bed.y + wave;
  transformed.y += level;
  vBed = bed.x;
  vEdge = bed.x - level;`,
      fragmentDeclare: `uniform vec3 uFoam;
uniform vec3 uShallows;
varying float vBed;
varying float vEdge;
${waves?.fragmentDeclare ?? ''}`,
      fragment: `float bedSoft = fwidth(vBed) + 0.01;
  diffuseColor.rgb = mix(diffuseColor.rgb, uShallows, smoothstep(-bedSoft, bedSoft, vBed + 0.3));
  ${waves?.fragment ?? ''}
  diffuseColor.rgb = mix(diffuseColor.rgb, uFoam, 0.85 * smoothstep(-bedSoft, bedSoft, vEdge - 0.72));`,
    },
  );

// What outlines are drawn with: the inside of a shape, unlit, but darker by night, or it would stand out from the shadows.
// `vertex`: shader code that makes the shape bigger; `name` tells one such code from another.
export function lineMaterial(vertex, name, uniforms = {}) {
  const material = new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { uDark: windowLight.uDark });
    shader.vertexShader = 'uniform float uWidth;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n  ${vertex}`); // prettier-ignore
    shader.fragmentShader =
      'uniform float uDark;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n  diffuseColor.rgb *= 1.0 - 0.8 * uDark;',
      );
  };
  material.customProgramCacheKey = () => 'line ' + name;
  return material;
}

// The dark line round a shape (or round each of an InstancedMesh's): the same shape a little fatter, seen from the
// inside only. Add it beside the mesh. `width` is in the shape's own units, or, with `even`, in world units: every
// instance's line is equally thin, however big it is.
export function outlineOf(mesh, width, even = false) {
  const material = lineMaterial(
    `transformed += normalize(normal) * uWidth${even ? ' / length(instanceMatrix[1].xyz)' : ''};`,
    even ? 'even' : 'plain',
    { uWidth: { value: width } },
  );
  let line;
  if (mesh.isInstancedMesh) {
    line = new THREE.InstancedMesh(mesh.geometry, material, mesh.count);
    line.instanceMatrix = mesh.instanceMatrix;
  } else line = new THREE.Mesh(mesh.geometry, material);
  line.raycast = () => {};
  line.userData.outline = true; // the underground view hides these
  return line;
}
