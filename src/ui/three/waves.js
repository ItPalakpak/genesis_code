// The waves of a street's sea on the graphics card, for toon.js seaMaterial: game/waves.js's sums written as shader code from the
// same numbers. The meshes never change. `waveHeight` gives the same height here, for what floats.
import * as THREE from 'three';
import { CREST, LOOP, SHORE, SWELLS, WAVE_MAX, waveIn, wavePace } from '../../game/waves.js';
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
const ATTRIBUTES = `attribute vec4 coast;
attribute vec4 open;
attribute vec2 inTile;
varying vec4 vSea; // the scene's place, tiles to land, how open
`;
const PLACE = `vec2 place = (modelMatrix * vec4(position, 1.0)).xz;
  vec4 share = vec4((1.0 - inTile.x) * (1.0 - inTile.y), inTile.x * (1.0 - inTile.y), (1.0 - inTile.x) * inTile.y, inTile.x * inTile.y);
  vSea = vec4(place, dot(share, coast) * ${f(SHORE.reach)}, dot(share, open));`;
const GRAIN = `float grainCorner(vec2 p) {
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
// The white line of a breaking wave: 1 where its crest is, less behind it, nothing further out or in a port.
float breaker(vec2 at, float land, float sheltered) {
  float since = fract((shorePhase(at, land) - ${f(CREST)}) / ${f(TURN)}); // of a wave, since the last crest went by
  float breaks = smoothstep(0.25, 0.7, land) * smoothstep(3.1, 1.9, land) * smoothstep(0.4, 0.9, sheltered);
  return smoothstep(0.0, 0.05, since) * (1.0 - since * 1.7) * breaks;
}
`;

export const WAVES = {
  uniforms: { ...waves, ...seaLevel },
  vertexDeclare: `${ATTRIBUTES}${SUMS}
float cornerHeight(vec2 at, float land, float open) {
  if (open == 0.0) return 0.0;
  float away = distance(vec3(at.x, 1.0, at.y), cameraPosition);
  vec2 edge = vec2(${f(OUTER_HALF.x)}, ${f(OUTER_HALF.z)}) - abs(at);
  float stands = smoothstep(${f(LIE_DOWN[1])}, ${f(LIE_DOWN[0])}, away) * smoothstep(0.0, ${f(RIM)}, min(edge.x, edge.y));
  return stands > 0.0 ? stands * waveAt(at, land * ${f(SHORE.reach)}, open) : 0.0;
}
`,
  // Leaves the height in `wave`: the four corners' heights blended, as waveIn does, so no cracks open.
  vertex: `${PLACE}
  vec2 corner = floor(place - inTile + 0.5);
  float wave = dot(share, vec4(
    cornerHeight(corner, coast.x, open.x),
    cornerHeight(corner + vec2(1.0, 0.0), coast.y, open.y),
    cornerHeight(corner + vec2(0.0, 1.0), coast.z, open.z),
    cornerHeight(corner + vec2(1.0, 1.0), coast.w, open.w)));`,
  fragmentDeclare: `varying vec4 vSea;
${SUMS}
${GRAIN}`,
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
  float line = breaker(at, land, sheltered);
  float cap = smoothstep(0.6, 1.0, height) * smoothstep(3.0, 5.0, land) * 0.55;
  float foamy = max(line, cap);
  float white = smoothstep(torn - 0.05, torn + 0.05, foamy) * step(0.01, foamy);
  diffuseColor.rgb = mix(diffuseColor.rgb, uFoam, 0.85 * white * (1.0 - smoothstep(0.8, 2.5, dot_)));`,
};

// The block style's sea (blockSea.js): no rolling, only the tide, fading out before the edge of the drawn land, past which the
// sea stands still. The ripples are those of the water tile's own picture (game/pixelPatterns.js water), drifting; foam comes in
// squares of FOAM_PX to a tile.
const PX = 64; // pixels to a tile, as the blocks' pictures have
const FOAM_PX = 16;
const DRIFT = 38; // pixels between two ripples of a row, and how many of those they drift in a LOOP
export const BLOCK_WAVES = {
  uniforms: { ...waves, ...seaLevel },
  vertexDeclare: `${ATTRIBUTES}attribute vec2 bed;
uniform float uTide;
varying vec4 vCoast; // the same all over a tile
varying vec2 vInTile;
`,
  vertex: `${PLACE}
  vCoast = coast;
  vInTile = inTile;
  vec2 edge = vec2(${f(OUTER_HALF.x)}, ${f(OUTER_HALF.z)}) - abs(place);
  transformed.y += uTide * bed.y * smoothstep(0.0, 30.0, min(edge.x, edge.y));`,
  fragmentDeclare: `uniform vec3 uFoam;
varying vec4 vSea;
varying vec4 vCoast;
varying vec2 vInTile;
${SUMS}${GRAIN}`,
  fragment: `float dot_ = max(length(dFdx(vSea.xy)), length(dFdy(vSea.xy)));
  vec2 px = floor(vSea.xy * ${f(PX)});
  float down = mod(px.y, 12.0) - 4.0;
  float row = floor(px.y / 12.0);
  float along = mod(px.x + floor(${f(DRIFT)} * grainCorner(vec2(row, 7.0))) + floor(uTime * ${f((DRIFT * DRIFT) / LOOP)}) * (mod(row, 2.0) * 2.0 - 1.0), ${f(DRIFT)});
  float crest = down == 0.0 ? step(along, 3.5) : down == 1.0 ? step(3.5, along) * step(along, 9.5) : 0.0;
  float trough = down == 2.0 ? step(9.5, along) * step(along, 11.5) : 0.0;
  float speck = grainCorner(px) < 0.2 ? grainCorner(px + 31.0) * 0.28 - 0.17 : 0.0;
  diffuseColor.rgb *= 1.0 + (0.8 * crest - 0.3 * trough + speck) * (1.0 - smoothstep(0.03, 0.12, dot_));

  vec2 at = (floor(vSea.xy * ${f(FOAM_PX)}) + 0.5) / ${f(FOAM_PX)};
  vec2 part = (floor(clamp(vInTile, 0.0, 0.999) * ${f(FOAM_PX)}) + 0.5) / ${f(FOAM_PX)};
  vec2 far = mix(vCoast.xz, vCoast.yw, part.x);
  float land = mix(far.x, far.y, part.y) * ${f(SHORE.reach)}; // blended here, as the tile's two triangles would show
  float washed = 0.13 + 0.09 * sin(shorePhase(at, 0.0)); // the edge of the land, washed by every wave
  float rim = step(0.001, land) * step(land, washed) * step(0.4, vSea.w);
  float foamy = max(rim, step(0.02 + 0.65 * grain(at * 2.6) + 0.35 * grain(at * 7.1), breaker(at, land, vSea.w)));
  diffuseColor.rgb = mix(diffuseColor.rgb, uFoam, 0.85 * foamy * (1.0 - smoothstep(0.8, 2.5, dot_)));`,
};
