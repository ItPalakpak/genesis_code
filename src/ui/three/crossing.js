// Going from one layer to the next in one move, like a map you keep zooming: the camera flies at the tile, the last
// frame is kept as a picture over the map while the next layer is built, then the picture fades and the camera flies
// on in the new layer. Only one layer is ever loaded. scene.js runs the steps; this file has the camera places and
// the picture.
import * as THREE from 'three';

const NEAR = 0.5; // how close the camera gets to a tile, as a share of the layer's nearest distance
const OVER_GLOBE = 1.25; // and over a globe, as a share of the ground's distance from its centre
const BACK = 1.8; // how much further off the camera moves before leaving outwards
const APPROACH = 1.5; // how much further off than its usual place it starts when coming in
const GROW = 1.6; // the picture's size by the end of its growth
const GROW_MS = 2500; // longer than the slowest layer takes to build, so the picture never stands still
const FADE_MS = 600;

const v3 = (a) => new THREE.Vector3(...a);

// Where the camera is right up against tile (x, y): { at, target }. `from` is the direction it looks from; on a globe
// (`look.globe`) it is always straight above the tile, or the planet would be in the way.
export function closeUp(layer, { x, y }, from) {
  const { at, up } = layer.stand(x, y);
  if (layer.look.globe)
    return { at: up.clone().multiplyScalar(at.length() * OVER_GLOBE), target: new THREE.Vector3() };
  const target = layer.focus?.(x, y) ?? at;
  const reach = layer.look.distance[0] * NEAR;
  return { at: target.clone().addScaledVector(from.clone().normalize(), reach), target };
}

// Where the camera ends up before leaving outwards: straight back, no further than the layer allows.
export function backOff(layer, at, target) {
  const offset = at.clone().sub(target);
  const room = Math.max(1, layer.look.distance[1] / offset.length());
  return { at: target.clone().addScaledVector(offset, Math.min(BACK, room)), target };
}

// The camera's flight into a layer just built: { from, to }, each { at, target }.
export function arrival(layer, { way, tile }) {
  const usual = { at: v3(layer.look.camera), target: v3(layer.look.target) };
  const offset = usual.at.clone().sub(usual.target);
  if (way === 'in')
    return {
      from: { at: usual.target.clone().addScaledVector(offset, APPROACH), target: usual.target },
      to: usual,
    };
  const from = closeUp(layer, tile, offset);
  // from a globe's tile, straight up: flying to the usual place could cut through the planet
  const to = layer.look.globe
    ? { at: from.at.clone().setLength(offset.length()), target: usual.target }
    : usual;
  return { from, to };
}

// The picture: a canvas laid over the 3D one. Its movement is CSS, which the browser can keep running while the page
// is busy building the next layer.
export function createPicture(canvas) {
  const picture = document.createElement('canvas');
  picture.className = 'map3d map3d--picture';
  picture.hidden = true;
  canvas.after(picture);
  const pen = picture.getContext('2d');

  function clear() {
    picture.getAnimations().forEach((a) => a.cancel());
    picture.hidden = true;
  }

  return {
    element: picture,
    // Must run right after the frame is drawn: the 3D canvas is empty again once the browser has shown it.
    take(way) {
      clear();
      picture.width = canvas.width;
      picture.height = canvas.height;
      pen.drawImage(canvas, 0, 0);
      picture.hidden = false;
      if (way === 'in')
        picture.animate([{ transform: 'scale(1)' }, { transform: `scale(${GROW})` }], {
          duration: GROW_MS,
          easing: 'ease-out',
          fill: 'forwards',
        });
    },
    fade() {
      const fading = picture.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: FADE_MS,
        fill: 'forwards',
      });
      fading.onfinish = clear;
    },
  };
}
