// Road design for a street, after real streets: a side street is two 3 m lanes (two tiles) with a dashed white centre
// line; a main road four, with dashed white lines between the lanes that run the same way and a double yellow line
// down the middle. Zebra crossings on the tiles next to each junction, a plain box junction, kerbed sidewalks 1 m
// wide and 15 cm high on the tiles beside the road, street lamps every few tiles, traffic lights at the crossings and
// the odd manhole. Where water runs beside a road's outer lane, that lane is a bridge deck, asphalt on a concrete slab, on
// concrete piers with a steel railing.
// Lanes come from planet-wide street coordinates (world.js roadLane), so lines run on from one street into the next.
// Output is boxes { x, y, z, w, h, d, mat, c }: centre in map-grid units (tile (x, y) spans x…x+1 and y…y+1 in z),
// bottom level y above the street ground, size w × h × d in blocks (1 block = 3 m), plus the set of pier tiles.
// With `live`, traffic light bulbs are left out of the boxes and listed in `lights` instead, so a view can switch
// them on and off with the signal cycle (game/traffic.js). `past`: as for windingBoxes.
import {
  hs,
  NAMES,
  W,
  streetFrame,
  roadAt,
  roadStart,
  cityBase,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  SIDE_WIDTH,
  plainBase,
  landName,
  armsAt,
  isBendAt,
  isMedian,
  roadPos,
} from './world.js';
import { LAMP_GLASS } from './pixelPatterns.js';
import { windingBoxes } from './windingBoxes.js';
import { roundaboutBoxes } from './roundabouts.js';
import { parkPathBoxes } from './urbanParks.js';
import { venueBoxesIn } from './venues.js';
import { busStopBoxesIn } from './busStops.js';
import { siteBoxesIn } from './roadside.js';
import { BIG_CROSS, BIG_R, CORNER_R, WIDE_R, SETBACK, depthAt } from './cornerShape.js';

export { CORNER_R, WIDE_R, BIG_R };

const PAINT = ['plain', '#f2f2ee'];
export const KERB_COLOUR = '#b9b6ad'; // the sidewalks' stone (the smooth style paves it in slabs: ui/three/detail.js)
const KERB = ['stone', KERB_COLOUR];
const POLE = ['metal', '#3a3f48'];
const LAMP = ['glass', LAMP_GLASS];
const PAINT_YELLOW = ['plain', '#e8b030'];
const CONCRETE = ['stone', '#a7a49c'];
const STEEL = ['metal', '#8a9099'];
export const BRIDGE_DECK = { name: 'stone', colour: '#a7a49c' }; // the slab the street builder lays under the asphalt
export const SIGNALS = ['#d23a2a', '#e8b030', '#3aa04a']; // red, amber, green: top to bottom

const LINE = 0.04; // a 12 cm painted line
const DASH = 0.3; // 0.9 m dashes, two to a tile
export const KERB_W = SIDE_WIDTH * 0.25; // 25% of a 2-lane road (0.5 tiles) sidewalk on each side
export const KERB_H = 0.05; // 15 cm kerb
const OUTER_R = 2; // tiles: the outer side of a corner the sea or a ramp made of a crossing, clear of who turns there
const CORNER_STEPS = 10; // straight pieces each curve is made of
const LAMP_EVERY = 4; // tiles between street lamps (12 m)
const LAMP_H = 2.5; // 7.5 m lamp post
// Blocks of room a highway deck must leave over a tile (`headroom`, highways.js clearUnderHighways) for a kerb and
// those who walk on it, and for a street lamp: no kerb runs across the mouth of a ramp.
export const KERB_ROOM = 1.5;
const LAMP_ROOM = LAMP_H + 0.3;
const LIGHT_H = 1.1; // traffic light pole, 3.3 m
const RAIL_H = 0.35; // 1.05 m railing
const DECK_THICK = 0.2; // the bridge deck, 60 cm (street.js lays it at the street's ground)
const MANHOLE = 23; // about one asphalt tile in this many has a manhole

const isLow = (cell, room) => cell?.headroom < room; // a highway deck hangs too low over it
const box = (out, [mat, c], x, y, z, w, h, d) => out.push({ x, y, z, w, h, d, mat, c });

// Seconds in one full signal cycle (game/traffic.js runs the phases).
export const SIGNAL_CYCLE = 30;

// Signal offset of the junction holding planet-wide street tile (gx, gy): from where its two roads start (plain
// width, so a city junction's extra rows agree), so every tile of a junction, on any street, gets the same lights.
// `city`: the planet whose city roads count (cityBase), or null. Null where a road only turns.
export function junctionOffset(base, gx, gy, city = null) {
  const across = roadAt(gx, ROAD_EVERY_X, gy, city),
    down = roadAt(gy, ROAD_EVERY_Y, gx, city);
  if (across && down && city && isBendAt(city, across.index, down.index)) return null; // no lights: it only turns
  const x = across ? roadStart(across.index, ROAD_EVERY_X) : gx,
    y = down ? roadStart(down.index, ROAD_EVERY_Y) : gy;
  return hs(`${plainBase(base)}:signal:${x},${y}`) % SIGNAL_CYCLE;
}

