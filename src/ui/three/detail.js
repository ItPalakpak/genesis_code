// Close-up detail for the smooth style on streets (Rex, 2027-01-02: "enhance everything", anime-like yet realistic):
// grain and cracks in the asphalt, joints between paving slabs, patches in the grass, bark and leaf clusters on trees,
// crops darker at the foot, a shine ring on hair, seams on clothes. All of it is worked out in the shaders, from where a
// point is, so it costs no shapes, textures or draws; and all of it fades out where a pixel covers more than the detail
// does, so far away the colours stay as they were and nothing flickers.
import * as THREE from 'three';
import { NAMES, P } from '../../game/world.js';
import { KERB_COLOUR } from '../../game/roads.js';
import { toon } from './toon.js';

// Shared shader functions: a hash and smooth value noise in two and three dimensions, and the fade.
export const NOISE = `
float dHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float dHash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float dNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(dHash(i), dHash(i + vec2(1.0, 0.0)), f.x), mix(dHash(i + vec2(0.0, 1.0)), dHash(i + 1.0), f.x), f.y);
}
float dNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(dHash3(i), dHash3(i + vec3(1, 0, 0)), f.x), mix(dHash3(i + vec3(0, 1, 0)), dHash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(dHash3(i + vec3(0, 0, 1)), dHash3(i + vec3(1, 0, 1)), f.x), mix(dHash3(i + vec3(0, 1, 1)), dHash3(i + 1.0), f.x), f.y),
    f.z);
}
// 1 where a pattern of period \`size\` (in the units of \`at\`) is several pixels wide, 0 where it would be less than one.
float dSeen(float at, float size) { return 1.0 - smoothstep(0.25, 0.7, fwidth(at) / size); }
`;

// What each drawn corner hands on: where it is in the world and in its own shape, how far its face looks up, and for
// an instance, its size (of a unit box) and its place.
const VARYINGS =
  'varying vec3 vDWorld;\nvarying vec3 vDLocal;\nvarying float vDUp;\nvarying vec3 vDSize;\nvarying vec3 vDPlace;\n';
const VERTEX = `#include <begin_vertex>
  vec4 dWorld = vec4(transformed, 1.0);
  vec3 dNormal = objectNormal;
  vDSize = vec3(1.0);
  vDPlace = vec3(0.0);
  #ifdef USE_INSTANCING
    dWorld = instanceMatrix * dWorld;
    dNormal = mat3(instanceMatrix) * dNormal;
    vDSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    vDPlace = instanceMatrix[3].xyz;
  #endif
  vDWorld = (modelMatrix * dWorld).xyz;
  vDLocal = transformed;
  vDUp = normalize(mat3(modelMatrix) * dNormal).y;`;

