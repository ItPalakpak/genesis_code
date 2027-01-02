// What people built, in the smooth planet style: straight-edged boxes and machines in clean flat colours with a thin
// outline, where the block style has pixel textures. Towers get strips of windows.
import * as THREE from 'three';
import { NAMES } from '../../game/world.js';
import { GLASS_LIT, LAMP_GLASS } from '../../game/pixelPatterns.js';
import { lampLight, windowLight } from './windows.js';
import { lineMaterial, outlineOf, toon, vivid } from './toon.js';
import { GLASS_LOW, NOISE, surfaceMaterial, wallMaterial } from './detail.js';

const LINE = 0.012; // outline width, world units
const STOREY = 0.17; // world units from one strip of windows to the next
const GLASS = '#c4e6f5';
const ROOF_LIGHT = 0.3; // how much paler a roof is than its walls

// Towers: window strips on the sides, a pale roof. Worked out from each box's real size, so strips are the same on
// every tower however tall it is stretched. `storey`: world units from one strip to the next. With `lit`, strips are cut
// into windows that light up after dark one by one, as the block ones do (windows.js). With `pane` (a window's width, world
// units) bars part them, and boxes too small for a window get none; `tall`: a window's share of its storey.
const LIT_WINDOWS = `
  vec3 windowAt = vec3(floor(along), floor(level), dot(vFace, vec3(1.0, 2.0, 3.0))) + vPlace;
  float rank = fract(sin(dot(windowAt, vec3(12.9898, 78.233, 37.719))) * 4375.5453);
  totalEmissiveRadiance += uLit * pane * (1.0 - roof) * uDark * step(rank, uLitShare) * (0.65 + 0.35 * fract(rank * 57.0));`;
const STRIP = `
  float along = ((vFace.x > 0.5 ? vSpot.z : vSpot.x) + 0.5) * max(1.0, floor((vFace.x > 0.5 ? vSize.z : vSize.x) / 1.6));
  float pane = (1.0 - smoothstep(0.2 - upSoft, 0.2 + upSoft, up)) *
    (1.0 - smoothstep(0.36 - acrossSoft, 0.36 + acrossSoft, across));`;
const EDGE = 0.12; // wall left at a building's corners, world units
const BAR = 0.05; // half the wall between two windows
const panes = (pane, tall, storey) => `
  float span = (vFace.x > 0.5 ? vSize.z : vSize.x) - ${(2 * EDGE).toFixed(3)};
  float count = max(1.0, floor(span / ${pane.toFixed(3)} + 0.5));
  float along = ((vFace.x > 0.5 ? vSpot.z : vSpot.x) * (span + ${(2 * EDGE).toFixed(3)}) / span + 0.5) * count;
  float side = abs(fract(along) - 0.5), sideSoft = fwidth(along), sideEdge = 0.5 - ${BAR.toFixed(3)} * count / span;
  float halfTall = ${(tall / 2).toFixed(3)};
  #ifdef SHOPS
    float shop = step(level, 1.0) * step(1.5, storeys); // the ground floor of a building of two storeys or more
    halfTall = mix(halfTall, max(halfTall, ${SHOP_HALF.toFixed(3)}), shop);
  #endif
  float paneAcross = (1.0 - smoothstep(sideEdge - sideSoft, sideEdge + sideSoft, side)) *
    step(0.0, along) * step(along, count) * step(${(storey * 0.9).toFixed(3)}, vSize.y) * step(0.3, span);
  float pane = (1.0 - smoothstep(halfTall - upSoft, halfTall + upSoft, up)) * paneAcross;`;
