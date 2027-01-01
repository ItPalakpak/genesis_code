// The player's own character in 3D: a lifelike body (game/body.js) of rounded shapes on joints, with elbows, knees,
// ankles, a neck and a face, in the player's colours (game/avatar.js), with its hairstyle and outfit. Each frame it eases
// toward the pose of what it is doing (game/moves.js), keeping its feet on the ground (body.js plantedHip). Toon shaded
// and outlined in the smooth art style, plainly lit in the block style.
import * as THREE from 'three';
import { lookColours } from '../../game/avatar.js';
import { bodyOf, plantedHip } from '../../game/body.js';
import { poseOf, blend, NEUTRAL } from '../../game/moves.js';
import { FIGURE_LINE } from './smoothFigure.js';
import { outlineOf, toon, vivid } from './toon.js';

const EASE = 12; // a second: how fast the body goes from one pose to the next
const SEGMENTS = { round: 14, rings: 10 };

// Shapes, each hanging from its joint at 0 unless moved.
const capsule = (r, length) =>
  new THREE.CapsuleGeometry(r, Math.max(0.001, length - 2 * r), 4, SEGMENTS.round).translate(
    0,
    -length / 2,
    0,
  );
const ball = (x, y, z) => new THREE.SphereGeometry(1, SEGMENTS.round, SEGMENTS.rings).scale(x, y, z);
const half = (x, y, z, lean = 0) =>
  new THREE.SphereGeometry(1, SEGMENTS.round, SEGMENTS.rings, 0, 2 * Math.PI, 0, Math.PI * 0.56)
    .scale(x, y, z)
    .rotateX(-lean);
const belt = (rx, rz, thick) =>
  new THREE.TorusGeometry(rx, thick, 6, SEGMENTS.round).rotateX(Math.PI / 2).scale(1, 1, rz / rx);

