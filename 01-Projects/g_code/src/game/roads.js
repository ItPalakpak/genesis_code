// Road design for a street, after real streets: a road is two 3 m lanes (two tiles) with a dashed white centre line,
// zebra crossings on the tiles next to each junction, a plain box junction, kerbed sidewalks 1 m wide and 15 cm high
// on the tiles beside the road, street lamps every few tiles, traffic lights at the crossings and the odd manhole.
// Where water runs beside a lane, the lane is a timber pier or bridge instead: plank deck, posts and a railing.
// Lanes come from planet-wide street coordinates (world.js roadLane), so lines run on from one street into the next.
// Output is boxes { x, y, z, w, h, d, mat, c }: centre in map-grid units (tile (x, y) spans x…x+1 and y…y+1 in z),
// bottom level y above the street ground, size w × h × d in blocks (1 block = 3 m), plus the set of pier tiles.
import { hs, NAMES, W, streetFrame, roadLane, ROAD_EVERY_X, ROAD_EVERY_Y } from './world.js';
import { BARK } from './pixelPatterns.js';

const PAINT = ['plain', '#f2f2ee'];
const KERB = ['stone', '#b9b6ad'];
const POLE = ['metal', '#3a3f48'];
const LAMP = ['glass', '#ffe08a'];
const WOOD = [BARK, '#7a5a38'];
const SIGNALS = ['#d23a2a', '#e8b030', '#3aa04a'];

const LINE = 0.04; // a 12 cm painted line
const DASH = 0.3; // 0.9 m dashes, two to a tile
const KERB_W = 1 / 3; // 1 m sidewalk
const KERB_H = 0.05; // 15 cm kerb
const LAMP_EVERY = 4; // tiles between street lamps (12 m)
const LAMP_H = 2.5; // 7.5 m lamp post
const LIGHT_H = 1.1; // traffic light pole, 3.3 m
const RAIL_H = 0.35; // 1.05 m railing
const MANHOLE = 23; // about one asphalt tile in this many has a manhole

const box = (out, [mat, c], x, y, z, w, h, d) => out.push({ x, y, z, w, h, d, mat, c });

// A road tile's direction and lane: 'ns' (a road running north-south) or 'ew', lane 0 or 1, or a junction.
export function roadKind(gx, gy) {
  const across = roadLane(gx, ROAD_EVERY_X),
    down = roadLane(gy, ROAD_EVERY_Y);
  if (across >= 0 && down >= 0) return { dir: 'junction', lane: -1 };
  if (across >= 0) return { dir: 'ns', lane: across };
  if (down >= 0) return { dir: 'ew', lane: down };
  return null;
}

// The step from a lane tile to the tile beside the road on its outer side (lane 0 is west/north, lane 1 east/south).
const outward = ({ dir, lane }) => {
  const sign = lane === 0 ? -1 : 1;
  return dir === 'ns' ? [sign, 0] : [0, sign];
};

export function streetRoads(g, seed) {
  if (g.some((cell) => cell.n === NAMES.road && cell.label === 'trail'))
    return { boxes: [], piers: new Set() }; // trails: no markings
  const frame = streetFrame(seed);
  const h = g.length / W;
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= h ? null : g[y * W + x]);
  const isRoad = (x, y) => at(x, y)?.n === NAMES.road;
  const isWater = (x, y) => at(x, y)?.n === NAMES.water;
  const kindAt = (x, y) => (isRoad(x, y) ? roadKind(frame.gx0 + x, frame.gy0 + y) : null);
  const boxes = [];
  const piers = new Set();

  g.forEach((cell, i) => {
    const x = i % W,
      y = (i - x) / W;
    const gx = frame.gx0 + x,
      gy = frame.gy0 + y;
    if (cell.n === NAMES.road) {
      const kind = roadKind(gx, gy);
      if (!kind || kind.dir === 'junction') return;
      const [ox, oy] = outward(kind);
      if (isWater(x + ox, y + oy)) {
        piers.add(i);
        addPier(boxes, x, y, kind, [ox, oy]);
        return;
      }
      const ns = kind.dir === 'ns';
      const [ax, ay] = ns ? [0, 1] : [1, 0]; // along the road
      const nearJunction = [1, -1].some((s) => kindAt(x + ax * s, y + ay * s)?.dir === 'junction');
      if (nearJunction) addCrossing(boxes, x, y, ns);
      else if (kind.lane === 0) addCentreDashes(boxes, x, y, ns);
      if (!nearJunction && hs(seed + ':manhole:' + i) % MANHOLE === 0)
        box(boxes, POLE, x + 0.5, 0, y + 0.5, 0.3, 0.01, 0.3);
      return;
    }
    if (cell.n === NAMES.water) return;
    // a sidewalk along every edge this tile shares with a road
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const road = kindAt(x + dx, y + dy);
      if (!road) continue;
      addSidewalk(boxes, x, y, dx, dy);
      const along = dx ? gy : gx;
      if (road.dir !== 'junction' && ((along % LAMP_EVERY) + LAMP_EVERY) % LAMP_EVERY === 0)
        addLamp(boxes, x, y, dx, dy);
      const ahead = dx ? [x + dx, y + 1, x + dx, y - 1] : [x + 1, y + dy, x - 1, y + dy];
      if (
        road.dir !== 'junction' &&
        (kindAt(ahead[0], ahead[1])?.dir === 'junction' || kindAt(ahead[2], ahead[3])?.dir === 'junction')
      )
        addTrafficLight(boxes, x, y, dx, dy);
    }
  });
  return { boxes, piers };
}

