// The animals of a natural street in 3D: one InstancedMesh per part of each kind, moved every frame from the shared live
// herds (ui/traffic.js). Both styles draw the same boxes (game/animals.js): plain, or rounded and outlined. Nothing here
// can be clicked: no userData.pick, so clicks pass through to the street below.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { W } from '../../game/world.js';
import { ANIMALS } from '../../game/animals.js';
import { animalSpot } from '../../game/wildlife.js';
import { mixColour } from '../../game/dayNight.js';
import { liveTraffic } from '../traffic.js';
import { outlineOf, toon, vivid } from './toon.js';

const LINE = 0.008; // outline width, blocks
const DARK = '#2b2522';
const STRIDE = { walk: 0.45, run: 0.75 }; // how far the legs swing, radians
const FEW = 0.02; // blocks: parts thinner than this get no outline, which would swallow them

// What each part of an animal wears, from its coat.
const COLOURS = {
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

function herdMeshes(group, kind, animals, smooth) {
  const { parts, run, hops, bend } = ANIMALS[kind];
  const drawn = parts.map((part) => {
    const mesh = new THREE.InstancedMesh(
      shapeOf(part, smooth),
      smooth ? toon() : new THREE.MeshLambertMaterial(),
      animals.length,
    );
    mesh.frustumCulled = false; // the instances move; the first bounds would soon be wrong
    animals.forEach((a, i) => {
      const colour = COLOURS[part.role](a);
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
  const turn = new THREE.Matrix4(),
    placed = new THREE.Matrix4();
  // `body` puts an animal where it stands
  return (a, i, body) => {
    const isRunning = a.pace > run / 2;
    const stride = a.pace ? (isRunning ? STRIDE.run : STRIDE.walk) : 0;
    const beat = a.gone * (isRunning ? 7 : 14);
    for (const { part, mesh } of drawn) {
      if (!part.joint) mesh.setMatrixAt(i, body);
      else {
        const side = hops ? 1 : part.side; // a rabbit's legs go together
        const angle = part.joint === 'neck' ? a.down * bend : Math.sin(beat) * stride * side;
        placed.multiplyMatrices(body, turn.makeRotationX(angle).setPosition(...part.pivot));
        mesh.setMatrixAt(i, placed);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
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
    herds = [];
  const show = (wildlife) => {
    shown = wildlife;
    herds = [...Map.groupBy(wildlife.animals, (a) => a.kind)].map(([kind, animals]) => ({
      animals,
      place: herdMeshes(group, kind, animals, smooth),
    }));
  };
  const body = new THREE.Matrix4();
  const update = () => {
    const wildlife = liveTraffic()?.wildlife;
    if (!shown && wildlife) show(wildlife); // the herds are made after the ground they stand on
    if (!shown || shown !== wildlife) return; // on the way to another street
    for (const { animals, place } of herds)
      animals.forEach((a, i) => {
        const { x, y } = animalSpot(a);
        const ground = walkAt?.(x, y) ?? shown.solids.groundOf[a.i];
        // the model faces +z; its heading on the map (x east, y south) is a.face
        body.makeRotationY(Math.PI / 2 - a.face).setPosition(x - W / 2, ground + leapOf(a), y - rows / 2);
        place(a, i, body);
      });
  };
  group.userData.tick = update;
  return group;
}