// `look` (game/avatar.js), `smooth`: the art style. Returns { root (at the feet: place it and turn it), light, eyes(size),
// height(size), pose(dt, move, { lookPitch, speed }), dispose() }.
export function makeAvatar(look, smooth) {
  const body = bodyOf(look);
  const k = body.height;
  const colours = lookColours(look);
  const materials = new Map();
  const material = (role) => {
    if (!materials.has(role)) {
      const colour = colours[role] ?? role;
      materials.set(
        role,
        smooth
          ? toon({ color: vivid(colour), side: THREE.DoubleSide })
          : new THREE.MeshLambertMaterial({ color: colour, side: THREE.DoubleSide }),
      );
    }
    return materials.get(role);
  };
  // A shape on a joint; `lined`: outlined in the smooth style.
  const add = (joint, geometry, role, { at = [0, 0, 0], lined = true } = {}) => {
    geometry.translate(...at);
    const mesh = new THREE.Mesh(geometry, material(role));
    joint.add(mesh);
    if (smooth && lined) joint.add(outlineOf(mesh, FIGURE_LINE * 0.55));
    return mesh;
  };
  const joint = (parent, x, y, z) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  // The joints, from the feet up: the whole body turns round the hips (pitch), the back bends at the belly and chest.
  const root = new THREE.Group();
  const pitcher = joint(root, 0, body.hip, 0);
  const hips = joint(pitcher, 0, 0, 0);
  const spine = joint(hips, 0, 0.03 * k, 0);
  const chest = joint(spine, 0, body.belly, 0);
  const neck = joint(chest, 0, body.chest, 0);
  const head = joint(neck, 0, body.neck, 0);
  const arm = (side) => {
    const shoulder = joint(chest, side * body.shoulderHalf, body.chest - 0.025 * k, 0);
    const elbow = joint(shoulder, 0, -body.upperArm, 0);
    const wrist = joint(elbow, 0, -body.forearm, 0);
    return { shoulder, elbow, wrist };
  };
  const leg = (side) => {
    const hip = joint(hips, side * body.hipHalf, 0, 0);
    const knee = joint(hip, 0, -body.thigh, 0);
    const ankle = joint(knee, 0, -body.shin, 0);
    return { hip, knee, ankle };
  };
  const arms = { L: arm(-1), R: arm(1) };
  const legs = { L: leg(-1), R: leg(1) };

  // The trunk and head.
  add(hips, ball(body.pelvis[0], 0.06 * k, body.pelvis[1]), 'pants', { at: [0, 0.015 * k, 0] });
  add(spine, ball(body.waist[0], body.belly * 0.62, body.waist[1]), 'cloth', {
    at: [0, body.belly * 0.5, 0],
  });
  add(chest, ball(body.chestSize[0], body.chest * 0.6, body.chestSize[1]), 'cloth', { at: [0, body.chest * 0.5, 0] }); // prettier-ignore
  for (const side of [-1, 1])
    add(chest, ball(body.upperArmR * 1.35, body.upperArmR * 1.2, body.upperArmR * 1.3), 'cloth', {
      at: [side * body.shoulderHalf, body.chest - 0.03 * k, 0],
    });
  add(
    neck,
    capsule(body.neckR, body.neck + body.neckR).translate(0, body.neck + body.neckR * 0.5, 0),
    'skin',
  );
  const [hw, hh, hd] = body.headSize;
  const middle = hh * 0.95; // the head's middle over the neck
  add(head, ball(hw, hh, hd), 'skin', { at: [0, middle, 0] });
  const face = (geometry, role, x, y, z) =>
    add(head, geometry, role, { at: [x, middle + y, z], lined: false });
  for (const side of [-1, 1]) {
    const eye = side * 0.021 * k;
    face(ball(0.011 * k, 0.02 * k, 0.008 * k), 'skin', side * hw, 0, -0.004 * k); // ears
    face(ball(0.012 * k, 0.009 * k, 0.005 * k), '#f7f4ee', eye, 0.008 * k, hd * 0.9);
    face(ball(0.006 * k, 0.007 * k, 0.004 * k), '#1b1612', eye, 0.008 * k, hd * 0.96);
    face(new THREE.BoxGeometry(0.02 * k, 0.004 * k, 0.004 * k), 'hair', eye, 0.022 * k, hd * 0.93); // brows
  }
  face(new THREE.ConeGeometry(0.008 * k, 0.02 * k, 6).rotateX(Math.PI / 2), 'skin', 0, -0.004 * k, hd * 1.02);
  face(new THREE.BoxGeometry(0.022 * k, 0.004 * k, 0.004 * k), '#8c3f3f', 0, -0.03 * k, hd * 0.92);

  // Arms and legs. A casual top has short sleeves.
  const forearmRole = look.outfit === 'casual' ? 'skin' : 'cloth';
  for (const { shoulder, elbow, wrist } of Object.values(arms)) {
    add(shoulder, capsule(body.upperArmR, body.upperArm + body.upperArmR), 'cloth');
    add(elbow, capsule(body.forearmR, body.forearm + body.forearmR * 0.5), forearmRole);
    add(wrist, ball(0.02 * k, body.hand * 0.55, 0.011 * k), 'skin', { at: [0, -body.hand * 0.45, 0] });
  }
  for (const { hip, knee, ankle } of Object.values(legs)) {
    add(hip, capsule(body.thighR, body.thigh + body.thighR * 0.6), 'pants');
    add(knee, capsule(body.shinR, body.shin + body.shinR * 0.4), 'pants');
    add(ankle, ball(body.shinR * 1.05, body.foot * 0.6, body.footLength * 0.55), 'boots', {
      at: [0, -body.foot * 0.45, body.footLength * 0.28],
    });
  }

  // Hair, on the head.
  const onHead = (geometry, role, x, y, z, lined = true) =>
    add(head, geometry, role, { at: [x, middle + y, z], lined });
  const cap = () => onHead(half(hw * 1.08, hh * 1.05, hd * 1.1, 0.35), 'hair', 0, 0.004 * k, -0.004 * k);
  const HAIR = {
    short: () => cap(),
    bob: () => {
      cap();
      onHead(ball(hw * 1.1, hh * 0.72, hd * 0.6), 'hair', 0, -0.012 * k, -hd * 0.5);
    },
    ponytail: () => {
      cap();
      onHead(ball(0.018 * k, 0.018 * k, 0.018 * k), 'accent', 0, 0.02 * k, -hd, false);
      onHead(capsule(0.022 * k, 0.14 * k).rotateX(0.35), 'hair', 0, 0.02 * k, -hd * 1.05);
    },
    spiky: () => {
      cap();
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const spike = new THREE.ConeGeometry(0.02 * k, 0.07 * k, 5)
          .rotateX(-0.5 + 0.35 * Math.cos(a))
          .rotateZ(0.5 * Math.sin(a));
        onHead(spike, 'hair', Math.sin(a) * hw * 0.5, hh * 0.85, Math.cos(a) * hd * 0.4 - 0.01 * k);
      }
    },
    long: () => {
      cap();
      onHead(ball(hw * 1.08, 0.13 * k, 0.03 * k), 'hair', 0, -0.08 * k, -hd * 0.8);
    },
    bald: () => {},
  };
  (HAIR[look.hairstyle] ?? HAIR.short)();

  // The outfit's own pieces.
  let cape = null;
  const front = body.chestSize[1];
  const OUTFIT = {
    casual: () => {},
    hoodie: () => {
      add(chest, ball(0.075 * k, 0.05 * k, 0.045 * k), 'cloth', {
        at: [0, body.chest * 0.98, -front * 0.85],
      });
      for (const side of [-1, 1])
        add(chest, capsule(0.004 * k, 0.07 * k), 'accent', { at: [side * 0.025 * k, body.chest * 0.92, front * 0.98], lined: false }); // prettier-ignore
      add(spine, ball(body.waist[0] * 0.75, 0.03 * k, 0.012 * k), 'cloth', { at: [0, body.belly * 0.35, body.waist[1] * 0.95] }); // prettier-ignore
    },
    suit: () => {
      add(chest, ball(0.04 * k, 0.018 * k, 0.03 * k), 'shirt', { at: [0, body.chest * 0.95, front * 0.55], lined: false }); // prettier-ignore
      add(chest, new THREE.BoxGeometry(0.018 * k, 0.11 * k, 0.006 * k), 'accent', { at: [0, body.chest * 0.62, front], lined: false }); // prettier-ignore
    },
    robe: () => {
      const long = body.thigh + body.shin * 0.85;
      const skirt = new THREE.CylinderGeometry(body.waist[0] * 1.15, 0.16 * k, long, SEGMENTS.round, 1, true);
      add(hips, skirt.translate(0, -long / 2 + 0.03 * k, 0), 'cloth');
      add(spine, belt(body.waist[0] * 1.02, body.waist[1] * 1.02, 0.009 * k), 'accent', { at: [0, body.belly * 0.25, 0], lined: false }); // prettier-ignore
    },
    armour: () => {
      const plate = half(body.chestSize[0] * 1.08, body.chest * 0.55, front * 1.12).rotateX(Math.PI / 2);
      add(chest, plate, 'accent', { at: [0, body.chest * 0.5, 0.004 * k] });
      for (const { shoulder } of Object.values(arms))
        add(shoulder, half(body.upperArmR * 1.9, body.upperArmR * 1.4, body.upperArmR * 1.9), 'accent', { at: [0, 0.005 * k, 0] }); // prettier-ignore
      add(spine, belt(body.waist[0] * 1.02, body.waist[1] * 1.02, 0.012 * k), 'accent', { at: [0, body.belly * 0.2, 0], lined: false }); // prettier-ignore
    },
    cape: () => {
      cape = joint(chest, 0, body.chest * 0.95, -front * 0.95);
      const long = 0.5 * k;
      add(
        cape,
        new THREE.BoxGeometry(body.chestSize[0] * 2.1, long, 0.008 * k).translate(0, -long / 2, 0),
        'accent',
      );
    },
  };
  (OUTFIT[look.outfit] ?? OUTFIT.casual)();

  // A soft light of its own for the layers that have none (Galaxy, Universe, Multiverse and past it).
  const light = new THREE.HemisphereLight(0xffffff, 0x5a5a66, 2.2);
  light.visible = false;
  root.add(light);

  let now = { ...NEUTRAL };
  let hipHeight = body.hip;
  const SIDES = [
    ['L', -1],
    ['R', 1],
  ];
  const place = (p) => {
    hipHeight = p.grounded ? plantedHip(body, p.legL, p.legR) : body.hip + p.lift * k;
    pitcher.position.y = hipHeight;
    pitcher.rotation.x = p.pitch;
    hips.rotation.set(0, -p.twist * 0.4, p.side);
    spine.rotation.set(p.lean * 0.45, p.twist * 0.5, -p.side * 0.5);
    chest.rotation.set(p.lean * 0.55, p.twist * 0.5, -p.side * 0.5);
    neck.rotation.x = p.head * 0.35;
    head.rotation.set(p.head * 0.65, p.turn, 0);
    for (const [side, sign] of SIDES) {
      const [fwd, out, elbow] = p['arm' + side];
      arms[side].shoulder.rotation.set(-fwd, 0, sign * out);
      arms[side].elbow.rotation.x = -elbow;
      const [legFwd, legOut, knee, ankle] = p['leg' + side];
      legs[side].hip.rotation.set(-legFwd, 0, sign * legOut);
      legs[side].knee.rotation.x = knee;
      legs[side].ankle.rotation.x = -ankle;
    }
  };
  place(now);

  return {
    root,
    light,
    // The eyes' height over the feet as the body moves (a crouch, a step), in world units.
    eyes: (size) => (hipHeight - body.hip + body.eyes) * size,
    height: (size) => k * size,
    // In first person the player sees their own body looking down, but not the inside of their head.
    firstPerson: (on) => (head.visible = !on),
    // `move` from game/play.js moveOf; `lookPitch`: where the player looks, which a flight leans into; `speed`:
    // over the ground, in walking paces (for the cape).
    pose(dt, move, { lookPitch = 0, speed = 0 } = {}) {
      const want = poseOf(move.name, move);
      if (move.name === 'fly') want.pitch = Math.max(0.2, want.pitch - lookPitch * 0.8);
      now = blend(now, want, Math.min(1, dt * EASE));
      place(now);
      if (cape) {
        const out =
          move.name === 'fly' ? 1.3 : move.name === 'fall' ? 1.6 : 0.08 + Math.min(1, speed / 3) * 0.7;
        const flutter = Math.sin(performance.now() / 400) * 0.03;
        cape.rotation.x += (out + flutter - cape.rotation.x) * Math.min(1, dt * 5);
      }
    },
    dispose() {
      root.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry.dispose();
        o.material.dispose();
      });
    },
  };
}