// Close up on a street (`detail`): glass darker at its foot with a pale streak across, a sill under every window, the
// ground floor's bigger shop windows under a striped awning (`shops`), brick courses, a dark foot and a pale cornice.
const SHOP_HALF = 0.34; // half a shop window's height, of its storey
const AWNINGS = ['#c0392b', '#2f7a9a', '#3f8a5a', '#e0a030', '#8e44ad'];
const TOWER_DETAIL = `
  float inUp = clamp((fract(level) - 0.5) / (2.0 * halfTall) + 0.5, 0.0, 1.0);
  float streak = smoothstep(0.08, 0.0, abs(fract(along + inUp * 0.55) - 0.3));
  vec3 glassHere = mix(uGlassLow, uGlass, smoothstep(0.0, 0.9, inUp));
  #ifdef SHOPS
    glassHere = mix(glassHere, glassHere * vec3(0.55, 0.6, 0.7), shop);
  #endif
  diffuseColor.rgb = mix(diffuseColor.rgb, glassHere + 0.35 * streak * dSeen(along, 0.3), pane * (1.0 - roof));
  float below = fract(level) - (0.5 - halfTall);
  float sill = paneAcross * (1.0 - roof) * step(-0.045, below) * step(below, 0.0) * dSeen(level, 0.2);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.92, 0.88), 0.7 * sill);
  #ifdef SHOPS
    float awningAt = fract(level) - (0.5 + halfTall);
    float awning = shop * paneAcross * (1.0 - roof) * step(0.01, awningAt) * step(awningAt, 0.09);
    vec3 awningColour = uAwnings[int(mod(floor(dHash(floor(vPlace.xz)) * 5.0), 5.0))];
    awningColour = mix(awningColour, vec3(0.97, 0.95, 0.9), step(0.5, fract(along * 4.0)));
    diffuseColor.rgb = mix(diffuseColor.rgb, awningColour, awning);
  #endif
  float plain = (1.0 - pane) * (1.0 - roof) * (1.0 - sill);
  float fromFoot = (vSpot.y + 0.5) * vSize.y, fromTop = (0.5 - vSpot.y) * vSize.y, footSoft = fwidth(fromFoot) + 0.002;
  vec2 brick = vec2(((vFace.x > 0.5 ? vSpot.z * vSize.z : vSpot.x * vSize.x)) / 0.075, fromFoot / 0.028);
  brick.x += 0.5 * mod(floor(brick.y), 2.0);
  vec2 inBrick = abs(fract(brick) - 0.5);
  float mortar = smoothstep(0.38, 0.47, max(inBrick.x * 0.5, inBrick.y));
  diffuseColor.rgb *= 1.0 + plain * dSeen(brick.y, 1.0) * (0.08 * mortar + 0.08 * (dHash(floor(brick)) - 0.5));
  diffuseColor.rgb *= 1.0 - (1.0 - roof) * 0.16 * (1.0 - smoothstep(0.0, 0.25, fromFoot));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), (1.0 - roof) * 0.22 * (1.0 - smoothstep(0.03 - footSoft, 0.03 + footSoft, fromTop)));
  vec2 toEdges = (0.5 - abs(vSpot.xz)) * vSize.xz;
  float toEdge = min(toEdges.x, toEdges.y), edgeSoft = fwidth(toEdge) + 0.002;
  float parapet = roof * (1.0 - smoothstep(0.035 - edgeSoft, 0.035 + edgeSoft, toEdge));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.25 * parapet);
  diffuseColor.rgb *= 1.0 - roof * (1.0 - parapet) * (0.12 * (1.0 - smoothstep(0.035, 0.1, toEdge)) - 0.06 * (dHash(floor(vSpot.xz * vSize.xz * 30.0)) - 0.5) * dSeen(vSpot.x * vSize.x, 0.03));`;

function towerMaterial({
  storey = STOREY,
  lit = false,
  pane = 0,
  tall = 0.4,
  detail = false,
  shops = false,
} = {}) {
  const material = toon();
  if (detail) material.defines = shops ? { SHOPS: '' } : {};
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGlass = { value: new THREE.Color(GLASS) };
    if (detail)
      Object.assign(shader.uniforms, {
        uGlassLow: { value: GLASS_LOW },
        uAwnings: { value: AWNINGS.map((c) => vivid(c)) },
      });
    if (lit) Object.assign(shader.uniforms, windowLight, { uLit: { value: new THREE.Color(GLASS_LIT) } });
    shader.vertexShader =
      'varying vec3 vSize;\nvarying vec3 vSpot;\nvarying vec3 vFace;\nvarying vec3 vPlace;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vSpot = position;
  vPlace = floor(instanceMatrix[3].xyz);
  vFace = abs(normal);`,
      );
    shader.fragmentShader =
      'uniform vec3 uGlass;\nuniform vec3 uLit;\nuniform float uDark;\nuniform float uLitShare;\nvarying vec3 vPlace;\nvarying vec3 vSize;\nvarying vec3 vSpot;\nvarying vec3 vFace;\n' +
      (detail ? `uniform vec3 uGlassLow;\nuniform vec3 uAwnings[${AWNINGS.length}];\n${NOISE}` : '') +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  float roof = step(0.5, vFace.y);
  float storeys = max(1.0, floor(vSize.y / ${storey.toFixed(2)}));
  float level = (vSpot.y + 0.5) * storeys;
  float up = abs(fract(level) - 0.5), upSoft = fwidth(level);
  float across = abs(vFace.x > 0.5 ? vSpot.z : vSpot.x), acrossSoft = fwidth(across);
  ${pane ? panes(pane, tall, storey) : STRIP}
  pane *= 1.0 - smoothstep(0.5, 1.0, upSoft); // far away the strips blur into the wall instead of flickering
  ${detail && pane ? TOWER_DETAIL : 'diffuseColor.rgb = mix(diffuseColor.rgb, uGlass, pane * (1.0 - roof));'}
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), roof * ${ROOF_LIGHT});
  ${lit ? LIT_WINDOWS : ''}`,
      );
  };
  material.customProgramCacheKey = () => `tower ${storey} ${lit} ${pane} ${tall} ${detail} ${shops}`;
  return material;
}