// Two white dashes on the line between the lanes (the east or south edge of lane 0).
function addCentreDashes(out, x, y, ns) {
  for (const start of [0.1, 0.6])
    if (ns) box(out, PAINT, x + 1, 0, y + start + DASH / 2, LINE, 0.01, DASH);
    else box(out, PAINT, x + start + DASH / 2, 0, y + 1, DASH, 0.01, LINE);
}

// Zebra stripes running along the road, spread across the lane.
function addCrossing(out, x, y, ns) {
  for (const s of [0.18, 0.5, 0.82])
    if (ns) box(out, PAINT, x + s, 0, y + 0.5, 0.16, 0.01, 0.8);
    else box(out, PAINT, x + 0.5, 0, y + s, 0.8, 0.01, 0.16);
}

// A 1 m kerbed strip along the tile edge facing the road at (dx, dy).
function addSidewalk(out, x, y, dx, dy) {
  const cx = dx ? x + (dx > 0 ? 1 - KERB_W / 2 : KERB_W / 2) : x + 0.5;
  const cz = dy ? y + (dy > 0 ? 1 - KERB_W / 2 : KERB_W / 2) : y + 0.5;
  box(out, KERB, cx, 0, cz, dx ? KERB_W : 1, KERB_H, dy ? KERB_W : 1);
}

// A street lamp at the kerb, its arm reaching out over the road.
function addLamp(out, x, y, dx, dy) {
  const px = dx ? x + (dx > 0 ? 0.9 : 0.1) : x + 0.5;
  const pz = dy ? y + (dy > 0 ? 0.9 : 0.1) : y + 0.5;
  box(out, POLE, px, KERB_H, pz, 0.05, LAMP_H, 0.05);
  box(out, POLE, px + dx * 0.2, KERB_H + LAMP_H, pz + dy * 0.2, dx ? 0.45 : 0.05, 0.04, dy ? 0.45 : 0.05);
  box(out, LAMP, px + dx * 0.4, KERB_H + LAMP_H - 0.05, pz + dy * 0.4, 0.14, 0.05, 0.14);
}

// A traffic light on the corner of the sidewalk by a crossing: pole, dark head, red, amber and green.
function addTrafficLight(out, x, y, dx, dy) {
  const px = dx ? x + (dx > 0 ? 0.85 : 0.15) : x + 0.5;
  const pz = dy ? y + (dy > 0 ? 0.85 : 0.15) : y + 0.5;
  box(out, POLE, px, KERB_H, pz, 0.05, LIGHT_H, 0.05);
  box(out, POLE, px, KERB_H + LIGHT_H, pz, 0.1, 0.3, 0.1);
  SIGNALS.forEach((c, k) =>
    box(
      out,
      ['plain', c],
      px + dx * 0.05,
      KERB_H + LIGHT_H + 0.22 - k * 0.09,
      pz + dy * 0.05,
      0.06,
      0.06,
      0.06,
    ),
  );
}

// A timber pier or bridge lane: posts down into the water and a railing along the open side. The deck itself is
// drawn by the street builder in place of asphalt.
function addPier(out, x, y, { dir }, [ox, oy]) {
  const ns = dir === 'ns';
  const edgeX = ox ? x + (ox > 0 ? 0.95 : 0.05) : null,
    edgeZ = oy ? y + (oy > 0 ? 0.95 : 0.05) : null;
  for (const s of [0.05, 0.5, 0.95]) {
    const px = edgeX ?? x + s,
      pz = edgeZ ?? y + s;
    box(out, WOOD, px, -1, pz, 0.08, 1 + RAIL_H, 0.08); // a post from the water up through the railing
  }
  if (ns) box(out, WOOD, edgeX, RAIL_H - 0.05, y + 0.5, 0.05, 0.05, 1);
  else box(out, WOOD, x + 0.5, RAIL_H - 0.05, edgeZ, 1, 0.05, 0.05);
}