// A road tile's direction, lane and road width: 'ns' (a road running north-south) or 'ew', lane 0 (west/north) to
// width − 1 (`isMedian`: the island down the middle of a wide one), or a junction (`bend`: where a road only turns). `city`: the planet whose city roads count (world.js cityBase), or null for plain roads.
export function roadKind(gx, gy, city = null) {
  const across = roadAt(gx, ROAD_EVERY_X, gy, city),
    down = roadAt(gy, ROAD_EVERY_Y, gx, city);
  if (across && down) {
    const junction = { dir: 'junction', lane: -1, width: 0 };
    return city && isBendAt(city, across.index, down.index) ? { ...junction, bend: true } : junction;
  }
  const own = across ?? down;
  if (!own) return null;
  const kind = { dir: across ? 'ns' : 'ew', lane: own.lane, width: own.width };
  if (own.isMedian) kind.isMedian = true;
  return kind;
}

const isTrail = (g) =>
  g.some(
    (cell) =>
      cell.isWild ||
      (cell.n === NAMES.road && (cell.label === 'trail' || cell.label === 'dirt' || cell.c === '#8a7350')),
  );

// The kind of road on tile (x, y) of a street, or null; the end of a highway's ramp at a junction counts (lane -1). Past the street's edge, where its map ends, the road grid says,
// unless the street next door has paved that stretch over (markPavedBeyond).
function kindOf(g, frame, city, x, y) {
  const rows = g.length / W;
  const isInside = x >= 0 && y >= 0 && x < W && y < rows;
  const cell = isInside ? g[y * W + x] : null;
  if (cell?.rampArm) return { dir: cell.rampArm, lane: -1, width: 4 };
  if (cell && cell.n !== NAMES.road) return null;
  if (!isInside) {
    const side = (x < 0 ? 'W' : x >= W ? 'E' : '') + (y < 0 ? 'N' : y >= rows ? 'S' : '');
    const edge = g[Math.min(rows - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
    if (side.length === 1 && edge?.pavedBeyond?.includes(side)) return null;
  }
  return roadKind(frame.gx0 + x, frame.gy0 + y, city);
}

// Rex (2027-01-02): no white strip of kerb and lamps across a port's, an airport's or a port station's paving. The road grid
// runs on under a port, but the port's ground (ports.js, airports.js, portStations.js) has taken its place; a street whose
// edge meets that ground, or a port whose edge meets a street where the grid's road is gone, would still lay a sidewalk with
// lamps along the road it thinks is next door. So each edge tile notes the sides (a string of 'N', 'S', 'E', 'W') where the
// tile next door is no road and one of the two is port ground, and kindOf sees no road past them. `cellAt(x, y)`: the ground
// at tile (x, y) of this street's frame, reaching into the streets next door (null where there is none).
const isPortGround = (cell) => Boolean(cell && (cell.port || cell.airport) && cell.n !== NAMES.road);
export function markPavedBeyond(g, cellAt) {
  const rows = g.length / W;
  const SIDES = [
    ['W', -1, 0],
    ['E', 1, 0],
    ['N', 0, -1],
    ['S', 0, 1],
  ];
  return g.map((cell, i) => {
    const [x, y] = [i % W, Math.floor(i / W)];
    if (x > 0 && x < W - 1 && y > 0 && y < rows - 1) return cell;
    let sides = '';
    for (const [side, dx, dy] of SIDES) {
      const [nx, ny] = [x + dx, y + dy];
      const isOutside = nx < 0 || ny < 0 || nx >= W || ny >= rows;
      if (!isOutside) continue;
      const next = cellAt(nx, ny);
      if (next && next.n !== NAMES.road && (isPortGround(next) || isPortGround(cell))) sides += side;
    }
    return sides ? { ...cell, pavedBeyond: sides } : cell;
  });
}

// The block corners where two roads meet, which are round: Map tile index → { x, y, dx, dy, r }, the point where the two
// roads' edges meet, the way to it from the tile's middle and the curve's radius.
export function roadCorners(g, seed) {
  const corners = new Map();
  if (isTrail(g)) return corners;
  const frame = streetFrame(seed);
  const city = cityBase(frame);
  const isRoad = (x, y) => Boolean(kindOf(g, frame, city, x, y));
  g.forEach((cell, i) => {
    if (cell.n === NAMES.road || cell.rampArm || cell.n === NAMES.water || isLow(cell, KERB_ROOM)) return;
    const x = i % W,
      y = (i - x) / W;
    for (const dx of [-1, 1])
      for (const dy of [-1, 1])
        if (isRoad(x + dx, y) && isRoad(x, y + dy))
          corners.set(i, {
            x: x + (dx + 1) / 2,
            y: y + (dy + 1) / 2,
            dx,
            dy,
            r: cell.corner?.isMiddle ? cell.corner.r : CORNER_R,
            ...(cell.corner?.isMiddle && { lag: cell.corner.lag }),
            ...(cell.corner?.isMiddle && cell.corner.isBend && { isBend: true }),
          });
  });
  return corners;
}

// Whether that is a junction where roads meet, with crossings and lights, not one road's bend.
const isMeeting = (kind) => kind?.dir === 'junction' && !kind.bend;

// Whether road tile (x, y) of kind `kind` (not a junction) carries a crossing: the tiles next to a junction where roads meet, or at a
// big junction the row further back (`isBig`: between there and the junction, where the road is bare).
function crossingHere(kindAt, cell, x, y, kind) {
  const [ax, ay] = kind.dir === 'ns' ? [0, 1] : [1, 0]; // along the road
  const nearJunction = [1, -1].some((s) => isMeeting(kindAt(x + ax * s, y + ay * s)));
  // at a big junction the crossing is further back, and the road before it bare
  const isBig = cell.big !== undefined && cell.big <= BIG_CROSS;
  return { nearJunction, isBig, isCrossing: isBig ? cell.big === BIG_CROSS : nearJunction };
}

// The road tiles of a street and which of them people may walk on (Rex, 2027-01-02: nobody in the middle of a junction), as Sets of tile
// indices: `tiles` its zebra crossings and the refuges half-way over a wide road's crossings; `middles` the junctions themselves and the bare
// road between a big junction and its crossings; `roads` all the tiles of the road grid, crossings or not (no trails, winding country
// roads or car parks, which are off the grid). `lanes`: the rest of them, each with the way its road runs ('ns' or 'ew').
export function crossingTiles(g, seed) {
  const [tiles, middles, roads, lanes] = [new Set(), new Set(), new Set(), new Map()];
  if (isTrail(g)) return { tiles, middles, roads, lanes };
  const frame = streetFrame(seed);
  const city = cityBase(frame);
  const kindAt = (x, y) => kindOf(g, frame, city, x, y);
  g.forEach((cell, i) => {
    if (cell.n !== NAMES.road || cell.winding) return;
    const x = i % W,
      y = (i - x) / W;
    const kind = roadKind(frame.gx0 + x, frame.gy0 + y, city);
    if (!kind) return;
    roads.add(i);
    if (kind.dir === 'junction') return void middles.add(i);
    const { isBig, isCrossing } = crossingHere(kindAt, cell, x, y, kind);
    if (isCrossing) tiles.add(i);
    else if (isBig) middles.add(i);
    else lanes.set(i, kind.dir);
  });
  return { tiles, middles, roads, lanes };
}

export function streetRoads(g, seed, { live = false, past = 0 } = {}) {
  if (isTrail(g)) return { boxes: [], piers: new Set(), lights: [], parts: [] }; // trails: no markings
  const frame = streetFrame(seed);
  const city = cityBase(frame);
  const h = g.length / W;
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= h ? null : g[y * W + x]);
  const isWater = (x, y) => at(x, y)?.n === NAMES.water;
  const kindAt = (x, y) => kindOf(g, frame, city, x, y);
  const boxes = [];
  const piers = new Set();
  const lights = [];
  const parts = []; // what stands or is painted where, by name, for search: { name, also, x, y }
  const part = (name, x, y, also = 'road') => parts.push({ name, also, x, y });
  const corners = roadCorners(g, seed);
  const lawn = g.find((cell) => cell.n === NAMES.grass && !cell.tex && !cell.crop)?.c ?? LAWN;
  boxes.push(...windingBoxes(g, seed, { past }));
  boxes.push(...parkPathBoxes(g, seed, { past })); // the walkways of a town's parks (urbanParks.js)
  boxes.push(...venueBoxesIn(g, seed, { past })); // stadiums, arenas and race tracks (venues.js)
  boxes.push(...busStopBoxesIn(g, frame)); // bus stops and stations on the main roads (busStops.js)
  boxes.push(...siteBoxesIn(g, frame)); // gas stations, motels, truck stops… beside them (roadside.js)

  g.forEach((cell, i) => {
    const x = i % W,
      y = (i - x) / W;
    const gx = frame.gx0 + x,
      gy = frame.gy0 + y;
    if (cell.n === NAMES.road) {
      let hasWaterNeighbour = false;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        if (isWater(x + dx, y + dy)) {
          hasWaterNeighbour = true;
          piers.add(i);
          if (!isLow(at(x + dx, y + dy), KERB_ROOM)) addPierEdge(boxes, x, y, dx, dy);
        }
      }
      if (hasWaterNeighbour) {
        part('Bridge', x, y, 'road pier railing');
        box(boxes, CONCRETE, x + 0.5, -1, y + 0.5, 0.3, 1 - DECK_THICK, 0.3);
      }
      const kind = roadKind(gx, gy, city);
      if (cell.winding) part('Winding road', x, y, 'country road curve');
      if (kind?.dir === 'junction') {
        if (!kind.bend) part('Junction', x, y, 'road crossroads');
        const turn = outerCorner(kindAt, x, y);
        if (turn) {
          // drivers keep their lanes round a bend (traffic.js bendRadius), so its two kerbs run round one middle: that of
          // the inner kerb's curve, 12 m where the land had the room (corners.js)
          if (kind.bend) {
            turn.inner = cell.bendR ?? CORNER_R;
            turn.r = turn.inner + Math.min(turn.w, turn.h);
            [turn.rx, turn.rz] = [turn.inner + turn.w, turn.inner + turn.h];
          }
          addOuterCorner(boxes, turn);
          if (kind.bend) {
            addBendLine(boxes, turn);
            part('Bend', x, y, 'road curve corner');
          }
          // where the pavements along the two roads meet, past the corner
          const { dx, dy } = turn;
          if ([NAMES.water, undefined].includes(at(x + dx, y + dy)?.n)) return;
          const [px, pz] = [turn.x + (dx * KERB_W) / 2, turn.y + (dy * KERB_W) / 2];
          box(boxes, KERB, px, 0, pz, KERB_W, KERB_H, KERB_W);
        }
      }
      if (!kind || kind.dir === 'junction') return;
      const ns = kind.dir === 'ns';
      const { nearJunction, isBig, isCrossing } = crossingHere(kindAt, cell, x, y, kind);
      if (kind.isMedian) {
        // people wait here half-way over; between the crossing and the junction it is bare, for those who turn there
        if (isCrossing) box(boxes, KERB, x + 0.5, 0, y + 0.5, 1, 0.012, 1);
        else if (!isBig) {
          addIsland(boxes, x, y, ns, kind, lawn);
          part('Traffic island', x, y, 'road median refuge');
        }
        return;
      }
      if (isCrossing) {
        addCrossing(boxes, x, y, ns);
        part('Zebra crossing', x, y, 'crosswalk pedestrian');
      } else if (!isBig && kind.lane < kind.width - 1) addLaneLine(boxes, x, y, ns, kind);
      if (!nearJunction && !isBig && hs(landName(seed) + ':manhole:' + i) % MANHOLE === 0) {
        box(boxes, POLE, x + 0.5, 0, y + 0.5, 0.3, 0.01, 0.3);
        part('Manhole', x, y, 'road cover');
      }
      return;
    }
    if (cell.n === NAMES.water || cell.rampArm || isLow(cell, KERB_ROOM)) return;
    const corner = corners.get(i);
    if (corner) {
      addCorner(boxes, corner, at(x + corner.dx, y) ?? at(x, y + corner.dy));
      part('Sidewalk', x, y, 'pavement kerb');
    }
    // a sidewalk along every edge this tile shares with a road
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const roadCell = at(x + dx, y + dy);
      if (roadCell?.label === 'trail' || roadCell?.label === 'dirt' || roadCell?.c === '#8a7350') continue;
      const road = kindAt(x + dx, y + dy);
      if (!road) continue;
      // where a road runs into paving (a port station's mouth, an airport's car park), it carries on there: no kerb across it;
      // one that runs into a port anywhere else is cut back to its junction (trimRoadStubs), maybe only in the street next door
      const runsInto = road.dir === 'ew' ? dx : road.dir === 'ns' ? dy : 0;
      if (runsInto && (cell.endsRoad || isPortGround(cell))) continue;
      const roundsOff = corner && (corner.dx === dx || corner.dy === dy);
      const isInCurve = cell.corner && !cell.corner.isMiddle; // the wide curve of the corner beside it runs through
      if (!roundsOff && !isInCurve) {
        addSidewalk(boxes, x, y, dx, dy);
        part('Sidewalk', x, y, 'pavement kerb');
      }
      // on a round corner poles stand further along, or they would be on the road: how far, the way the road runs
      const polesOn = roundsOff ? (dx ? -corner.dy : -corner.dx) : 0;
      const isWide = corner?.r === WIDE_R;
      // and further in, behind a wide curve
      const fromCorner = cell.corner && Math.abs(dx ? cell.corner.y - y - 0.5 : cell.corner.x - x - 0.5);
      const isBigCorner = cell.corner?.r === BIG_R;
      const back = isWide ? 0.32 : cell.corner ? depthAt(cell.corner.r, fromCorner) : 0;
      const along = dx ? gy : gx;
      const ahead = dx ? [x + dx, y + 1, x + dx, y - 1] : [x + 1, y + dy, x - 1, y + dy];
      const junction = [0, 2].find((k) => isMeeting(kindAt(ahead[k], ahead[k + 1])));
      const hasLight = road.dir !== 'junction' && junction !== undefined;
      const lampFits =
        back < 0.6 && !isLow(cell, LAMP_ROOM) && !isLow(roadCell, LAMP_ROOM) && !(hasLight && roundsOff); // one pole there
      if (lampFits && road.dir !== 'junction' && ((along % LAMP_EVERY) + LAMP_EVERY) % LAMP_EVERY === 0) {
        addLamp(boxes, x, y, dx, dy, polesOn * (isWide ? 0.45 : 0.25), back);
        part('Street lamp', x, y, 'light post');
      }
      if (hasLight) {
        const signal = {
          axis: road.dir, // the light stops the traffic on the road it stands beside
          offset: junctionOffset(
            frame.base,
            frame.gx0 + ahead[junction],
            frame.gy0 + ahead[junction + 1],
            city,
          ),
        };
        const list = live ? { ...signal, list: lights } : null;
        if (isBigCorner) {
          // by the crossing, back along the road
          const along = SETBACK + 0.55 + (dx ? cell.corner.lag.v : cell.corner.lag.h);
          const inFrom = depthAt(BIG_R, along) + 0.1;
          const { corner: c } = cell;
          const at = dx ? [c.x - dx * inFrom, c.y - c.dy * along] : [c.x - c.dx * along, c.y - dy * inFrom];
          addTrafficLight(boxes, x, y, dx, dy, list, 0, 0, at);
        } else addTrafficLight(boxes, x, y, dx, dy, list, polesOn * (isWide ? 0.45 : 0.25), back);
        part('Traffic light', x, y, 'signal');
      }
    }
  });
  // the roundabouts (roundabouts.js) whose middle is on this street, or near enough for a picture that reaches `past` it
  const rounds = new Map();
  for (const cell of g) if (cell.round) rounds.set(cell.round.gx + ',' + cell.round.gy, cell.round);
  for (const round of rounds.values()) {
    const [x, z] = [round.gx - frame.gx0, round.gy - frame.gy0];
    if (x < -past || z < -past || x >= W + past || z >= h + past) continue;
    boxes.push(...roundaboutBoxes({ x, z, round }, { lawn: ['plain', lawn], kerb: KERB, paint: PAINT, stone: CONCRETE, pole: POLE, lamp: LAMP })); // prettier-ignore
    part('Roundabout', Math.floor(x), Math.floor(z), 'road circle ring island');
  }
  return { boxes, piers, lights, parts };
}