// Collects boxes like blocks.js blockSet, and can stand in for it: textures and variants make no difference here.
// `windows(name)`: how a kind's windows look (towerMaterial's options), or null for none. `outlines`: off for things far
// away, or a test (name, matrix, size); `line`: their width. `lit`: neon, lights and lamps glow. `clear`: how solid see-through kinds are. `tile`: what a click gives, or a function of the hit; null lets clicks through.
// `surface(name, colour)`: how a paved kind looks close up (detail.js streetSurface), or null. A kind of windows with
// `wall` is a wall with no windows (detail.js wallMaterial).
const PLANET_TOWERS = {};
const planetWindows = (name) => (name === NAMES.bld ? PLANET_TOWERS : null);
export function toonBoxes({
  windows = planetWindows,
  outlines = true,
  line: width = LINE,
  lit,
  clear = {},
  surface = () => null,
} = {}) {
  const kinds = new Map(); // 'plain', 'glow', 'lamp' or a kind of windows → its boxes
  const kindOf = (name, colour) => {
    if (clear[name]) return name;
    if (lit && (name === 'glow' || name === 'light')) return 'glow';
    if (lit && colour === LAMP_GLASS) return 'lamp';
    return surface(name, colour) ?? windows(name) ?? 'plain';
  };
  const materials = {
    ...Object.fromEntries(
      Object.entries(clear).map(([name, opacity]) => [name, () => toon({ transparent: true, opacity })]),
    ),
    plain: () => toon(),
    lamp: () => lampLight(toon()),
    glow: () => new THREE.MeshBasicMaterial(), // neon: as bright by night
    asphalt: () => surfaceMaterial('asphalt'),
    paving: () => surfaceMaterial('paving'),
  };
  const materialOf = (kind) => materials[kind]?.() ?? (kind.wall ? wallMaterial(kind) : towerMaterial(kind));
  return {
    add(name, colour, _variant, matrix, tile) {
      const kind = kindOf(name, colour);
      if (!kinds.has(kind)) kinds.set(kind, []);
      kinds.get(kind).push({ name, colour, matrix: matrix.clone(), tile });
    },
    build() {
      const group = new THREE.Group();
      const box = new THREE.BoxGeometry(1, 1, 1);
      const size = new THREE.Vector3();
      const hasLine = ({ name, matrix }) => outlines(name, matrix, size.setFromMatrixScale(matrix));
      const meshes = [...kinds].flatMap(([kind, all]) =>
        [all.filter((b) => b.tile), all.filter((b) => !b.tile)].map((list) => [kind, list]),
      );
      for (const [kind, list] of meshes) {
        if (!list.length) continue;
        const mesh = new THREE.InstancedMesh(box, materialOf(kind), list.length);
        list.forEach(({ colour, matrix }, i) => {
          mesh.setMatrixAt(i, matrix);
          mesh.setColorAt(i, vivid(colour));
        });
        // things without a tile let clicks through to what is behind them
        if (list[0].tile) {
          const tiles = list.map((b) => b.tile); // and not the boxes: they would stay in memory
          mesh.userData.pick = (hit) => {
            const tile = tiles[hit.instanceId];
            return typeof tile === 'function' ? tile(hit) : tile;
          };
        }
        group.add(mesh);
        const lined = !outlines || clear[kind] ? [] : outlines === true ? list : list.filter(hasLine);
        if (!lined.length) continue;
        // the outline: a slightly bigger box, seen from the inside, so its corners meet
        const line = new THREE.InstancedMesh(box, boxLineMaterial(), lined.length);
        lined.forEach(({ matrix }, i) => {
          size.setFromMatrixScale(matrix);
          size.set(1 + (2 * width) / size.x, 1 + (2 * width) / size.y, 1 + (2 * width) / size.z);
          line.setMatrixAt(i, matrix.scale(size));
        });
        line.raycast = () => {};
        line.userData.outline = true; // the underground view hides these
        group.add(line);
      }
      return group;
    },
  };
}

// For instanced boxes: a box the camera is inside loses its line, or its far sides would stand round the view as dark walls.
const boxLineMaterial = () =>
  lineMaterial(
    `mat3 turned = mat3(instanceMatrix);
  vec3 lengths = vec3(dot(turned[0], turned[0]), dot(turned[1], turned[1]), dot(turned[2], turned[2]));
  vec3 eye = abs((cameraPosition - instanceMatrix[3].xyz) * turned / lengths);
  if (max(eye.x, max(eye.y, eye.z)) < 0.5) transformed = vec3(0.0);`,
    'box',
  );

function boxLine({ geometry }) {
  const { width, height, depth } = geometry.parameters;
  const bigger = new THREE.BoxGeometry(width + 2 * LINE, height + 2 * LINE, depth + 2 * LINE);
  return new THREE.Mesh(bigger, lineMaterial('', 'as it is'));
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
