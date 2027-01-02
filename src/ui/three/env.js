// Scene pieces several layers share: daylight, a seeded starfield and a soft glow for suns.
import * as THREE from 'three';
import { hs, rng } from '../../game/world.js';
import { galaxyStars, skyPlaces } from '../../game/space.js';

const STARS = 1500;
const STAR_DISTANCE = 150;

const SUN = 1.8; // brightness of the sun and the sky by day
const SKY = 1.6;
const NIGHT_SKY = 0.6; // moonlight: dark, but the street stays readable
const DAY_WHITE = new THREE.Color(0xffffff);
const MOON_BLUE = new THREE.Color(0x8ea6e8);
// Sunlight a little warm and the light from below a little blue, so shade reads cool against lit faces, as in anime
// backgrounds (Rex, 2027-01-02). Both were plain white and grey.
const SUN_WARM = 0xfff3e0;
const SHADE_COOL = 0x4c5070;

// Sky light plus one sun from the upper left: Street and Planet.
export function daylight() {
  const sun = new THREE.DirectionalLight(SUN_WARM, SUN);
  sun.position.set(-20, 40, 15);
  const sky = new THREE.HemisphereLight(0xffffff, SHADE_COOL, SKY);
  const group = new THREE.Group();
  group.add(sky, sun);
  // for a layer with day and night: the light (0 to 1) and where the sun stands (game/dayNight.js)
  group.userData.setLight = (light, { x, y, z }) => {
    sun.intensity = SUN * light;
    sun.position.set(x, y, z).multiplyScalar(40);
    sky.intensity = NIGHT_SKY + (SKY - NIGHT_SKY) * light;
    sky.color.lerpColors(MOON_BLUE, DAY_WHITE, light);
  };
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

// Far-off neighbours in the sky: a few spiral galaxies and (for a Star System) other suns, fixed per place.
const FAR_GALAXIES = 5;
const FAR_SUNS = 9;
const FAR_SUN_COLOURS = ['#ffd24a', '#a8c8ff', '#ffb3a8', '#ffffff'];
const FAR_GALAXY_SCALE = 0.9; // a 40-unit galaxy seen from 150 away: a clear spiral, not a smudge

function farGalaxy(seed, place) {
  const stars = galaxyStars(seed, 1600);
  const points = new Float32Array(stars.length * 3);
  stars.forEach((s, i) => points.set([s.x, s.y, s.z], i * 3));
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(points, 3));
  const cloud = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      color: 0xcfd8ff,
      size: 1.6,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.9,
    }),
  );
  const group = new THREE.Group();
  group.add(cloud, glow('#ffe2b0', 12 / FAR_GALAXY_SCALE, 0.8)); // 12 units wide after scaling
  group.scale.setScalar(FAR_GALAXY_SCALE);
  group.position.set(place.x, place.y, place.z);
  group.lookAt(0, 0, 0); // face the middle, then tip so each one is seen at its own angle
  group.rotateX(1 + place.roll / 4);
  group.rotateZ(place.roll);
  return group;
}

// By default the galaxies sit below the horizon: that is the sky behind a layer from the usual, looking-down camera.
export function distantSky(
  seed,
  { suns = FAR_SUNS, galaxies = FAR_GALAXIES, low = -0.75, high = -0.15 } = {},
) {
  const group = new THREE.Group();
  skyPlaces(seed + ':galaxies', galaxies, 150, 175, low, high).forEach((p, i) =>
    group.add(farGalaxy(seed + ':far' + i, p)),
  );
  skyPlaces(seed + ':suns', suns, 110, 160).forEach((p, i) => {
    const sun = glow(FAR_SUN_COLOURS[hs(seed + ':sun' + i) % FAR_SUN_COLOURS.length], 5);
    sun.position.set(p.x, p.y, p.z);
    group.add(sun);
  });
  return group;
}