// The line on a lane's east or south edge: two white dashes between lanes, or between the two lanes of a side
// street; on a main road's middle, a double yellow line traffic may not cross.
function addLaneLine(out, x, y, ns, { lane, width }) {
  if (isMedian(lane + 1, width)) return; // the island's kerb is the line
  if (width > 2 && lane === width / 2 - 1) {
    for (const off of [-LINE, LINE])
      if (ns) box(out, PAINT_YELLOW, x + 1 + off, 0, y + 0.5, LINE, 0.01, 1);
      else box(out, PAINT_YELLOW, x + 0.5, 0, y + 1 + off, 1, 0.01, LINE);
    return;
  }
  for (const start of [0.1, 0.6])
    if (ns) box(out, PAINT, x + 1, 0, y + start + DASH / 2, LINE, 0.01, DASH);
    else box(out, PAINT, x + start + DASH / 2, 0, y + 1, DASH, 0.01, LINE);
}

// The island between the two ways of a wide road: grass behind a kerb along either side.
const LAWN = '#5fae4a';
const ISLAND_KERB = 0.15;
function addIsland(out, x, y, ns, { lane, width }, lawn) {
  const isFirst = !isMedian(lane - 1, width);
  const [kerb, grass] = isFirst
    ? [ISLAND_KERB / 2, (1 + ISLAND_KERB) / 2]
    : [1 - ISLAND_KERB / 2, (1 - ISLAND_KERB) / 2];
  for (const [mat, off, wide] of [
    [KERB, kerb, ISLAND_KERB],
    [[NAMES.grass, lawn], grass, 1 - ISLAND_KERB],
  ])
    if (ns) box(out, mat, x + off, 0, y + 0.5, wide, KERB_H, 1);
    else box(out, mat, x + 0.5, 0, y + off, 1, KERB_H, wide);
}

