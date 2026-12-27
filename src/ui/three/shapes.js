// Rounded building blocks for the smooth style's plants and park things, and merging them into one shape.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const move = (geometry, x, y, z) => geometry.translate(x, y, z);
export const ball = (x, y, z, r, flat = 0.85) =>
  move(new THREE.SphereGeometry(r, 11, 8).scale(1, flat, 1), x, y, z);
export const stem = (height, r) => move(new THREE.CylinderGeometry(r * 0.7, r, height, 8), 0, height / 2, 0);
export const cone = (y, r, height) => move(new THREE.ConeGeometry(r, height, 14), 0, y + height / 2, 0);
export const pill = (x, y, z, r, length) => move(new THREE.CapsuleGeometry(r, length, 4, 10), x, y, z);
export const strand = (x, y, z, length) => move(new THREE.CapsuleGeometry(0.34, length, 2, 6), x, y, z); // of a willow
export const crossbar = (x, y, r, length) =>
  move(new THREE.CapsuleGeometry(r, length, 4, 8).rotateZ(Math.PI / 2), x, y, 0);

// A limb from one spot to another, thinner at its end. Open at both ends: too thin to see in.
export function limb(from, to, r, sides = 6) {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const way = b.clone().sub(a);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize());
  return new THREE.CylinderGeometry(r * 0.45, r, way.length(), sides, 1, true)
    .applyQuaternion(turn)
    .translate(...a.add(b).divideScalar(2).toArray());
}
// `count` things round a circle: make(cos, sin, i).
export const round = (count, make, from = 0) =>
  Array.from({ length: count }, (_, i) => {
    const a = from + (i / count) * 2 * Math.PI;
    return make(Math.cos(a), Math.sin(a), i);
  });
export const lathe = (profile, sides) =>
  new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    sides,
  );
// A blade of grass from (x, z), leaning out to its tip.
export const blade = (x, z, lean, height, r = 0.13) => {
  const out = Math.hypot(x, z) || 1;
  return limb([x, 0, z], [x + (x / out) * lean, height, z + (z / out) * lean], r, 3);
};
export const leaflet = (long, wide, thick = 0.1) => new THREE.OctahedronGeometry(1).scale(long, thick, wide);

// Small flowers: petals round a middle at (x, y, z), looking up.
export const petals = (x, y, z, long, count = 5) =>
  round(count, (_c, _s, i) =>
    leaflet(long / 2, long * 0.3, 0.07)
      .translate(long / 2, 0, 0)
      .rotateZ(0.2)
      .rotateY((i / count) * 2 * Math.PI)
      .translate(x, y, z),
  );
export const dot = (x, y, z, r, flat = 0.6) =>
  move(new THREE.SphereGeometry(r, 6, 4).scale(1, flat, 1), x, y, z);

// A standing crystal, six-sided with a pointed top. Its sides are shaded here, as it glows and takes no light.
export function shard(x, z, height, r, lean) {
  const shape = lathe([[0, 0], [r, 0], [r * 1.1, height * 0.7], [0, height]], 6) // prettier-ignore
    .rotateZ(lean)
    .translate(x, 0, z)
    .toNonIndexed();
  shape.computeVertexNormals();
  const normal = shape.getAttribute('normal');
  const shades = Array.from({ length: normal.count }, (_, i) => {
    const light = normal.getX(i) * -0.35 + normal.getY(i) * 0.75 + normal.getZ(i) * 0.4;
    return Array(3).fill(light > 0.35 ? 1 : light > 0 ? 0.8 : 0.6);
  });
  return shape.setAttribute('color', new THREE.Float32BufferAttribute(shades.flat(), 3));
}

export function merged(shapes) {
  const loose = shapes.some((s) => !s.index); // shapes merge only when all share corners or none do
  return mergeGeometries(loose ? shapes.map((s) => (s.index ? s.toNonIndexed() : s)) : shapes);
}
