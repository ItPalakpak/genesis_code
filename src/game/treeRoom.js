// Keeps trees out of everything built: marks the park tiles where a crown would grow into elevated railways and their
// trains, stations, highways, street lamps, traffic lights or subway entrances as `noTree`. Crowns beside buildings are
// drawn in instead (solids.js plantStand). Big and giant trees need every tile under them free of the mark (space.js).
import { W, NAMES, streetFrame, streetLayout } from './world.js';
import { elevatedLines, elevatedBoxes, stationBuildingBoxes, BANDS } from './elevated.js';
import { streetHighways } from './highways.js';
import { streetSubway, subwayBoxes } from './subway.js';
import { streetRoads } from './roads.js';

const CROWN = 1.35; // tiles from its trunk an ordinary tree's crown may reach
const TALLEST = 6; // blocks: the tallest ordinary tree (5.3), and a little air
const KNEE = 0.3; // blocks: kerbs, paint and paving under a tree are no matter
const RAMP_SIDE = 0.8; // tiles from a ramp's middle its deck and piers reach
const DECK_LEGS = 2.55; // ...and from a main deck's middle to the legs at its edges

// Runs after clearUnderHighways (highways.js), which sees to the main decks and their piers.
export function clearOfTrees(g, seed, civ) {
  if (civ === null || civ === undefined) return g;
  const rows = g.length / W;
  const taken = new Uint8Array(g.length);
  const bare = new Set(); // tiles under a ramp, where a pier may stand and not even grass has room
  const take = (b) => {
    if (b.y > TALLEST || b.y + b.h < KNEE) return;
    const cos = Math.abs(Math.cos(b.yaw ?? 0)),
      sin = Math.abs(Math.sin(b.yaw ?? 0));
    const rx = (cos * b.w + sin * b.d) / 2 + CROWN,
      rz = (sin * b.w + cos * b.d) / 2 + CROWN;
    // a tree stands in the middle of its tile
    const [x1, y1] = [Math.min(W - 1, b.x + rx - 0.5), Math.min(rows - 1, b.z + rz - 0.5)];
    for (let y = Math.max(0, Math.ceil(b.z - rz - 0.5)); y <= y1; y++)
      for (let x = Math.max(0, Math.ceil(b.x - rx - 0.5)); x <= x1; x++) taken[y * W + x] = 1;
  };
  const wide = RAMP_SIDE + CROWN;
  // clears the ground round a spot under a deck: no tree near it, nothing at all where a pier may stand
  const clearRound = (px, py) => {
    if (px < -wide || py < -wide || px > W + wide || py > rows + wide) return;
    for (let y = Math.max(0, Math.ceil(py - wide - 0.5)); y <= Math.min(rows - 1, py + wide - 0.5); y++)
      for (let x = Math.max(0, Math.ceil(px - wide - 0.5)); x <= Math.min(W - 1, px + wide - 0.5); x++) {
        const far = Math.hypot(x + 0.5 - px, y + 0.5 - py);
        if (far <= wide) taken[y * W + x] = 1;
        if (far <= RAMP_SIDE + 0.5) bare.add(y * W + x);
      }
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
  // An interchange's ramps and their piers are drawn by one street but stand on its neighbours' ground too. Every street
  // knows the way of all those near it, which is enough: working out the parts themselves would take far longer.
  const hw = streetHighways(g, seed, civ);
  for (const { pts } of hw.ramps) for (const p of pts) clearRound(p.x, p.y);
  // beside a coastal curve the next street's main deck runs on over this one, on legs at its edges
  if (hw.coastalCurves.length)
    for (const { axis, centre, rawMin, rawMax } of hw.around)
      for (const across of [centre - DECK_LEGS, centre + DECK_LEGS])
        for (let k = Math.max(-wide, rawMin); k <= Math.min(W + wide, rawMax); k++)
          axis === 'ns' ? clearRound(across, k) : clearRound(k, across);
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
    if (bare.has(i)) return { ...cell, noTree: true, noPlant: true };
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