// Adds `fragment` (shader code that changes `diffuseColor` after the colour is read) to a material's shader, under the
// cache key `name`. Shapes' own onBeforeCompile, if any, runs first.
export function withDetail(material, name, fragment, uniforms = {}) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = VARYINGS + shader.vertexShader.replace('#include <begin_vertex>', VERTEX);
    shader.fragmentShader =
      VARYINGS +
      NOISE +
      shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${fragment}`);
  };
  const key = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => `detail ${name} ${key ? key() : ''}`;
  material.userData.detail = name;
  return material;
}

// --- The ground: broad patches of lighter and darker, warmer where the sun catches them, and close by, tufts and specks.
// In the ground's own sums (toon.js groundMaterial), so it needs only the part after the colour.
export const GROUND_DETAIL = `{
  vec2 gAt = vDWorld.xz;
  float broad = dNoise(gAt * 0.33);
  float mid = dNoise(gAt * 1.9 + 7.3);
  float fine = dHash(floor(gAt * 22.0));
  float gNear = dSeen(gAt.x, 0.6);
  float gClose = dSeen(gAt.x, 0.05);
  diffuseColor.rgb *= 0.92 + 0.16 * broad;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.09, 1.06, 0.84), 0.6 * smoothstep(0.58, 0.85, broad));
  diffuseColor.rgb *= 1.0 + gNear * 0.12 * (mid - 0.5) + gClose * 0.1 * (fine - 0.5);
}`;

// --- What is paved, by its box's name and colour (joinedBoxes.js): roads and winding roads, sidewalks, plazas.
export const PLAZA_COLOUR = '#8a8a90'; // the paving under every structure (street.js)
const ROAD_NAMES = new Set([NAMES.road, 'plaza', 'asphalt']);
export const ASPHALT = 'asphalt';
export const PAVING = 'paving';
export function streetSurface(name, colour) {
  if (ROAD_NAMES.has(name) && P.road.includes(colour)) return ASPHALT;
  if ((name === 'stone' && colour === KERB_COLOUR) || (name === 'plaza' && colour === PLAZA_COLOUR))
    return PAVING;
  return null;
}

// Tops only: a box's sides are kerbs and slab edges, which stay clean.
const SURFACES = {
  // Fine grain, larger patched and worn areas, and now and then a thin dark crack.
  [ASPHALT]: `{
  vec2 rAt = vDWorld.xz;
  float top = smoothstep(0.6, 0.9, vDUp);
  float rNear = dSeen(rAt.x, 0.5) * top;
  float rClose = dSeen(rAt.x, 0.04) * top;
  float patchy = dNoise(rAt * 0.55) - 0.5;
  float worn = smoothstep(0.62, 0.8, dNoise(rAt * 2.2 + 4.1));
  float grain = dHash(floor(rAt * 28.0)) - 0.5;
  float crackLine = 1.0 - smoothstep(0.0, 0.035, abs(dNoise(rAt * 1.4 + 11.0) - 0.5));
  float crack = crackLine * smoothstep(0.68, 0.8, dNoise(rAt * 0.3 + 2.0));
  diffuseColor.rgb *= 1.0 + top * 0.1 * patchy;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.5, 0.53), rNear * 0.12 * worn);
  diffuseColor.rgb *= 1.0 + rClose * 0.16 * grain - rNear * 0.35 * crack;
}`,
  // Square slabs, 60 cm, each a shade of its own, with darker joints between them.
  [PAVING]: `{
  vec2 pAt = vDWorld.xz / 0.2;
  float top = smoothstep(0.6, 0.9, vDUp);
  float pNear = dSeen(pAt.x, 1.0) * top;
  vec2 inSlab = abs(fract(pAt) - 0.5);
  float joint = smoothstep(0.43, 0.48, max(inSlab.x, inSlab.y));
  float slab = dHash(floor(pAt)) - 0.5;
  diffuseColor.rgb *= 1.0 + pNear * (0.09 * slab - 0.2 * joint);
  diffuseColor.rgb *= 1.0 + top * 0.06 * (dNoise(vDWorld.xz * 0.8) - 0.5);
}`,
};
export const surfaceMaterial = (kind) => withDetail(toon(), kind, SURFACES[kind]);

// --- Walls of plain structures (smoothBuildings.js): darker at their foot, a darker plinth and a pale cornice, grain in
// the render; their roofs gravel inside a pale parapet. `tiles`: rows of roof tiles all over instead (rooftile parts).
const WALL = `{
  vec3 size = vDSize, spot = vDLocal; // a unit box, stretched by its instance
  float isRoof = smoothstep(0.6, 0.9, vDUp);
  float wall = 1.0 - isRoof;
  float fromFoot = (spot.y + 0.5) * size.y, fromTop = (0.5 - spot.y) * size.y;
  float footSoft = fwidth(fromFoot) + 0.002;
  diffuseColor.rgb *= 1.0 - wall * 0.16 * (1.0 - smoothstep(0.0, 0.25, fromFoot));
  diffuseColor.rgb *= 1.0 - wall * 0.14 * (1.0 - smoothstep(0.05 - footSoft, 0.05 + footSoft, fromFoot)) * step(0.3, size.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), wall * 0.22 * (1.0 - smoothstep(0.03 - footSoft, 0.03 + footSoft, fromTop)) * step(0.3, size.y));
  vec2 toEdges = (0.5 - abs(spot.xz)) * size.xz;
  float toEdge = min(toEdges.x, toEdges.y), edgeSoft = fwidth(toEdge) + 0.002;
  float parapet = isRoof * (1.0 - smoothstep(0.03 - edgeSoft, 0.03 + edgeSoft, toEdge)) * step(0.15, min(size.x, size.z));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.3 * parapet);
  diffuseColor.rgb *= 1.0 - isRoof * (1.0 - parapet) * 0.12 * (1.0 - smoothstep(0.03, 0.1, toEdge));
  float grain = dHash3(floor(vDWorld * 45.0)) - 0.5;
  diffuseColor.rgb *= 1.0 + dSeen(vDWorld.x + vDWorld.z, 0.03) * (0.07 + 0.05 * isRoof) * grain;
  #ifdef ROOF_TILES
    float course = (vDWorld.y + (isRoof > 0.5 ? vDWorld.z : 0.0)) / 0.045;
    float row = fract(course);
    diffuseColor.rgb *= 1.0 - dSeen(course, 1.0) * 0.18 * smoothstep(0.7, 1.0, row);
    diffuseColor.rgb *= 1.0 + 0.08 * (dHash(vec2(floor(course), floor((vDWorld.x + vDWorld.z) / 0.06))) - 0.5) * dSeen(course, 1.0);
  #endif
}`;
export function wallMaterial({ tiles = false } = {}) {
  const material = withDetail(toon(), tiles ? 'tiles' : 'wall', WALL);
  if (tiles) material.defines = { ROOF_TILES: '' };
  return material;
}

// --- Plants (smoothNature.js), by part. Leaves: anime trees, a bright top and a cooler, darker underside, in clusters
// that catch the light. Bark: streaks up the trunk, darker at the foot. Petals: paler at their edge.
const FOLIAGE = `{
  float up = vDUp;
  diffuseColor.rgb *= 0.84 + 0.24 * smoothstep(-0.3, 0.9, up);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.9, 1.12), 0.5 * smoothstep(0.1, -0.6, up));
  float clump = dNoise3(vDLocal * 2.4);
  float lNear = dSeen(vDLocal.x, 0.3);
  diffuseColor.rgb *= 1.0 - lNear * 0.16 * smoothstep(0.42, 0.25, clump);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.14, 1.12, 0.9), lNear * smoothstep(0.66, 0.82, clump) * smoothstep(0.0, 0.6, up));
}`;
const BARK = `{
  float around = atan(vDLocal.z, vDLocal.x);
  float streak = dNoise(vec2(around * 4.0, vDLocal.y * 1.6));
  diffuseColor.rgb *= 1.0 + dSeen(around, 0.3) * 0.2 * (streak - 0.5);
  diffuseColor.rgb *= 0.78 + 0.22 * smoothstep(0.0, 1.2, vDLocal.y);
}`;
const PETAL = `{
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.18 * smoothstep(0.2, 0.9, vDUp));
}`;
const PLANT_PARTS = {
  leaf: 'foliage',
  blossom: 'foliage',
  cap: 'foliage',
  bark: 'bark',
  stalk: 'bark',
  stem: 'bark',
  petal: 'petal',
};
const PLANT_SHADES = { foliage: FOLIAGE, bark: BARK, petal: PETAL };
export const plantShadeOf = (part) => PLANT_PARTS[part] ?? null;
export function plantMaterial(part) {
  const shade = plantShadeOf(part);
  return shade ? withDetail(toon(), shade, PLANT_SHADES[shade]) : toon();
}

// --- Crops (smoothPark.js), in their unit box: dark and cool at the foot, bright at the tips, each plant a little
// lighter or darker than its neighbour.
const CROP = `{
  float tip = clamp(vDLocal.y, 0.0, 1.0);
  diffuseColor.rgb *= 0.72 + 0.36 * smoothstep(0.0, 1.0, tip);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.1, 1.08, 0.82), 0.4 * smoothstep(0.7, 1.0, tip));
  diffuseColor.rgb *= 0.93 + 0.14 * dHash(floor(vDPlace.xz * 3.0 + 0.5));
}`;
export const cropMaterial = () => withDetail(toon(), 'crop', CROP);

// --- People (smoothFigure.js), in figure units, each part from its joint. Hair: the shine ring round the crown that
// anime hair has, fine strands, darker towards its ends. Clothes: a collar, a seam with buttons down the front, a
// belt, a darker hem. Boots: a dark sole. Skin: a soft shade under the chin.
const figureShade = (pivotLeg, head) => ({
  hair: `{
  float around = atan(vDLocal.x, vDLocal.z);
  float ringAt = vDLocal.y - ${(head + 0.13).toFixed(3)} - 0.012 * sin(around * 7.0);
  float ring = (1.0 - smoothstep(0.012, 0.026, abs(ringAt))) * smoothstep(-0.2, 0.4, cos(around));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.42 * ring);
  diffuseColor.rgb *= 1.0 + 0.09 * (dNoise(vec2(around * 14.0, vDLocal.y * 3.0)) - 0.5);
  diffuseColor.rgb *= 0.82 + 0.18 * smoothstep(${(head - 0.3).toFixed(3)}, ${(head + 0.1).toFixed(3)}, vDLocal.y);
}`,
  cloth: `{
  float front = smoothstep(0.0, 0.05, vDLocal.z) * step(0.45, vDLocal.y);
  float seam = front * (1.0 - smoothstep(0.004, 0.009, abs(vDLocal.x)));
  float button = front * (1.0 - smoothstep(0.009, 0.014, length(vec2(vDLocal.x, fract(vDLocal.y / 0.11) * 0.11 - 0.055))));
  float belt = step(0.45, vDLocal.y) * (1.0 - smoothstep(0.03, 0.036, abs(vDLocal.y - 0.53)));
  float collar = smoothstep(1.03, 1.05, vDLocal.y);
  diffuseColor.rgb *= 1.0 - 0.25 * seam - 0.55 * belt;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.92, 0.85), 0.75 * button * step(0.6, vDLocal.y) * step(vDLocal.y, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.28 * collar);
  diffuseColor.rgb *= 0.9 + 0.1 * smoothstep(0.5, 0.8, vDLocal.y + step(vDLocal.y, 0.45));
}`,
  pants: `{
  float fromFoot = vDLocal.y + ${pivotLeg.toFixed(3)};
  diffuseColor.rgb *= 0.86 + 0.14 * smoothstep(0.1, 0.4, fromFoot);
  diffuseColor.rgb *= 1.0 - 0.18 * (1.0 - smoothstep(0.004, 0.008, abs(abs(vDLocal.x) - 0.1))) * smoothstep(0.0, 0.03, vDLocal.z);
}`,
  boots: `{
  float fromFoot = vDLocal.y + ${pivotLeg.toFixed(3)};
  diffuseColor.rgb *= 1.0 - 0.55 * (1.0 - smoothstep(0.025, 0.035, fromFoot));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.25 * smoothstep(0.8, 1.0, vDUp) * step(0.04, fromFoot));
}`,
  skin: `{
  diffuseColor.rgb *= 1.0 - 0.14 * (1.0 - smoothstep(1.08, 1.16, vDLocal.y)) * step(1.0, vDLocal.y);
}`,
});
export const FIGURE_ROLES = ['hair', 'cloth', 'pants', 'boots', 'skin'];
export function figureDetail(material, role, { pivotLeg, head }) {
  const shade = figureShade(pivotLeg, head)[role];
  return shade ? withDetail(material, 'figure ' + role, shade) : material;
}

// --- Vehicles' paint (fleet.js): glossy, as anime cars are, with a pale band where the body curves over to the top and a
// darker sill along the bottom.
const PAINT = `{
  diffuseColor.rgb *= 0.84 + 0.2 * smoothstep(-0.6, 0.3, vDUp);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.3 * smoothstep(0.35, 0.55, vDUp) * (1.0 - smoothstep(0.75, 0.95, vDUp)));
}`;
export const paintMaterial = (material) => withDetail(material, 'paint', PAINT);

// Colours for the glass of windows (smoothBuilt.js): darker at its foot with a pale streak across, as drawn glass is.
export const GLASS_LOW = new THREE.Color('#5d7fa6');
