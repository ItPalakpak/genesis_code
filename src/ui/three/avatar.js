// The player's own character in 3D (game/avatar.js has the look): the same figure as everyone's (people.js), in either
// art style, scaled by build and height, in the player's colours, with its hairstyle's and outfit's own pieces. It
// walks with the usual limb swing (figure.js limbSwing) and flies leaning forward, arms reaching ahead, a cape trailing.
import * as THREE from 'three';
import { PIVOT_Y, limbSwing } from '../../game/figure.js';
import { OUTFIT_PARTS, HAIR_PARTS, baseHair, lookColours, bodyScale } from '../../game/avatar.js';
import { flyLean } from '../../game/play.js';
import { personParts, personMaterial, personColour } from './people.js';
import { FIGURE_LINE } from './smoothFigure.js';
import { outlineOf, toon } from './toon.js';

const EYES = 1.32; // figure units over the feet (figure.js: legs, body and most of the head)
const FLY_ARMS = -2.6; // radians: both arms up and forward, reaching ahead
const WALK_EASE = 8; // how fast the swing starts and stops, a second

// `look` (game/avatar.js), `smooth`: the art style. Returns { root (at the feet; set its position and turn it with
// `face`), eyes() (their height over the feet, in world units), pose(dt, { pace, flying, pitch, size }), dispose() }.
export function makeAvatar(look, smooth) {
  const root = new THREE.Group();
  const lean = new THREE.Group(); // turns round the hips when flying
  const body = new THREE.Group();
  lean.position.y = PIVOT_Y.leg;
  body.position.y = -PIVOT_Y.leg;
  lean.add(body);
  root.add(lean);
  body.scale.set(...bodyScale(look));
  const colours = lookColours(look);
  const materials = new Map(); // role → material
  const own = []; // geometries made here, to dispose (personParts' are shared)
  const material = (role) => {
    if (!materials.has(role)) {
      const m = personMaterial(smooth, role);
      m.color.copy(personColour(smooth, colours[role]));
      materials.set(role, m);
    }
    return materials.get(role);
  };
  const joints = new Map(); // 'arm1' → group turning at the shoulder or hip
  const jointOf = (pivot, side) => {
    const key = pivot + side;
    if (!joints.has(key)) {
      const joint = new THREE.Group();
      joint.position.y = PIVOT_Y[pivot];
      joint.userData = { pivot, side };
      joints.set(key, joint);
      body.add(joint);
    }
    return joints.get(key);
  };
  const place = (mesh, part) => {
    const drawn = smooth && part.lined ? [mesh, outlineOf(mesh, FIGURE_LINE)] : [mesh];
    if (part.pivot) jointOf(part.pivot, part.side).add(...drawn);
    else body.add(...drawn);
    return mesh;
  };

  const hair = baseHair(look.hairstyle);
  for (const part of personParts(smooth)) {
    if (part.role === 'hair' && (!hair || (part.hair && part.hair !== hair))) continue;
    place(new THREE.Mesh(part.geometry, material(part.role)), { ...part, lined: Boolean(part.lined) });
  }

  // The outfit's and hairstyle's own pieces: boxes (spikes are cones) placed from their joint, or from the feet.
  const piece = ({ size: [w, h, d], at: [x, y, z], spike, pivot }) => {
    const g = spike ? new THREE.ConeGeometry(w / 2, h, 5) : new THREE.BoxGeometry(w, h, d);
    own.push(g);
    return g.translate(x, y - (pivot ? PIVOT_Y[pivot] : 0), z);
  };
  const solid = (role) => (smooth ? toonFor(role) : material(role));
  const toonMaterials = new Map();
  function toonFor(role) {
    if (!toonMaterials.has(role)) {
      const m = toon({ side: THREE.DoubleSide });
      m.color.copy(personColour(true, colours[role]));
      toonMaterials.set(role, m);
    }
    return toonMaterials.get(role);
  }
  let cape = null;
  for (const part of OUTFIT_PARTS[look.outfit] ?? []) {
    if (part.sway) {
      // hung from its top edge, so it swings out behind
      const top = part.at[1] + part.size[1] / 2;
      cape = new THREE.Group();
      cape.position.set(0, top, part.at[2]);
      const g = new THREE.BoxGeometry(...part.size).translate(0, -part.size[1] / 2, 0);
      own.push(g);
      const mesh = new THREE.Mesh(g, solid(part.role));
      cape.add(mesh);
      if (smooth) cape.add(outlineOf(mesh, FIGURE_LINE));
      body.add(cape);
      continue;
    }
    place(new THREE.Mesh(piece(part), solid(part.role)), { ...part, lined: true });
  }
  for (const part of HAIR_PARTS[look.hairstyle] ?? [])
    place(new THREE.Mesh(piece(part), solid('hair')), { ...part, lined: true });

  // A soft light of its own for the layers that have none (Galaxy, Universe, Multiverse and past it).
  const light = new THREE.HemisphereLight(0xffffff, 0x5a5a66, 2.2);
  light.visible = false;
  root.add(light);

  let walking = 0; // 0…1: how far into the stride the limbs swing
  let t = 0;
  const scaleY = bodyScale(look)[1];
  return {
    root,
    light,
    eyes: (size) => EYES * scaleY * size,
    height: (size) => 1.5 * scaleY * size,
    // `pace`: 0 standing … 1 walking pace and more; `flying`; `pitch`: where it looks, for the lean.
    pose(dt, { pace, flying, pitch }) {
      t += dt;
      const want = flying ? 0 : Math.min(1, pace);
      walking += (want - walking) * Math.min(1, dt * WALK_EASE);
      const leaning = flying ? flyLean(pace, pitch) : 0;
      lean.rotation.x += (leaning - lean.rotation.x) * Math.min(1, dt * 6);
      const swingRate = Math.max(1, Math.min(2.2, pace)); // a run swings faster
      for (const joint of joints.values()) {
        const { pivot, side } = joint.userData;
        const swing = limbSwing(t * swingRate, side, pivot, walking);
        const reach = flying && pivot === 'arm' ? FLY_ARMS : flying ? 0.08 * side : 0;
        joint.rotation.x += (swing + reach - joint.rotation.x) * Math.min(1, dt * 10);
      }
      if (cape) {
        const out = flying ? 1.25 : 0.08 + Math.min(1, pace) * 0.55 + Math.sin(t * 3) * 0.03;
        cape.rotation.x += (out - cape.rotation.x) * Math.min(1, dt * 5);
      }
    },
    dispose() {
      for (const g of own) g.dispose();
      root.traverse((o) => o.isMesh && o.material.dispose()); // every material here is its own (outlines too)
    },
  };
}
