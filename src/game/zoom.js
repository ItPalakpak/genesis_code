// How two places in the world relate, for the camera that flies between them (ui/three/scene.js). Pure: no DOM.
import { NAMES, W } from './world.js';
const sameTile = (a, b) => a.x === b.x && a.y === b.y;
const startsWith = (path, head) => head.length < path.length && head.every((p, i) => sameTile(p, path[i]));

// The crossing from one place { root, path } to another: 'in' when the new realm lies inside the old one, 'out' when
// it holds it, with the tile that leads from the outer map to the inner realm. Null when neither holds the other
// (a neighbouring street, another multiverse, the same realm redrawn): then there is no way to fly.
export function crossing(from, to) {
  if (from.root !== to.root) return null;
  const tileOf = ({ x, y }) => ({ x, y });
  if (startsWith(to.path, from.path)) return { way: 'in', tile: tileOf(to.path[from.path.length]) };
  if (startsWith(from.path, to.path)) return { way: 'out', tile: tileOf(from.path[to.path.length]) };
  return null;
}

// What the wheel may enter on each layer: things you can see, not the empty space between them (Z enters any tile).
// On a planet and in a multiverse every tile is part of something, so there the tile under the pointer counts.
const THINGS = {
  2: [NAMES.planet],
  3: [NAMES.star],
  4: [NAMES.clus, NAMES.fil],
};
export const isSolidMap = (layer) => !THINGS[layer];
export const thingsOn = (view) =>
  view.g.flatMap((cell, i) =>
    !cell.erased && THINGS[view.L]?.includes(cell.n) ? [{ x: i % W, y: Math.floor(i / W) }] : [],
  );

const PUSH = 300; // wheel travel past a layer's limit that crosses to the next: about 3 notches
const PAUSE = 600; // ms without scrolling after which the push starts over

// Counts how far the wheel is pushed against a layer's limit. add(delta, at, now): `delta` in pixels (negative =
// inwards), `at` = { near, far }, whether the camera is at either limit. Returns 'in' or 'out' when it gives way.
export function wheelPush() {
  let travel = 0;
  let last = -Infinity;
  return {
    reset: () => (travel = 0),
    add(delta, at, now) {
      const against = delta < 0 ? at.near : at.far;
      if (now - last > PAUSE || !against || Math.sign(travel) === -Math.sign(delta)) travel = 0;
      last = now;
      if (!against) return null;
      travel += delta;
      if (Math.abs(travel) < PUSH) return null;
      travel = 0;
      return delta < 0 ? 'in' : 'out';
    },
  };
}