// Zebra stripes running along the road, spread across the lane.
function addCrossing(out, x, y, ns) {
  for (const s of [0.18, 0.5, 0.82])
    if (ns) box(out, PAINT, x + s, 0, y + 0.5, 0.16, 0.01, 0.8);
    else box(out, PAINT, x + 0.5, 0, y + s, 0.8, 0.01, 0.16);
}

// A kerbed strip (25% of a 2-lane road) along the tile edge facing the road at (dx, dy).
function addSidewalk(out, x, y, dx, dy) {
  const cx = dx ? x + (dx > 0 ? 1 - KERB_W / 2 : KERB_W / 2) : x + 0.5;
  const cz = dy ? y + (dy > 0 ? 1 - KERB_W / 2 : KERB_W / 2) : y + 0.5;
  box(out, KERB, cx, 0, cz, dx ? KERB_W : 1, KERB_H, dy ? KERB_W : 1);
}

// A round block corner (roadCorners): the kerbed sidewalk in a quarter ring, joining the straight strips either side,
// asphalt out to it (`road`: the road tile beside it), and a dashed line for those turning round it.
function addCorner(out, { x, y, dx, dy, r: size, lag, isBend }, road) {
  const [cx, cz] = [x - dx * size, y - dy * size]; // the middle of the curve
  const steps = size > WIDE_R ? 2 * CORNER_STEPS : CORNER_STEPS;
  const step = Math.PI / 2 / steps;
  const onArc = (r, k) => {
    const a = (k + 0.5) * step;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    return { x: cx + dx * r * cos, z: cz + dy * r * sin, yaw: Math.atan2(dy * cos, -dx * sin) };
  };
  for (let k = 0; k < steps; k++) {
    // strips of road, each as long as the curve leaves room for on its longer side; the kerb covers what is over
    const u = (size * k) / steps;
    const len = size - Math.sqrt(size ** 2 - (size - u) ** 2);
    const width = size / steps;
    const [px, pz] = [x - (dx * len) / 2, y - dy * (u + width / 2)];
    box(out, [NAMES.road, road?.c ?? ASPHALT], px, 0, pz, len, 0.008, width);
    const [mat, c] = KERB;
    const w = 2 * size * Math.tan(step / 2);
    out.push({ ...onArc(size - KERB_W / 2, k), y: 0, w, h: KERB_H, d: KERB_W, mat, c });
    if (!isBend && k > 2 && k < steps - 2 && k % 2)
      // a bend has its own line round its middle (addBendLine)
      out.push({ ...onArc(size + 1, k), y: 0, w: 0.18, h: 0.01, d: LINE, mat: PAINT[0], c: PAINT[1] });
  }
  if (size === WIDE_R)
    // the crossings' stripes go on over the road inside the curve, up to the kerb
    for (const s of [0.14, 0.46, 0.78]) {
      const edge = size - Math.sqrt(size ** 2 - (size - s - 0.08) ** 2); // how far along the kerb is there
      const [from, to] = [0.1, Math.min(0.9, edge)];
      if (to - from < 0.1) continue;
      const [on, long] = [(from + to) / 2, to - from];
      out.push({
        x: x - dx * on,
        z: y - dy * s,
        y: 0.008,
        w: long,
        h: 0.004,
        d: 0.16,
        mat: PAINT[0],
        c: PAINT[1],
      });
      out.push({
        x: x - dx * s,
        z: y - dy * on,
        y: 0.008,
        w: 0.16,
        h: 0.004,
        d: long,
        mat: PAINT[0],
        c: PAINT[1],
      });
    }
  if (size === BIG_R && !isBend) {
    // one more stripe on each crossing, over what the curve still adds to the road there
    const [from, to] = [BIG_CROSS + 0.1, BIG_CROSS + 0.65];
    const [on, long] = [(from + to) / 2, to - from];
    const paint = { y: 0.008, h: 0.004, mat: PAINT[0], c: PAINT[1] };
    // where a crossing lies further back the curve is over
    if (!lag?.h) out.push({ ...paint, x: x - dx * on, z: y - dy * 0.14, w: long, d: 0.16 });
    if (!lag?.v) out.push({ ...paint, x: x - dx * 0.14, z: y - dy * on, w: 0.16, d: long });
  }
}
const ASPHALT = '#4a4a52';

