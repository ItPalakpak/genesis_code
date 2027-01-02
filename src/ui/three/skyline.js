// What stands round a street, near and far: the towers, world trees, sea arcologies, island cities and citadels in their
// fixed places on the planet (game/megaSites.js; in the streets their ground is paved and their feet are solid), and the
// skyline's railway and sky ring (game/skyline.js), as a few merged meshes; its trains, ships and planes moving on the
// street's clock. Scenery: no pick, so clicks pass through. The haze is a third as thick on them as on the land (far
// off they would be lost in it), and their glass lights up floor by floor after dark, worked out in the shader.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { skyline } from '../../game/skyline.js';
import { megaSitesAround } from '../../game/megaSites.js';
import { GROUND } from '../../game/space.js';
import { horizonGround } from '../../game/mountains.js';
import { DAY_SECONDS } from '../../game/dayNight.js';
import { GLASS_LIT } from '../../game/pixelPatterns.js';
import { clockDays } from '../daytime.js';
import { toon, vivid } from './toon.js';
import { windowLight } from './windows.js';

// What each part is drawn in: its colour, and whether it glows or has lit windows.
export const PARTS = {
  glass: { c: '#6f93ad', lit: true },
  steel: { c: '#a9b1b8' },
  concrete: { c: '#cdc7bc' },
  stone: { c: '#b8b0a0' },
  white: { c: '#eef0f2', lit: true },
  gold: { c: '#e3b64a' },
  glow: { c: '#8fe8ff', glow: true },
  bark: { c: '#6b4a32' },
  leaf: { c: '#4f8a3c' },
  rock: { c: '#7a6f66' },
  sand: { c: '#e0cf9a' },
  grass: { c: '#6aa84f' },
  hull: { c: '#1f3550' },
  red: { c: '#b03a2e' },
  dark: { c: '#2e333b', lit: true },
};
const HAZE = 0.33; // of the land's haze

const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

// One shape's geometry, in its landmark's frame.
export function shapeGeometry(p) {
  let g;
  switch (p.s) {
    case 'box':
      g = new THREE.BoxGeometry(p.w, p.h, p.d).translate(0, p.h / 2, 0).rotateY(p.ry ?? 0);
      break;
    case 'cyl':
      g = new THREE.CylinderGeometry(p.r1, p.r0, p.h, p.sides ?? 16)
        .translate(0, p.h / 2, 0)
        .rotateY(p.ry ?? 0);
      break;
    case 'ball':
      g = new THREE.SphereGeometry(p.r, 18, 12).scale(1, p.sy ?? 1, 1);
      break;
    case 'torus':
      g = new THREE.TorusGeometry(p.R, p.r, 8, p.R > 1000 ? 360 : 64).rotateX(p.rx ?? Math.PI / 2);
      break;
    case 'nose': // a streamlined end: half an egg on the car's end
      g = new THREE.SphereGeometry(1, 14, 10).scale(p.l, p.h / 2, p.w / 2).translate(0, p.h / 2, 0);
      break;
    case 'hull': {
      const [l, w] = [p.l / 2, p.w / 2];
      const plan = new THREE.Shape();
      plan.moveTo(-l, -w * 0.8);
      plan.quadraticCurveTo(-l, -w, -l * 0.8, -w);
      plan.lineTo(l * 0.45, -w);
      plan.quadraticCurveTo(l * 0.9, -w * 0.7, l, 0);
      plan.quadraticCurveTo(l * 0.9, w * 0.7, l * 0.45, w);
      plan.lineTo(-l * 0.8, w);
      plan.quadraticCurveTo(-l, w, -l, w * 0.8);
      plan.closePath();
      g = new THREE.ExtrudeGeometry(plan, { depth: p.h, bevelEnabled: false, curveSegments: 10 }).rotateX(
        -Math.PI / 2,
      );
      break;
    }
    case 'beam': {
      const from = new THREE.Vector3(...p.from),
        to = new THREE.Vector3(...p.to);
      const along = to.clone().sub(from);
      g = new THREE.CylinderGeometry(p.r, p.r, along.length(), p.sides ?? 6);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, along.normalize()));
      const mid = from.add(to).multiplyScalar(0.5);
      return g.translate(mid.x, mid.y, mid.z);
    }
    default:
      throw new Error('Unknown skyline shape ' + p.s);
  }
  return g.translate(p.x, p.y, p.z);
}

