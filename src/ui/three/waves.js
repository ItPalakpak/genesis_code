// The waves of a street's sea on the graphics card, for toon.js seaMaterial: game/waves.js's sums written as shader code from the
// same numbers. The meshes never change. `waveHeight` gives the same height here, for what floats.
import * as THREE from 'three';
import { LOOP, SHORE, SWELLS, WAVE_MAX, waveIn, wavePace } from '../../game/waves.js';
import { OUTER_HALF } from '../../game/viewRange.js';
import { seaLevel } from './tide.js';

// The waves lie down with distance, and before the edge of the drawn land, whose far water is a still sheet.
const LIE_DOWN = [70, 130]; // tiles from the camera
const RIM = 12; // tiles
const waves = { uTime: { value: 0 }, uHigh: { value: 1 } };
const seenFrom = new THREE.Vector3();

// `seconds` on the street's clock; `liquid`: lava rolls slowly; `camera`: where it is.
export function setWaves(seconds, liquid, camera) {
  const { speed, high } = wavePace(liquid);
  waves.uTime.value = (seconds * speed) % LOOP;
  waves.uHigh.value = high;
  if (camera) seenFrom.copy(camera);
}

const { smoothstep } = THREE.MathUtils;
// How high the waves stand at (x, z) of the scene, as drawn. `corners`, `isSquare`: see waveIn (game/waves.js).
export function waveHeight(x, z, corners, isSquare) {
  const away = Math.hypot(x - seenFrom.x, 1 - seenFrom.y, z - seenFrom.z);
  const edge = Math.min(OUTER_HALF.x - Math.abs(x), OUTER_HALF.z - Math.abs(z));
  const stands = (1 - smoothstep(away, ...LIE_DOWN)) * smoothstep(edge, 0, RIM) * waves.uHigh.value;
  if (!stands) return 0;
  const [i, j] = [Math.floor(x), Math.floor(z)];
  return stands * waveIn(i, j, x - i, z - j, corners, waves.uTime.value, isSquare);
}

const UP = new THREE.Vector3(0, 1, 0);
// Which way is up on a deck that lies as rideOn (game/waves.js) says.
export const deckUp = ({ east, south }) =>
  east || south ? new THREE.Vector3(-east, 1, -south).normalize() : UP;

const f = (n) => n.toFixed(5);
const TURN = Math.PI * 2;
const wave = ({ long, high, toward, beats }) => {
  const angle = (toward * Math.PI) / 180;
  const [kx, ky] = [Math.cos(angle), Math.sin(angle)].map((side) => (TURN * side) / long);
  return `${f(high)} * sin(${f(kx)} * at.x + ${f(ky)} * at.y - ${f((TURN * beats) / LOOP)} * uTime)`;
};

// waveAt of game/waves.js. `at`: the scene's tiles from its middle; `land`: tiles to the nearest land.
const SUMS = `
uniform float uTime;
uniform float uHigh;
float swellAt(vec2 at) {
  return ${SWELLS.map(wave).join('\n    + ')};
}
float shorePhase(vec2 at, float land) {
  return ${f(TURN / SHORE.long)} * land + ${f((TURN * SHORE.beats) / LOOP)} * uTime
    + 1.3 * sin(at.x * 0.21 + at.y * 0.13) + 0.9 * sin(at.y * 0.27 - at.x * 0.11);
}
float waveAt(vec2 at, float land, float open) {
  float phase = shorePhase(at, land);
  float breaker = mix(${f(SHORE.runUp)}, ${f(SHORE.peak)}, smoothstep(0.0, ${f(SHORE.turned)}, land))
    * sin(phase + ${f(SHORE.lean)} * sin(phase));
  return open * uHigh * mix(breaker, swellAt(at), smoothstep(${f(SHORE.turned)}, ${f(SHORE.reach)}, land));
}
`;

