// The animals and birds of a natural street in 3D: one InstancedMesh per part of each kind, moved every frame from the
// shared live herds and flocks (ui/traffic.js). Both styles draw the same boxes (game/animals.js, game/birds.js): plain, or
// rounded and outlined. Nothing here can be clicked: no userData.pick, so clicks pass through to the street below.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { W } from '../../game/world.js';
import { ANIMALS } from '../../game/animals.js';
import { animalSpot } from '../../game/wildlife.js';
import { BIRDS } from '../../game/birds.js';
import { mixColour } from '../../game/dayNight.js';
import { liveTraffic } from '../traffic.js';
import { outlineOf, toon, vivid } from './toon.js';

const LINE = 0.008; // outline width, blocks
const DARK = '#2b2522';
const STRIDE = { walk: 0.45, run: 0.75 }; // how far the legs swing, radians
const FEW = 0.02; // blocks: parts thinner than this get no outline, which would swallow them

// What each part of an animal wears, from its coat.
export const COLOURS = {
  coat: (a) => a.coat,
  legs: (a) => mixColour(a.coat, DARK, 0.35),
  tail: (a) => mixColour(a.coat, '#ffffff', 0.35),
  dark: () => DARK,
  horn: (a) => a.horn ?? DARK,
};

function shapeOf({ size, at, tilt = 0, pivot = [0, 0, 0] }, smooth) {
  const shape = smooth
    ? new RoundedBoxGeometry(...size, 2, 0.45 * Math.min(...size))
    : new THREE.BoxGeometry(...size);
  return shape.rotateX(tilt).translate(...at.map((v, k) => v - pivot[k]));
}

// The meshes of `creatures` that share `parts`, coloured by colourOf(creature, role). Returns place(i, body, turnOf): puts
// number i where the matrix `body` says, each jointed part turned by turnOf(part), a matrix about its joint.
export function creatureMeshes(group, parts, creatures, colourOf, smooth) {
  const drawn = parts.map((part) => {
    const mesh = new THREE.InstancedMesh(
      shapeOf(part, smooth),
      smooth ? toon() : new THREE.MeshLambertMaterial(),
      creatures.length,
    );
    mesh.frustumCulled = false; // the instances move; the first bounds would soon be wrong
    creatures.forEach((a, i) => {
      const colour = colourOf(a, part.role);
      mesh.setColorAt(i, smooth ? vivid(colour) : new THREE.Color(colour));
    });
    group.add(mesh);
    if (smooth && Math.min(...part.size) > FEW) {
      const line = outlineOf(mesh, LINE);
      line.frustumCulled = false;
      group.add(line);
    }
    return { part, mesh };
  });
  const placed = new THREE.Matrix4();
  return (i, body, turnOf) => {
    for (const { part, mesh } of drawn) {
      if (part.joint) placed.multiplyMatrices(body, turnOf(part).setPosition(...part.pivot));
      mesh.setMatrixAt(i, part.joint ? placed : body);
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}

const turn = new THREE.Matrix4(),
  tip = new THREE.Matrix4();

export function animalTurn(a) {
  const { run, hops, bend } = ANIMALS[a.kind];
  const isRunning = a.pace > run / 2;
  const stride = a.pace ? (isRunning ? STRIDE.run : STRIDE.walk) : 0;
  const beat = a.gone * (isRunning ? 7 : 14);
  return ({ joint, side }) =>
    // a rabbit's legs go together
    turn.makeRotationX(joint === 'neck' ? a.down * bend : Math.sin(beat) * stride * (hops ? 1 : side));
}

const FOLDED = 1.45; // radians a wing swings back to lie along the body on the ground...
const TUCKED = new THREE.Vector3(0.7, 1, 0.7); // ...where it takes less room
const GLIDE = 0.12; // radians a wing is held up in a glide
const BANK = 0.3; // how far a soaring bird leans into its circle
const LEGS_UP = 1.4;
function birdTurn(b) {
  const { beat } = BIRDS[b.kind];
  const flap = beat ? Math.sin(b.phase * beat * 2 * Math.PI) * 0.75 : GLIDE;
  return ({ joint, side }) => {
    if (joint === 'leg') return turn.makeRotationX(b.isUp ? LEGS_UP : 0);
    if (b.isUp) return turn.makeRotationZ(side * flap);
    return turn.makeRotationY(side * FOLDED).scale(TUCKED);
  };
}

// How high off the ground a leap carries it.
const leapOf = (a) => {
  const { run, hops } = ANIMALS[a.kind];
  if (!a.pace || (!hops && a.pace < run / 2)) return 0;
  return Math.abs(Math.sin(a.gone * (hops ? 9 : 3.5))) * 0.06;
};

// `walkAt(x, y)`: the height of the smooth ground, where there is one.
export function wildlifeGroup(rows, walkAt, smooth) {
  const group = new THREE.Group();
  group.userData.keepSolid = true; // stays solid in the underground view
  let shown = null,
    herds = [],
    flocks = [];
  const byKind = (creatures, partsOf, colourOf) =>
    [...Map.groupBy(creatures, (a) => a.kind)].map(([kind, list]) => ({
      list,
      place: creatureMeshes(group, partsOf(kind), list, colourOf, smooth),
    }));
  const show = (live) => {
    shown = live.wildlife;
    herds = byKind(live.wildlife.animals, (kind) => ANIMALS[kind].parts, (a, role) => COLOURS[role](a)); // prettier-ignore
    flocks = byKind(
      live.birds.birds,
      (kind) => BIRDS[kind].parts,
      (b, role) => BIRDS[b.kind][role],
    );
  };
  const body = new THREE.Matrix4();
  // the models face +z; a heading on the map (x east, y south) is `face`
  const stand = (x, y, h, face) =>
    body.makeRotationY(Math.PI / 2 - face).setPosition(x - W / 2, h, y - rows / 2);
  const update = () => {
    const live = liveTraffic();
    if (!shown && live?.wildlife) show(live); // the herds are made after the ground they stand on
    if (!shown || shown !== live?.wildlife) return; // on the way to another street
    for (const { list, place } of herds)
      list.forEach((a, i) => {
        const { x, y } = animalSpot(a);
        const ground = walkAt?.(x, y) ?? shown.solids.groundOf[a.i];
        place(i, stand(x, y, ground + leapOf(a), a.face), animalTurn(a));
      });
    for (const { list, place } of flocks)
      list.forEach((b, i) => {
        stand(b.x, b.y, b.isUp ? b.h : (walkAt?.(b.x, b.y) ?? b.h), b.face);
        if (b.peck) body.multiply(tip.makeRotationX(b.peck * 0.7));
        else if (b.flock.isSoaring) body.multiply(tip.makeRotationZ(-BANK));
        place(i, body, birdTurn(b));
      });
  };
  group.userData.tick = update;
  return group;
}