// Lit windows: floor bands one block tall, each stretch of a floor lit by its own number against the lit share; where
// a pixel covers more than a floor, the average.
const LIT_VERTEX = `#include <begin_vertex>
  vSkyAt = (modelMatrix * vec4(transformed, 1.0)).xyz;`;
const LIT_FRAGMENT = `#include <emissivemap_fragment>
  vec2 pane = floor(vec2((vSkyAt.x + vSkyAt.z) / 1.6, vSkyAt.y));
  float rank = fract(sin(dot(pane, vec2(12.9898, 78.233))) * 43758.5453);
  float band = step(0.3, fract(vSkyAt.y)) * step(fract(vSkyAt.y), 0.85);
  float fine = 1.0 - smoothstep(0.35, 0.9, fwidth(vSkyAt.y));
  float lit = mix(uLitShare * 0.55, step(rank, uLitShare) * band, fine);
  totalEmissiveRadiance *= lit * uDark;`;
const THIN_FOG = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * ${(HAZE * HAZE).toFixed(4)} * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth * ${HAZE} );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;

function partMaterial(part, colour, isSmooth) {
  const look = PARTS[part] ?? PARTS.concrete;
  const c = isSmooth ? vivid(colour ?? look.c) : new THREE.Color(colour ?? look.c);
  const material = look.glow
    ? new THREE.MeshBasicMaterial({ color: c })
    : isSmooth
      ? toon({ color: c })
      : new THREE.MeshLambertMaterial({ color: c, flatShading: true });
  if (look.lit) material.emissive = new THREE.Color(GLASS_LIT);
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', THIN_FOG);
    if (!look.lit) return;
    Object.assign(shader.uniforms, windowLight);
    shader.vertexShader =
      'varying vec3 vSkyAt;\n' + shader.vertexShader.replace('#include <begin_vertex>', LIT_VERTEX);
    shader.fragmentShader =
      'varying vec3 vSkyAt;\nuniform float uDark;\nuniform float uLitShare;\n' +
      shader.fragmentShader.replace('#include <emissivemap_fragment>', LIT_FRAGMENT);
  };
  material.customProgramCacheKey = () =>
    `skyline ${look.lit ? 'lit' : 'plain'} ${look.glow ? 'glow' : isSmooth ? 'toon' : 'flat'}`;
  return material;
}

// Shapes gathered by part and colour, then merged into one mesh each; `at` moves a set of shapes (a landmark's foot).
// It yields after each set, as the street is built over many frames (game/steps.js).
function* mergedMeshes(items, isSmooth) {
  const buckets = new Map();
  for (const { parts, at } of items) {
    for (const p of parts) {
      const key = p.part + '|' + (p.c ?? '');
      const g = shapeGeometry(p);
      if (at) g.translate(...at);
      const geometry = g.index ? g.toNonIndexed() : g;
      geometry.deleteAttribute('uv');
      (buckets.get(key) ?? buckets.set(key, []).get(key)).push(geometry);
    }
    yield;
  }
  const group = new THREE.Group();
  for (const [key, list] of buckets) {
    const [part, colour] = key.split('|');
    const geometry = mergeGeometries(list);
    for (const g of list) g.dispose();
    const mesh = new THREE.Mesh(geometry, partMaterial(part, colour || null, isSmooth));
    mesh.raycast = () => {};
    group.add(mesh);
    yield;
  }
  return group;
}

// Where along a path (points [[x, y, z]…], cumulative lengths `at`) a distance s lies, and which way it runs there.
export function alongPath(points, at, s) {
  let i = 1;
  while (i < at.length - 1 && at[i] < s) i++;
  const [a, b] = [points[i - 1], points[i]];
  const t = Math.min(1, Math.max(0, (s - at[i - 1]) / (at[i] - at[i - 1] || 1)));
  return {
    x: a[0] + (b[0] - a[0]) * t,
    y: a[1] + (b[1] - a[1]) * t,
    z: a[2] + (b[2] - a[2]) * t,
    dx: b[0] - a[0],
    dy: b[1] - a[1],
    dz: b[2] - a[2],
  };
}

