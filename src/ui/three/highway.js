// Elevated highways in 3D: decks, parapets and pylons of the main roads and the interchange ramps
// (game/highways.js boxes, drawn through rails.js), and the vehicles on them, tilted up and down the ramps,
// from the shared live highway traffic (ui/traffic.js).
import * as THREE from 'three';
import { W } from '../../game/world.js';
import { VEHICLE_PARTS, PART_COLOURS } from '../../game/traffic.js';
import { highwayBoxes, crossingKey } from '../../game/highways.js';
import { highwaySpot } from '../../game/highwayTraffic.js';
import { liveTraffic } from '../traffic.js';
import { boxesOf, fleet } from './fleet.js';
import { boxMeshes } from './rails.js';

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

// One fleet per vehicle type, as in three/traffic.js. Who is on the highway changes as drivers come
// up from the roads and pass from street to street, so each frame draw(list, placeOf) fills them from the list as it
// is then, colours included; a type's meshes are made the first time it turns up.
const ROOM = 128; // vehicles of one type drawn at once
export function vehicleFleets(group, style) {
  const byType = new Map();
  const fleetOf = (type) => {
    if (!byType.has(type))
      byType.set(type, fleet(group, boxesOf(VEHICLE_PARTS[type] ?? [], PART_COLOURS), ROOM, { own: 'body', style })); // prettier-ignore
    return byType.get(type);
  };
  return (list, placeOf) => {
    const counts = new Map();
    for (const v of list) {
      if (v.off) continue;
      const i = counts.get(v.type) ?? 0;
      if (i >= ROOM) continue;
      counts.set(v.type, i + 1);
      const drawn = fleetOf(v.type);
      drawn.place(i, placeOf(v));
      drawn.paint(i, v.colour);
    }
    for (const [type, drawn] of byType) {
      drawn.show(counts.get(type) ?? 0);
      drawn.moved();
    }
  };
}

// `style`: see rails.js boxMeshes.
export function highwayGroup(view, rows, ground, past, style) {
  const group = new THREE.Group();
  const live = liveTraffic();
  const hw = live?.highway.hw;
  if (!hw || (!hw.lanes.length && !hw.ramps.length)) return group;
  const { boxes, signs } = highwayBoxes(hw, view.g, view.seed, ground, { past });
  boxMeshes(group, boxes, rows, style);
  for (const sign of signs) group.add(signMesh(sign, rows));
  group.userData.crossings = new Set(
    [...hw.crossings, ...(hw.coastalNodes ?? [])].map((c) => crossingKey(view.seed, c)),
  ); // drawn here, not by neighbours
  const draw = vehicleFleets(group, style);
  const place = new THREE.Matrix4(),
    turn = new THREE.Matrix4(),
    tilt = new THREE.Matrix4(),
    at = new THREE.Matrix4();
  const update = () => {
    draw(liveTraffic()?.highway.vehicles ?? [], (v) => {
      const p = highwaySpot(v);
      const [ox, oz] = v.offset ?? [0, 0]; // it may have driven on into a neighbouring street
      place.makeTranslation(p.x + ox - W / 2, ground + p.h, p.y + oz - rows / 2);
      turn.makeRotationY(-p.yaw);
      tilt.makeRotationZ(p.pitch);
      return at.multiplyMatrices(place, turn).multiply(tilt);
    });
  };
  update();
  group.userData.tick = update;
  return group;
}
