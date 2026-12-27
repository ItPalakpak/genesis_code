// How two places in the world relate, for the camera that flies between them (ui/three/scene.js). Pure: no DOM.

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
