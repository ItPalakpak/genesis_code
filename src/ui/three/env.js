// Scene pieces several layers share: daylight, a seeded starfield and a soft glow for suns.
import * as THREE from 'three';
import { hs, rng } from '../../game/world.js';

const STARS = 1500;
const STAR_DISTANCE = 150;

// Sky light plus one sun from the upper left: Street and Planet.
export function daylight() {
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(-20, 40, 15);
  const group = new THREE.Group();
  group.add(new THREE.HemisphereLight(0xffffff, 0x4a4a52, 1.6), sun);
  return group;
}

// Fixed per place, so its sky looks the same on every visit.
export function starfield(seed) {
  const r = rng(hs(seed + ':stars'));
  const points = new Float32Array(STARS * 3);
  for (let i = 0; i < STARS; i++) {
    const dir = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1)
      .normalize()
      .multiplyScalar(STAR_DISTANCE);
    points.set([dir.x, dir.y, dir.z], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({ color: 0xffffff, size: 1.2, sizeAttenuation: false }),
  );
}

const glows = new Map(); // colour → texture, shared by every halo of that colour and kept across layers

function glowTexture(colour) {
  if (!glows.has(colour)) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, colour);
    g.addColorStop(0.3, colour + '88');
    g.addColorStop(1, colour + '00');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    glows.set(colour, map);
  }
  return glows.get(colour);
}

// A round, additive halo; `colour` is '#rrggbb', `size` its width in world units.
export function glow(colour, size, opacity = 1) {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(colour),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity,
    }),
  );
  sprite.scale.setScalar(size);
  return sprite;
}