// The outer corner of a junction two roads only turn in (an L), if it is on tile (x, y): { x, y, dx, dy } as in
// roadCorners, dx, dy pointing out, w × h its box, and r, the radius of its kerb; else null.
function outerCorner(kindAt, x, y) {
  const isBox = (tx, ty) => kindAt(tx, ty)?.dir === 'junction';
  for (const dx of [-1, 1])
    for (const dy of [-1, 1]) {
      if (kindAt(x + dx, y) || kindAt(x, y + dy)) continue;
      let [w, h] = [1, 1];
      while (isBox(x - dx * w, y)) w++;
      while (isBox(x, y - dy * h)) h++;
      if (Math.min(w, h) < 2 || !kindAt(x - dx * w, y) || !kindAt(x, y - dy * h)) continue;
      return { x: x + (dx + 1) / 2, y: y + (dy + 1) / 2, dx, dy, w, h, r: OUTER_R };
    }
  return null;
}

// Pavement over the outer corner of an L, up to a round kerb that runs on into the pavement along both roads.
// Where the two roads of a bend differ in width the kerb is a quarter of an ellipse, `rx` across and `rz` along, so it meets the outer
// edge of both (Rex, 2026-12-31: a circle as wide as the narrow road laid pavement over the wide road's outer lanes).
function addOuterCorner(out, { x, y, dx, dy, r, rx = r, rz = r }) {
  const [cx, cz] = [x - dx * rx, y - dy * rz];
  const [mat, c] = KERB;
  const steps = Math.max(rx, rz) > BIG_R ? 2 * CORNER_STEPS : CORNER_STEPS;
  const step = Math.PI / 2 / steps;
  const half = KERB_W / 2; // the kerb's middle, and the fill reaches in under it
  const at = (a, out) => [cx + dx * (rx + out) * Math.cos(a), cz + dy * (rz + out) * Math.sin(a)];
  const width = 0.1;
  for (let k = 0; k < steps; k++) {
    const a = (k + 0.5) * step;
    const [px, pz] = at(a, half);
    const yaw = Math.atan2(dy * (rz + half) * Math.cos(a), -dx * (rx + half) * Math.sin(a));
    const [ax, az] = at(a - step / 2, KERB_W);
    const [bx, bz] = at(a + step / 2, KERB_W);
    out.push({ x: px, y: 0, z: pz, w: Math.hypot(bx - ax, bz - az), h: KERB_H, d: KERB_W, yaw, mat, c });
  }
  for (let u = 0; u < rz; u += width) {
    const len = rx - (rx + half) * Math.sqrt(Math.max(0, 1 - ((rz - u) / (rz + half)) ** 2));
    if (len <= 0) break;
    box(out, KERB, x - (dx * len) / 2, 0, y - dy * (u + width / 2), len, KERB_H, width);
  }
}