// Attributes, all bytes standing for 0 to 1: `coast` (tiles to land over SHORE.reach) and `open` at the four corners of the
// vertex's tile, and where `inTile` it is.
export const WAVES = {
  uniforms: { ...waves, ...seaLevel },
  vertexDeclare: `attribute vec4 coast;
attribute vec4 open;
attribute vec2 inTile;
varying vec4 vSea; // the scene's place, tiles to land, how open
${SUMS}
float cornerHeight(vec2 at, float land, float open) {
  if (open == 0.0) return 0.0;
  float away = distance(vec3(at.x, 1.0, at.y), cameraPosition);
  vec2 edge = vec2(${f(OUTER_HALF.x)}, ${f(OUTER_HALF.z)}) - abs(at);
  float stands = smoothstep(${f(LIE_DOWN[1])}, ${f(LIE_DOWN[0])}, away) * smoothstep(0.0, ${f(RIM)}, min(edge.x, edge.y));
  return stands > 0.0 ? stands * waveAt(at, land * ${f(SHORE.reach)}, open) : 0.0;
}
`,
  // Leaves the height in `wave`: the four corners' heights blended, as waveIn does, so no cracks open.
  vertex: `vec2 place = (modelMatrix * vec4(position, 1.0)).xz;
  vec2 corner = floor(place - inTile + 0.5);
  vec4 share = vec4((1.0 - inTile.x) * (1.0 - inTile.y), inTile.x * (1.0 - inTile.y), (1.0 - inTile.x) * inTile.y, inTile.x * inTile.y);
  float wave = dot(share, vec4(
    cornerHeight(corner, coast.x, open.x),
    cornerHeight(corner + vec2(1.0, 0.0), coast.y, open.y),
    cornerHeight(corner + vec2(0.0, 1.0), coast.z, open.z),
    cornerHeight(corner + vec2(1.0, 1.0), coast.w, open.w)));
  vSea = vec4(place, dot(share, coast) * ${f(SHORE.reach)}, dot(share, open));`,
  fragmentDeclare: `varying vec4 vSea;
${SUMS}
float grainCorner(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float grain(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(grainCorner(i), grainCorner(i + vec2(1.0, 0.0)), f.x),
    mix(grainCorner(i + vec2(0.0, 1.0)), grainCorner(i + vec2(1.0, 1.0)), f.x), f.y);
}
`,
  // Flat bands for crests and troughs, thin glints on the ripples, and foam: lines where waves break, torn open behind them, and
  // caps on the highest swells. All of it goes before it gets finer than the screen's dots. Needs `uFoam`.
  fragment: `vec2 at = vSea.xy;
  float land = vSea.z, sheltered = vSea.w;
  float dot_ = max(length(dFdx(at)), length(dFdy(at)));
  float height = waveAt(at, land, sheltered) / ${f(WAVE_MAX)};
  float soft = 0.04 + dot_ * 0.12;
  float bands = smoothstep(0.22 - soft, 0.22 + soft, height) - smoothstep(-0.25 + soft, -0.25 - soft, height);
  diffuseColor.rgb *= 1.0 + 0.16 * bands * (1.0 - smoothstep(1.2, 3.5, dot_));

  vec2 bent = at + vec2(1.4, 0.9) * (grain(at.yx * 0.7) - 0.5) + 0.2 * vec2(sin(at.y * 1.7 + uTime * ${f((TURN * 60) / LOOP)}), sin(at.x * 1.3 - uTime * ${f((TURN * 48) / LOOP)}));
  float ripple = 1.0 - abs(sin(bent.x * 1.9 + bent.y * 0.8 - uTime * ${f((TURN * 30) / LOOP)}));
  float patchy = smoothstep(0.5, 0.75, grain(at * vec2(0.55, 0.9) + 17.0) + 0.12 * height);
  float glint = smoothstep(0.9 - dot_, 0.93, ripple * (0.8 + 0.2 * patchy)) * patchy * (1.0 - smoothstep(0.08, 0.3, dot_));
  diffuseColor.rgb += 0.09 * uHigh * glint;

  float torn = 0.65 * grain(at * 2.6) + 0.35 * grain(at * 7.1);
  float since = fract((shorePhase(at, land) - 1.2) / ${f(TURN)}); // of a wave, since the last crest went by
  float breaks = smoothstep(0.25, 0.7, land) * smoothstep(3.1, 1.9, land) * smoothstep(0.4, 0.9, sheltered);
  float line = smoothstep(0.0, 0.05, since) * (1.0 - since * 1.7) * breaks;
  float cap = smoothstep(0.6, 1.0, height) * smoothstep(3.0, 5.0, land) * 0.55;
  float foamy = max(line, cap);
  float white = smoothstep(torn - 0.05, torn + 0.05, foamy) * step(0.01, foamy);
  diffuseColor.rgb = mix(diffuseColor.rgb, uFoam, 0.85 * white * (1.0 - smoothstep(0.8, 2.5, dot_)));`,
};
