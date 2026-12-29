// Characters in 3D: figures in the 2D sprite's colours (hair, skin, faction clothes), as the art style draws them (people.js), standing where the layer
// says (on a column, on a globe). They face the way they walk and swing their limbs; they never turn to the camera.
// On water (a layer's stand() says so) they sit in a small rowboat, legs forward, arms rowing. From the Planet
// layer up a person is too small to see at true scale, so each character shows as a map pin instead.
// Tier ring at the feet, accent ring when selected, a marker over the one you control, name labels.
import * as THREE from 'three';
import { TIERS, BASE } from '../../game/world.js';
import { state, characters, colourOf, isUp } from '../../game/state.js';
import { clamp } from '../../game/sim.js';
import { lookOf } from '../../game/pixelPatterns.js';
import {
  PIVOT_Y,
  figureColours,
  limbSwing,
  idleTurn,
  hairstyleOf,
  BOAT_PARTS,
  PIN,
  usesPin,
  SEAT,
  seatedDrop,
  STREET_FIGURE_SIZE,
} from '../../game/figure.js';
import { THEME_EVENT } from '../theme.js';
import { artStyle } from '../artStyle.js';
import { personColour, personMaterial, personParts } from './people.js';
import { FIGURE_LINE, boatMaterial, boatShapes } from './smoothFigure.js';
import { outlineOf, vivid } from './toon.js';
import { stepPosition, stepHeight } from '../../game/motion.js';
import { swims, flightHeight } from '../../game/behaviour.js';
import { poseFor, flatShift } from '../../game/poses.js';
import { tileToWorld } from '../../game/space.js';
import { worldTime } from '../clock.js';
import { deckUp } from './waves.js';

const MAX_RING = 6;
const LABEL_HEIGHT = 0.045; // share of the view's height: labels keep one size at any zoom
const RING_FACING = new THREE.Vector3(0, 0, 1); // RingGeometry lies in the XY plane
const TURN_EASE = 0.2; // share of the turn toward the walking direction done each frame
const WALK_BLEND = 0.15; // how fast limbs start and stop swinging
const STILL = 0.004; // a step shorter than this (per unit of size) counts as standing still
const HURT_GLOW = 0x5a0c0c;
const FLY_HEIGHT = 3; // blocks above the ground, rooftops and treetops at cruising height: 9 m
const KERB_EASE = 0.3; // share of the way up onto (or down off) a kerb the feet go each frame
const IN_WATER = new Set(['wadeIn', 'climbOut', 'swim', 'row']); // steps that are a walk where the tide has left the sand dry
const AT_WATER = 0.15; // blocks above the water at which someone is in it, for the ripples
const BOX = new THREE.BoxGeometry(1, 1, 1); // shared by every block boat and pin, never disposed

const theme = { ink: '#201b17', paper: '#eee6d8', accent: '#1547c5' };
function refreshTheme() {
  const css = getComputedStyle(document.documentElement);
  for (const k of Object.keys(theme)) theme[k] = css.getPropertyValue('--' + k).trim() || theme[k];
}

function smoothBoat() {
  const boat = new THREE.Group();
  for (const { geometry, colour, lined } of boatShapes()) {
    const mesh = new THREE.Mesh(geometry, boatMaterial());
    mesh.material.color.copy(vivid(colour));
    boat.add(mesh);
    if (lined) boat.add(outlineOf(mesh, FIGURE_LINE));
  }
  return boat;
}

// One material per colour.
function blockBoat() {
  const boat = new THREE.Group();
  const materials = new Map();
  for (const part of BOAT_PARTS) {
    if (!materials.has(part.colour))
      materials.set(part.colour, new THREE.MeshLambertMaterial({ color: part.colour }));
    const mesh = new THREE.Mesh(BOX, materials.get(part.colour));
    mesh.scale.set(...part.size);
    mesh.position.set(...part.at);
    boat.add(mesh);
  }
  return boat;
}

// One figure: a group at the feet holding the boat (hidden on land) and the body (a mesh per part). Arms and legs hang from
// joints so they can swing; the body rises onto the boat's floor on water.
const ease = (v) => {
  const s = Math.max(0, Math.min(1, v));
  return s * s * (3 - 2 * s);
};