// The line between the two ways, dashed round a bend: { x, y } its outer corner, w × h its box.
const BEND_DASHES = 9;
function addBendLine(out, { x, y, dx, dy, w, h, inner = CORNER_R }) {
  if (w !== h) return; // between a wide road and a narrow one the lanes don't line up
  const r = inner + w / 2;
  const [cx, cz] = [x - dx * (w + inner), y - dy * (h + inner)];
  const dashes = 2 * Math.round((BEND_DASHES * r) / (CORNER_R + w / 2) / 2) + 1; // as long as on a small bend's curve
  const step = Math.PI / 2 / dashes;
  const [mat, c] = w > SIDE_WIDTH ? PAINT_YELLOW : PAINT;
  for (let k = 0; k < dashes; k += w > SIDE_WIDTH ? 1 : 2) {
    const a = (k + 0.5) * step;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    out.push({
      x: cx + dx * r * cos,
      y: 0,
      z: cz + dy * r * sin,
      w: r * step,
      h: 0.01,
      d: LINE,
      yaw: Math.atan2(dy * cos, -dx * sin),
      mat,
      c,
    });
  }
}

// A street lamp at the kerb, its arm reaching out over the road.
function addLamp(out, x, y, dx, dy, shift = 0, back = 0) {
  const px = dx ? x + (dx > 0 ? 0.9 - back : 0.1 + back) : x + 0.5 + shift;
  const pz = dy ? y + (dy > 0 ? 0.9 - back : 0.1 + back) : y + 0.5 + shift;
  box(out, POLE, px, KERB_H, pz, 0.05, LAMP_H, 0.05);
  box(out, POLE, px + dx * 0.2, KERB_H + LAMP_H, pz + dy * 0.2, dx ? 0.45 : 0.05, 0.04, dy ? 0.45 : 0.05);
  box(out, LAMP, px + dx * 0.4, KERB_H + LAMP_H - 0.05, pz + dy * 0.4, 0.14, 0.05, 0.14);
}

