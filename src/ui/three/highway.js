// The signs over a highway in 3D. Its decks and ramps are drawn with the other transport (horizon.js), its cars with all
// others (traffic.js).
import * as THREE from 'three';
import { W } from '../../game/world.js';

// A gantry sign: a flat panel with its lines of text painted on a canvas, facing the traffic that reads it.
const SIGN_PX = 128; // texture pixels per tile of sign
const signTextures = new Map(); // the same few signs come back at every interchange
function signTexture({ text, bg, fg = '#f4f1e8', w, h }) {
  const key = `${text.join('|')}|${bg}|${fg}|${w}|${h}`;
  if (signTextures.has(key)) return signTextures.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * SIGN_PX);
  canvas.height = Math.round(h * SIGN_PX);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8); // the sign's white border
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const size = Math.floor(canvas.height / (text.length + 0.8));
  ctx.font = `700 ${size}px Archivo, Arial, sans-serif`;
  text.forEach((line, i) =>
    ctx.fillText(line, canvas.width / 2, (canvas.height * (i + 1)) / (text.length + 1)),
  );
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  signTextures.set(key, texture);
  return texture;
}

export function signMesh(sign, rows) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(sign.w, sign.h),
    new THREE.MeshBasicMaterial({ map: signTexture(sign) }),
  );
  mesh.position.set(sign.x - W / 2, sign.y, sign.z - rows / 2);
  mesh.rotation.y = Math.atan2(Math.cos(sign.yaw), Math.sin(sign.yaw)); // the panel's face points along its yaw
  return mesh;
}