// A map pin: a thin beacon standing on the spot and a head marker on top, in the character's colour.
function makePin(c) {
  const pin = new THREE.Group();
  const material = new THREE.MeshLambertMaterial();
  const beacon = new THREE.Mesh(BOX, material);
  beacon.scale.set(...PIN.beacon);
  beacon.position.y = PIN.beacon[1] / 2;
  const head = new THREE.Mesh(new THREE.OctahedronGeometry(PIN.head), material);
  head.position.y = PIN.beacon[1] + PIN.head;
  for (const mesh of [beacon, head]) mesh.userData.character = c;
  pin.add(beacon, head);
  pin.visible = false;
  return { pin, pinMaterial: material, pinMeshes: [beacon, head] };
}

function makeFigure(c) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const smooth = artStyle() === 'smooth';
  const boat = smooth ? smoothBoat() : blockBoat();
  boat.visible = false;
  for (const mesh of boat.children) mesh.userData.character = c;
  const { pin, pinMaterial, pinMeshes } = makePin(c);
  // rings spreading on the water round anyone in it
  const ripple = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.36, 24),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }),
  );
  ripple.rotation.x = -Math.PI / 2;
  ripple.visible = false;
  root.add(body, boat, pin, ripple);
  const materials = {};
  const joints = new Map(); // 'leg-1' → joint group
  const hair = hairstyleOf(c.name);
  for (const part of personParts(smooth)) {
    if (part.hair && part.hair !== hair) continue;
    const mesh = new THREE.Mesh(part.geometry, (materials[part.role] ||= personMaterial(smooth, part.role)));
    mesh.userData.character = c;
    const drawn = smooth && part.lined ? [mesh, outlineOf(mesh, FIGURE_LINE)] : [mesh];
    if (!part.pivot) {
      body.add(...drawn);
      continue;
    }
    const key = part.pivot + part.side;
    if (!joints.has(key)) {
      const joint = new THREE.Group();
      joint.position.y = PIVOT_Y[part.pivot];
      joint.userData = { pivot: part.pivot, side: part.side };
      joints.set(key, joint);
      body.add(joint);
    }
    joints.get(key).add(...drawn);
  }
  const meshes = [];
  body.traverse((o) => o.isMesh && meshes.push(o));
  return {
    root,
    body,
    boat,
    pin,
    pinMaterial,
    pinMeshes,
    ripple,
    smooth,
    materials,
    joints: [...joints.values()],
    meshes,
    colourKey: '',
  };
}

// A unit vector along the ground at a spot with this `up`, turned by `angle`.
function groundDirection(up, angle) {
  const ref = Math.abs(up.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const a = new THREE.Vector3().crossVectors(up, ref).normalize();
  const b = new THREE.Vector3().crossVectors(up, a);
  return a.multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle));
}

function flatRing(inner, outer, colour, opacity) {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 28),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, side: THREE.DoubleSide }),
  );
  return mesh;
}

// Name · tier in the map label style: paper text with an ink outline.
function labelSprite(text) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = '600 28px "IBM Plex Mono", monospace';
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(text).width) + 16;
  canvas.height = 40;
  ctx.font = font;
  ctx.lineWidth = 6;
  ctx.strokeStyle = theme.ink;
  ctx.fillStyle = theme.paper;
  ctx.strokeText(text, 8, 29);
  ctx.fillText(text, 8, 29);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map, depthTest: false, transparent: true, sizeAttenuation: false }),
  );
  sprite.scale.set((LABEL_HEIGHT * canvas.width) / canvas.height, LABEL_HEIGHT, 1);
  sprite.center.set(0.5, 0);
  sprite.renderOrder = 2; // labels stay readable in front of buildings
  sprite.userData.text = text;
  return sprite;
}

function disposeObject(o) {
  o.geometry?.dispose();
  o.material.map?.dispose();
  o.material.dispose();
}