// A traffic light on the corner of the sidewalk by a crossing: pole, dark head, red, amber and green.
// A live light lists its bulbs ({ x, y, z, s } each, top to bottom) in `live.list` instead of adding them as boxes.
function addTrafficLight(out, x, y, dx, dy, live, shift = 0, back = 0, at = null) {
  const px = at ? at[0] : dx ? x + (dx > 0 ? 0.93 - back : 0.07 + back) : x + 0.5 + shift;
  const pz = at ? at[1] : dy ? y + (dy > 0 ? 0.93 - back : 0.07 + back) : y + 0.5 + shift;
  box(out, POLE, px, KERB_H, pz, 0.05, LIGHT_H, 0.05);
  box(out, POLE, px, KERB_H + LIGHT_H, pz, 0.1, 0.3, 0.1);
  const bulbs = SIGNALS.map((c, k) => ({
    x: px + dx * 0.05,
    y: KERB_H + LIGHT_H + 0.22 - k * 0.09,
    z: pz + dy * 0.05,
  }));
  if (live) live.list.push({ axis: live.axis, offset: live.offset, x: px, z: pz, bulbs, s: 0.06 });
  else bulbs.forEach((b, k) => box(out, ['plain', SIGNALS[k]], b.x, b.y, b.z, 0.06, 0.06, 0.06));
}

// A seawall barrier and railing along a road edge facing water: concrete parapet and steel railing
function addPierEdge(out, x, y, dx, dy) {
  const edgeX = dx ? x + (dx > 0 ? 0.95 : 0.05) : null,
    edgeZ = dy ? y + (dy > 0 ? 0.95 : 0.05) : null;
  if (dx !== 0) {
    box(out, CONCRETE, edgeX, 0, y + 0.5, 0.06, 0.1, 1); // parapet
    box(out, STEEL, edgeX, RAIL_H - 0.03, y + 0.5, 0.04, 0.03, 1); // railing
    for (const s of [0.1, 0.5, 0.9]) {
      box(out, STEEL, edgeX, 0.1, y + s, 0.03, RAIL_H - 0.1, 0.03); // posts
    }
  } else if (dy !== 0) {
    box(out, CONCRETE, x + 0.5, 0, edgeZ, 1, 0.1, 0.06); // parapet
    box(out, STEEL, x + 0.5, RAIL_H - 0.03, edgeZ, 1, 0.03, 0.04); // railing
    for (const s of [0.1, 0.5, 0.9]) {
      box(out, STEEL, x + s, 0.1, edgeZ, 0.03, RAIL_H - 0.1, 0.03); // posts
    }
  }
}