// Where a mover is at `seconds`: { x, y, z, yaw, pitch, roll, shown }. Loops go round; a line runs through end to end
// (out of sight between runs); `back` runs to and fro.
export function moverAt(m, route, seconds) {
  const { points, at } = route;
  const total = at.at(-1);
  const gone = { shown: false };
  let s, dir = 1; // prettier-ignore
  if (m.loop) s = (((seconds * m.speed + m.phase * total) % total) + total) % total;
  else if (m.back) {
    const u = (seconds * m.speed + m.phase * 2 * total) % (2 * total);
    [s, dir] = u < total ? [u, 1] : [2 * total - u, -1];
  } else {
    const cycle = total * 1.3 + m.length;
    s = ((seconds * m.speed + m.phase * cycle) % cycle) - m.length / 2;
    if (s < 0 || s > total) return gone;
  }
  const p = alongPath(points, at, m.loop ? s : Math.min(total, Math.max(0, s)));
  const flat = Math.hypot(p.dx, p.dz) || 1;
  const yaw = -Math.atan2(p.dz * dir, p.dx * dir);
  const pitch = Math.atan2(p.dy * dir, flat);
  let roll = 0;
  if (m.bank) {
    // lean into the turn, toward the middle of the loop
    const [cx, cz] = route.centre;
    const side = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, yaw);
    roll = m.bank * Math.sign(side.x * (cx - p.x) + side.z * (cz - p.z));
  }
  return { x: p.x, y: p.y, z: p.z, yaw, pitch, roll, shown: true };
}

const routeOf = (points, loop) => {
  const path = loop ? [...points, points[0]] : points;
  const at = [0];
  for (let i = 1; i < path.length; i++)
    at.push(at[i - 1] + Math.hypot(...[0, 1, 2].map((k) => path[i][k] - path[i - 1][k])));
  const centre = [0, 2].map((k) => points.reduce((a, p) => a + p[k], 0) / points.length);
  return { points: path, at, centre };
};

// The skyline round the street at `seed`, for civilization `civ`; `islands` = the sky islands' sights (kept clear).
// { group, top: the furthest point (for the camera's far plane), labels, update() }. In steps (game/steps.js).
export function* skylineSteps(seed, look, civ, isSmooth, islands = []) {
  const ground = horizonGround(seed);
  const avoid = islands.map((o) => ({ x: o.x, z: o.z, reach: o.reach, y: o.y }));
  // what really stands round the street, in fixed places on the planet (megaSites.js): drawn the same near and far
  const megas = megaSitesAround(seed, civ);
  const { landmarks, movers, top } = skyline(seed, civ, ground, { avoid, megas });
  yield;
  const group = new THREE.Group();
  group.name = 'skyline';
  const leaf = look.park?.[0];
  const standing = megas.map((m) => ({
    parts:
      m.kind === 'worldTree' && leaf
        ? m.parts.map((p) => (p.part === 'leaf' ? { ...p, c: leaf } : p))
        : m.parts,
    at: [m.x, m.onGround ? GROUND - 0.02 : m.y, m.z],
  }));
  const rest = landmarks.map((l) => ({ parts: l.parts, at: [l.x, l.y, l.z] }));
  group.add(yield* mergedMeshes([...standing, ...rest], isSmooth));
  const furthest = Math.max(top, ...megas.map((m) => Math.hypot(m.x, m.z) + m.y + m.height));
  const moving = [];
  for (const m of movers) {
    const body = yield* mergedMeshes([{ parts: m.parts }], isSmooth);
    group.add(body);
    moving.push({ m, body, route: routeOf(m.path, m.loop) });
  }
  const yaw = new THREE.Quaternion(),
    pitch = new THREE.Quaternion(),
    roll = new THREE.Quaternion();
  const update = () => {
    const seconds = clockDays() * DAY_SECONDS;
    for (const { m, body, route } of moving) {
      const at = moverAt(m, route, seconds);
      body.visible = at.shown;
      if (!at.shown) continue;
      body.position.set(at.x, at.y, at.z);
      yaw.setFromAxisAngle(UP, at.yaw);
      pitch.setFromAxisAngle(Z_AXIS, at.pitch);
      roll.setFromAxisAngle(X_AXIS, at.roll);
      body.quaternion.copy(yaw).multiply(pitch).multiply(roll);
    }
  };
  update();
  const labels = [...megas, ...landmarks, ...movers].filter((l) => l.label).map((l) => l.label);
  return { group, top: furthest, labels, update };
}

// The same all at once.
export function skylineGroup(...args) {
  const steps = skylineSteps(...args);
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}