export function createCharacters(scene) {
  refreshTheme();
  document.addEventListener(THEME_EVENT, refreshTheme);
  const group = new THREE.Group();
  scene.add(group);
  const entries = new Map(); // character → { figure, ring, at (on still water), drawn (on the waves), up, face, walk }
  const selectedRing = flatRing(0.5, 0.62, theme.accent, 1);
  const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), new THREE.MeshBasicMaterial());
  const labels = new Map(); // character → label sprite
  // Galaxy, Universe and Multiverse have no lights of their own; there the figures bring a soft one.
  const ownLight = new THREE.HemisphereLight(0xffffff, 0x5a5a66, 2.2);
  let litLayer = null;
  group.add(selectedRing, marker, ownLight);

  function entryFor(c) {
    if (!entries.has(c)) {
      const figure = makeFigure(c);
      const ring = flatRing(0.34, 0.42, 0xffffff, 0.6);
      group.add(figure.root, ring);
      entries.set(c, { figure, ring, at: null, face: null, walk: 0, kerb: 0 });
    }
    return entries.get(c);
  }

  // Lay a ring flat on the ground at `at`, facing `up`.
  function lay(ring, at, up, lift, scale) {
    ring.position.copy(at).addScaledVector(up, lift);
    ring.quaternion.setFromUnitVectors(RING_FACING, up);
    ring.scale.setScalar(scale);
  }

  const basis = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  // Moves the figure toward its tile and turns it to face where it is going (or its idle way when standing).
  // Puts the figure part-way along its step (game/motion.js), up in the air while flying, and turns it to face where
  // the step goes (or its opponent in a fight). Returns what the pose needs to know.
  function place(c, e, layer, size, now) {
    const at = stepPosition(c, now);
    const target = layer.stand(c.x, c.y);
    const start = at.moving ? layer.stand(at.fromX, at.fromY) : target;
    const fresh = !e.at;
    const before = e.at;
    const up = target.up;
    if (layer.solids) e.at = onStreet(c, e, layer, at, start.at.y, target.at.y, now);
    else {
      e.at = start.at.clone().lerp(target.at, at.k);
      e.at.addScaledVector(up, flightHeight(c, now) * FLY_HEIGHT * (size / STREET_FIGURE_SIZE));
    }
    // the way they are going: on a street, where the path really takes them (it may bend round a lamp)
    const step = layer.solids && before ? e.at.clone().sub(before) : target.at.clone().sub(start.at);
    const along = step.addScaledVector(up, -step.dot(up)); // the step's part along the ground
    const moving = at.moving && along.length() > STILL * size;
    const foe = c.act?.kind === 'fight' ? c.act.foe : null;
    if (foe) {
      const there = layer.stand(foe.x, foe.y).at.clone().sub(e.at);
      if (there.lengthSq() > 1e-6) e.face = there.addScaledVector(up, -there.dot(up)).normalize();
    } else if (moving) e.face = along.normalize();
    else if (!e.face) e.face = groundDirection(up, idleTurn(c.name));
    e.face.addScaledVector(up, -e.face.dot(up)).normalize(); // stay level as the ground curves (globes)
    e.walk += ((moving ? 1 : 0) - e.walk) * WALK_BLEND;
    const flying = c.act?.kind === 'fly';
    const rowStep = at.moving && c.step?.motion === 'row';
    const leaving = rowStep && Boolean(start.water) && !target.water; // stepping out of the boat onto land
    const boarding = rowStep && !start.water && Boolean(target.water); // stepping down into the boat
    const rowing = (Boolean(target.water) || leaving) && !swims(c) && !flying;
    e.figure.boat.visible = rowing;
    // how far seated: down into the boat on the way in, up and out on the way out
    const seat = boarding ? ease((at.k - 0.85) / 0.15) : leaving ? 1 - ease(at.k / 0.12) : 1;
    // the water's surface under the figure, in its own (scaled) units, for the boat and the ripples
    const waterAt = target.water ? target.at : start.water ? start.at : null;
    const waterline = waterAt ? waterAt.clone().sub(e.at).dot(up) / size : 0;
    // the waves carry whoever is in the water, and the boat; only what is drawn, or the camera would bob with them
    const waves = flying ? null : layer.ride?.(at.x + 0.5, at.y + 0.5);
    const tilted = (e.up = waves ? deckUp(waves) : up);
    e.drawn = waves ? e.at.clone().addScaledVector(up, waves.rise) : e.at;
    const root = e.figure.root;
    const ahead = e.face.clone().addScaledVector(tilted, -e.face.dot(tilted)).normalize();
    basis.makeBasis(new THREE.Vector3().crossVectors(tilted, ahead), tilted, ahead);
    turn.setFromRotationMatrix(basis);
    if (fresh) root.quaternion.copy(turn);
    else root.quaternion.slerp(turn, TURN_EASE);
    root.position.copy(e.drawn);
    root.scale.setScalar(size);
    // the boat stays out on the water while its rower steps in or out of it
    const moored = boarding ? c.spot : leaving ? c.step.path?.[0] : null;
    e.figure.boat.position.set(0, waterline, 0);
    if (moored) {
      const spot = tileToWorld(moored[0] - 0.5, moored[1] - 0.5);
      e.figure.boat.position
        .set(spot.x, waterAt.y + (layer.ride?.(...moored)?.rise ?? 0), spot.z)
        .sub(e.drawn)
        .applyQuaternion(turn.copy(root.quaternion).invert())
        .divideScalar(size);
    }
    const swimming = Boolean(target.water) && swims(c) && !flying;
    const inWater = !layer.solids || (waterAt && e.at.y - waterAt.y < AT_WATER);
    const wet = Boolean(waterAt) && !flying && inWater && (rowing || swims(c));
    return { at, rowing, swimming, seat, waterline, wet, isDry: !waterAt };
  }

  // Where someone on a street is: on their way round what stands there, up on kerbs, climbing a bank before its edge
  // and dropping after it; in the air, clear of everything below and beside them. On smooth ground (`walkAt`) their feet
  // follow its slopes; a step onto or off something built goes from the ground's own height there.
  function onStreet(c, e, { solids, walkAt }, at, fromY, toY, now) {
    e.kerb += (solids.kerbAt(at.x + 0.5, at.y + 0.5) - e.kerb) * KERB_EASE;
    const ground = feetOn(walkAt, c, at, fromY, toY) + e.kerb;
    const [skyFrom, skyTo] = [solids.skyAt(at.fromX, at.fromY), solids.skyAt(c.x, c.y)];
    const sky = skyFrom + (skyTo - skyFrom) * at.k + FLY_HEIGHT;
    const { x, z } = tileToWorld(at.x, at.y);
    return new THREE.Vector3(x, ground + (sky - ground) * flightHeight(c, now), z);
  }

  function feetOn(walkAt, c, at, fromY, toY) {
    if (!walkAt) return stepHeight(at.moving ? c.step : null, at.k, fromY, toY);
    const here = [at.x + 0.5, at.y + 0.5];
    if (!at.moving) return walkAt(...here) ?? toY;
    const path = c.step.path ?? [[at.fromX + 0.5, at.fromY + 0.5], [c.x + 0.5, c.y + 0.5]]; // prettier-ignore
    const [from, to] = [walkAt(...path[0]), walkAt(...path.at(-1))];
    const onGround = from !== null && to !== null && c.step.over === undefined;
    return (onGround ? walkAt(...here) : null) ?? stepHeight(c.step, at.k, from ?? fromY, to ?? toY);
  }

  // The body and limbs for what the character is doing (game/poses.js). In a boat the figure sits: legs straight out
  // in front, arms rowing. A swimmer in the water swims even while waiting.
  function pose(c, e, { at, rowing, swimming, seat, waterline, wet, isDry }, now, seconds) {
    const body = e.figure.body;
    const ripple = e.figure.ripple;
    ripple.visible = wet;
    if (wet) {
      const spread = (seconds * 0.8) % 1; // one ring spreading and fading, then the next
      ripple.position.y = waterline + 0.01;
      ripple.scale.setScalar(1 + spread * 1.2);
      ripple.material.opacity = 0.5 * (1 - spread);
    }
    if (rowing) {
      // sitting down into the boat, or standing up out of it, as the seat share says
      body.position.set(0, seatedDrop() * seat, SEAT.z * seat);
      body.rotation.set(0, 0, 0);
      for (const { rotation, userData } of e.figure.joints) {
        const swing = limbSwing(
          seconds,
          userData.side,
          userData.pivot,
          userData.pivot === 'leg' ? 1 - seat : 1,
        );
        rotation.x =
          userData.pivot === 'leg' ? SEAT.legTurn * seat + swing : swing * (at.moving ? 1 : e.walk);
      }
      return;
    }
    const a = c.act;
    const share = a ? Math.max(0, Math.min(1, (now - a.start) / Math.max(1, a.until - a.start))) : 0;
    const step = at.moving && (isDry && IN_WATER.has(c.step.motion) ? 'walk' : c.step.motion);
    const motion = step || (swimming ? 'swim' : null);
    const p = poseFor({ act: a, motion, k: at.k, share, t: seconds, walk: e.walk });
    body.position.set(0, p.drop, flatShift(p.pitch));
    body.rotation.set(p.pitch, p.twist, 0);
    for (const { rotation, userData } of e.figure.joints) {
      const [left, right] = userData.pivot === 'arm' ? p.arms : p.legs;
      const isLeft = userData.pivot === 'arm' ? userData.side > 0 : userData.side < 0; // see FIGURE_PARTS
      rotation.x = isLeft ? left : right;
    }
  }

  function paint(e, look) {
    const key = look.cloth + look.skin + look.hair + look.hurt;
    if (e.figure.colourKey === key) return;
    e.figure.colourKey = key;
    const colours = figureColours(look);
    for (const [role, material] of Object.entries(e.figure.materials)) {
      material.color.copy(personColour(e.figure.smooth, colours[role]));
      material.emissive.set(look.hurt ? HURT_GLOW : 0x000000);
    }
    e.figure.pinMaterial.color.set(look.cloth);
    e.figure.pinMaterial.emissive.set(look.hurt ? HURT_GLOW : 0x000000);
  }

  // Figure on the street, map pin above it.
  function showAs(e, pinned) {
    e.figure.pin.visible = pinned;
    e.figure.body.visible = !pinned;
    if (pinned) e.figure.boat.visible = false;
  }

  function remove(...objects) {
    group.remove(...objects);
    objects.forEach(disposeObject);
  }

  function dropLabel(c) {
    remove(labels.get(c));
    labels.delete(c);
  }

  function drop(c) {
    const e = entries.get(c);
    group.remove(e.figure.root);
    e.figure.root.traverse((o) => o.material?.dispose()); // the parts' shapes are shared and stay
    e.figure.ripple.geometry.dispose();
    e.figure.pinMeshes[1].geometry.dispose();
    remove(e.ring);
    entries.delete(c);
    if (labels.has(c)) dropLabel(c);
  }

  function syncLabel(c, show, e, size) {
    const text = c.name + ' · ' + TIERS[c.t].name;
    let label = labels.get(c);
    if (label && (!show || label.userData.text !== text)) {
      dropLabel(c);
      label = null;
    }
    if (!show) return;
    if (!label) {
      label = labelSprite(text);
      labels.set(c, label);
      group.add(label);
    }
    label.position.copy(e.drawn).addScaledVector(e.up, 1.75 * size);
  }

  // `c` as the layer sees them: a street's scene has its own origin, `[ox, oy]` in the street tiles people stand on.
  function inScene(c, [ox, oy]) {
    if (!ox && !oy) return c;
    const moved = ({ x, y, ...rest }) => ({ ...rest, x: x - ox, y: y - oy });
    const spot = (p) => p && [p[0] - ox, p[1] - oy];
    const { step, act } = c;
    return {
      ...moved(c),
      spot: spot(c.spot),
      step: step && { ...moved(step), path: step.path?.map(spot) },
      act: act?.foe ? { ...act, foe: moved(act.foe) } : act,
    };
  }

  // Called every frame: adds, moves and removes figures to match the current view's characters.
  function sync(view, layer) {
    if (layer !== litLayer) {
      let lit = false;
      layer.world.traverse((o) => (lit ||= Boolean(o.isLight)));
      ownLight.visible = !lit;
      litLayer = layer;
    }
    const ground = layer.people ?? layer; // where they stand
    const t = performance.now() / 1000;
    const now = worldTime();
    const alive = new Set(characters().filter(isUp)); // the rest are far off
    for (const c of [...entries.keys()]) if (!alive.has(c)) drop(c);

    selectedRing.visible = marker.visible = false;
    for (const c of alive) {
      const e = entryFor(c);
      const size = layer.size;
      const here = inScene(c, ground.origin ?? [0, 0]);
      const how = place(here, e, ground, size, now);
      showAs(e, usesPin(view.L));
      pose(here, e, how, now, t + c.x * 0.37); // offset so walkers don't step in time

      const colour = colourOf(c);
      paint(e, lookOf(c.name, colour, c.hurt));
      const ring = clamp(c.t - BASE[view.L], 0, MAX_RING); // bigger ring = stronger than this layer's base tier
      lay(e.ring, e.drawn, e.up, 0.02, size * (1 + ring * 0.18));
      e.ring.material.color.set(colour);

      if (c === state.selected) {
        selectedRing.visible = true;
        selectedRing.material.color.set(theme.accent);
        lay(selectedRing, e.drawn, e.up, 0.03, size);
      }
      if (c === state.controlled) {
        marker.visible = true;
        marker.material.color.set(theme.paper);
        marker.position.copy(e.drawn).addScaledVector(e.up, (1.7 + (state.frame % 2) * 0.06) * size);
        marker.scale.setScalar(size);
      }
      syncLabel(c, c === state.selected || c === state.controlled, e, size);
    }
  }

  // Empty the group when the layer changes, so nobody glides across from the last view.
  function clear() {
    for (const c of [...entries.keys()]) drop(c);
  }

  // Every part of every figure, so clicking any part of a character picks them.
  const bodies = () =>
    [...entries.values()].flatMap((e) =>
      e.figure.pin.visible
        ? e.figure.pinMeshes
        : e.figure.boat.visible
          ? [...e.figure.meshes, ...e.figure.boat.children]
          : e.figure.meshes,
    );

  // Where a character is, or null; on still water, for the camera.
  const placeOf = (c) => entries.get(c)?.at ?? null;

  return { sync, clear, bodies, placeOf };
}