// Roads that run into something other than road (the sea or a beach dressed over their end, a floating garden, land
// cleared round an interchange) are taken back to their last junction, so no road stops short in a block: a road
// tile goes when, looking along its road either way, something other than road comes before the next junction. The
// look may run on into the streets round this one: `around(dx, dy)` gives a neighbour's ground before its own
// trimming (null when there is none, e.g. past a pole), and each street trims only its own tiles, so the two halves
// of a cut road go together. A road into a cell marked `endsRoad` has somewhere to go and stays. With no `around`, or where it gives null, the road is taken to carry on. The freed
// tiles become a grass verge.
const MOST_BENDS = 40; // looked round
export function trimRoadStubs(g, seed, look, around = null) {
  const frame = streetFrame(seed);
  const rows = g.length / W;
  const grounds = new Map(); // the neighbours' asked for so far: every tile of a road asks again
  const groundOf = (dx, dy) => {
    const id = dx + ',' + dy;
    if (!grounds.has(id)) grounds.set(id, around(dx, dy));
    return grounds.get(id);
  };
  const cellAt = (x, y) => {
    if (x >= 0 && y >= 0 && x < W && y < rows) return g[y * W + x];
    if (!around) return null;
    const dx = Math.floor(x / W),
      dy = Math.floor(y / rows);
    return groundOf(dx, dy)?.[(y - dy * rows) * W + (x - dx * W)] ?? null;
  };
  const isStub = stubTest(frame, cellAt);
  const verge = (x, y) => ({ n: NAMES.grass, c: look.park[(x + y) % look.park.length], label: 'verge' });
  const out = g.slice();
  for (let y = 0; y < rows; y++) for (let x = 0; x < W; x++) if (isStub(x, y)) out[y * W + x] = verge(x, y);
  return out;
}

// Whether the road on tile (x, y) of the street at `frame` is one trimRoadStubs takes away: `cellAt(x, y)` gives the ground
// before its trimming there, past the street's edge too (null where nothing is known: the road carries on). Asked of a tile
// past the edge it says what the next street does with it, so corners.js can go by the trimmed roads on both sides of a seam.
export function stubTest(frame, cellAt) {
  const city = cityBase(frame);
  const junctions = new Map(); // tile → whether it is in one
  const junctionAt = (x, y) => {
    const id = x + ',' + y;
    if (!junctions.has(id)) {
      const kind = roadKind(frame.gx0 + x, frame.gy0 + y, city);
      junctions.set(id, kind?.dir === 'junction' ? kind : null);
    }
    return junctions.get(id);
  };
  // A bend is no end: the road goes on round it. Whether it comes to a dead end past the bend that tile (x, y) is in, for
  // someone who got there going `step`, or with none, either way out of it.
  const pastBend = new Map();
  const deadPastBend = (x, y, step = null, bends = 0) => {
    const i = roadAt(frame.gx0 + x, ROAD_EVERY_X, frame.gy0 + y, city).index;
    const j = roadAt(frame.gy0 + y, ROAD_EVERY_Y, frame.gx0 + x, city).index;
    const { s, e } = armsAt(city, i, j);
    const arms = [[0, s ? 1 : -1], [e ? 1 : -1, 0]].filter(([ax]) => !step || Boolean(ax) !== Boolean(step[0]));
    return arms.some((arm) => {
      const id = `${i},${j},${arm}`;
      if (!pastBend.has(id)) {
        pastBend.set(id, false); // round in a ring there is no end
        // along the middle of the road, from the bend's middle
        const [mx, my] = [roadPos(i, ROAD_EVERY_X) - frame.gx0, roadPos(j, ROAD_EVERY_Y) - frame.gy0];
        let [cx, cy] = [mx, my];
        while (junctionAt(cx, cy)) [cx, cy] = [cx + arm[0], cy + arm[1]];
        pastBend.set(id, bends < MOST_BENDS && deadEnd(cx - arm[0], cy - arm[1], arm, bends + 1));
      }
      return pastBend.get(id);
    });
  }; // prettier-ignore
  // whether the road from (x, y) going `step` meets something other than road before a junction
  const deadEnd = (x, y, [sx, sy], bends = 0) => {
    for (let cx = x + sx, cy = y + sy; ; cx += sx, cy += sy) {
      const cell = cellAt(cx, cy);
      if (!cell) return false; // past what we know: it carries on
      if (cell.endsRoad) return false; // it leads somewhere: an airport's car park, a mountain's foot road
      if (cell.n !== NAMES.road) return true;
      const junction = junctionAt(cx, cy);
      if (junction) return junction.bend && deadPastBend(cx, cy, [sx, sy], bends);
    }
  };
  const seen = new Map();
  return (x, y) => {
    const id = x + ',' + y;
    if (seen.has(id)) return seen.get(id);
    const cell = cellAt(x, y);
    let isStub = false;
    if (cell?.n === NAMES.road && !cell.endsRoad) {
      const kind = roadKind(frame.gx0 + x, frame.gy0 + y, city);
      if (kind?.dir === 'junction') isStub = Boolean(kind.bend) && deadPastBend(x, y);
      else if (kind)
        isStub = (kind.dir === 'ns' ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]]).some((step) => deadEnd(x, y, step)); // prettier-ignore
    }
    seen.set(id, isStub);
    return isStub;
  };
}
