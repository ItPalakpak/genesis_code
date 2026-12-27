// Keeps trees out of everything built: marks the park tiles where a crown would grow into elevated railways and their
// trains, stations, highways, street lamps, traffic lights or subway entrances as `noTree`. Crowns beside buildings are
// drawn in instead (solids.js plantStand). Big and giant trees need every tile under them free of the mark (space.js).
import { W, NAMES, streetFrame, streetLayout } from './world.js';
import { elevatedLines, elevatedBoxes, stationBuildingBoxes, BANDS } from './elevated.js';
import { streetHighways, highwayBoxes } from './highways.js';
import { streetSubway, subwayBoxes } from './subway.js';
import { streetRoads } from './roads.js';

const CROWN = 1.35; // tiles from its trunk an ordinary tree's crown may reach
const TALLEST = 6; // blocks: the tallest ordinary tree (5.3), and a little air
const KNEE = 0.3; // blocks: kerbs, paint and paving under a tree are no matter
const NEXT_DOOR = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [dx, dy])).filter(([dx, dy]) => dx || dy);
const known = new WeakMap(); // a street's ground → { boxes, hasRamps } of its highways: its neighbours all ask for them
function highwaysOf({ g, seed }, civ) {
  if (!known.has(g)) {
    const hw = streetHighways(g, seed, civ);
    const isEmpty =
      !hw.roads.length && !hw.coastalRoads.length && !hw.ramps.length && !hw.coastalCurves.length;
    const boxes = isEmpty ? [] : highwayBoxes(hw, g, seed, 0).boxes;
    // only what a tree could grow into
    known.set(g, {
      boxes: boxes.filter((b) => b.y < TALLEST && b.y + b.h > KNEE),
      hasRamps: hw.ramps.length > 0,
    });
  }
  return known.get(g);
}

// `beside(dx, dy)`: the ground of a street next door as { g, seed }, or null; (0, 0) is this street's own, as they see it.
export function clearOfTrees(g, seed, civ, beside = () => null) {
  if (civ === null || civ === undefined) return g;
  const rows = g.length / W;
  const taken = new Uint8Array(g.length);
  const posts = new Set(); // tiles a tall pier or post stands on, where not even grass has room
  // `ox`, `oz`: how far the box's own street lies from this one, in tiles
  const take = (b, ox = 0, oz = 0) => {
    if (b.y > TALLEST || b.y + b.h < KNEE) return;
    const [bx, bz] = [b.x + ox, b.z + oz];
    const half = Math.max(b.w, b.d) + CROWN;
    if (bx < -half || bz < -half || bx > W + half || bz > rows + half) return;
    const cos = Math.abs(Math.cos(b.yaw ?? 0)),
      sin = Math.abs(Math.sin(b.yaw ?? 0));
    const rx = (cos * b.w + sin * b.d) / 2 + CROWN,
      rz = (sin * b.w + cos * b.d) / 2 + CROWN;
    // a tree stands in the middle of its tile
    const [x1, y1] = [Math.min(W - 1, bx + rx - 0.5), Math.min(rows - 1, bz + rz - 0.5)];
    for (let y = Math.max(0, Math.ceil(bz - rz - 0.5)); y <= y1; y++)
      for (let x = Math.max(0, Math.ceil(bx - rx - 0.5)); x <= x1; x++) taken[y * W + x] = 1;
    if (b.y < KNEE && b.h > TALLEST && bx >= 0 && bx < W) posts.add(Math.floor(bz) * W + Math.floor(bx));
  };
  const lines = elevatedLines(g, seed, civ);
  for (const line of lines) {
    // the room its trains pass through, from end to end
    const [low, high] = BANDS[line.kind];
    const [from, to] = [line.startK ?? 0, line.endK ?? line.length];
    const [along, across] = [(from + to) / 2, line.road + line.width / 2];
    const [x, z, w, d] = line.axis === 'ns' ? [across, along, 2, to - from] : [along, across, to - from, 2];
    take({ x, z, w, d, y: low, h: high - low });
  }
  // an interchange's ramps and piers are drawn by one street, but stand on its neighbours' ground too
  const own = highwaysOf(beside(0, 0) ?? { g, seed }, civ);
  for (const b of own.boxes) take(b);
  for (const [dx, dy] of own.hasRamps ? NEXT_DOOR : []) {
    const near = beside(dx, dy);
    if (near) for (const b of highwaysOf(near, civ).boxes) take(b, dx * W, dy * rows);
  }
  const subway = streetSubway(g, seed, civ);
  for (const list of [
    elevatedBoxes(lines, 0),
    stationBuildingBoxes(lines, 0),
    subway.lines.length ? subwayBoxes(subway, 0) : [],
    streetRoads(g, seed).boxes,
  ])
    for (const b of list) take(b);

  const frame = streetFrame(seed);
  // over a road there may be lamps, lines and decks
  const isTakenNextDoor = (x, y) =>
    ['bld', 'road'].includes(streetLayout(frame, frame.gx0 + x, frame.gy0 + y));
  return g.map((cell, i) => {
    if (cell.n !== NAMES.grass) return cell;
    if (posts.has(i)) return { ...cell, noTree: true, noPlant: true };
    if (cell.noTree) return cell;
    const [x, y] = [i % W, Math.floor(i / W)];
    const isEdge = x === 0 || y === 0 || x === W - 1 || y === rows - 1;
    const reachesNextDoor =
      isEdge &&
      [-1, 0, 1].some((dy) =>
        [-1, 0, 1].some((dx) => {
          const [nx, ny] = [x + dx, y + dy];
          return (nx < 0 || ny < 0 || nx >= W || ny >= rows) && isTakenNextDoor(nx, ny);
        }),
      );
    return taken[i] || reachesNextDoor ? { ...cell, noTree: true } : cell;
  });
}
