// The layers of a street on the 2D map: each draws one cell (street.js), in that cell's own tiles of T pixels; canvas.js puts
// them where they belong and scales them. What never moves is worked out once per cell and kept.
import { parkingBoxes } from '../game/parking.js';
import { airportBoxes, planetAirports, hasAirports, PLANET_W } from '../game/airports.js';
import { airportTraffic, vehicleParts, LIVERIES } from '../game/airTraffic.js';
import { onPlanet, planetShips, shipParts } from '../game/shipTraffic.js';
import { portWork, workParts, TRUCK_PAINT } from '../game/portWork.js';
import { planetPorts, portBoxes, hasPorts } from '../game/ports.js';
import { W, H, T, NAMES, MIDDLE, plainBase, streetFrame } from '../game/world.js';
import { hasPattern, shade, tileVariant, lookOf, GLASS_LIT } from '../game/pixelPatterns.js';
import { tileCanvas } from './pixelArt.js';
import { streetRoads, SIGNALS } from '../game/roads.js';
import { VEHICLE_PARTS, PART_COLOURS, signalAt, drawnSpot } from '../game/traffic.js';
import { cableCarsNear, cabinsAt, offLine, CABIN, ROPE, STATION as CABLE_STATION } from '../game/cableCar.js';
import { spotOf } from '../game/crowd.js';
import { ANIMALS } from '../game/animals.js';
import { animalSpot } from '../game/wildlife.js';
import { BIRDS } from '../game/birds.js';
import { streetSubway, trainsAt, trackAt, TRAIN, TRAIN_LEN, STATION } from '../game/subway.js';
import { streetHighways, pathPoint, HIGHWAY_COLOURS, LEVEL, REACH } from '../game/highways.js';
import { MAIN_HALF, RAMP_W } from '../game/interchange.js';
import { deckHalfAt } from '../game/highwayLanes.js';
import { highwaySpot } from '../game/highwayTraffic.js';
import { SKY_PARTS, SKY_COLOURS, skyStreetSpot } from '../game/skyTraffic.js';
import {
  elevatedLines,
  elevatedTrackPose,
  ELEVATED_TRAIN,
  ELEVATED_TRAIN_LEN,
  PYLON,
  PLATFORM,
  STATION_HALF,
} from '../game/elevated.js';
import { undergroundShown } from './underground.js';
import { stepDayTime, clockDays } from './daytime.js';
import { tideAt, tideRange, wetLine } from '../game/tide.js';
import { SHORE, crestFrom, hasWaves, wavePace } from '../game/waves.js';
import { shoresOf, glintsOf } from '../game/shoreline.js';
import { waterlineAt } from '../game/streetTerrain.js';
import { DAY_SECONDS, lightAt, litShare, windowRank } from '../game/dayNight.js';
import { theme } from './mapTheme.js';
import { artStyle } from './artStyle.js';

const kept = (make) => {
  const known = new WeakMap(); // a cell's map → what was made for it
  return (view) => {
    if (!known.has(view.g)) known.set(view.g, make(view));
    return known.get(view.g);
  };
};

// A cell's tiles and what is painted on them, in a picture of its own.
export function paintCell(view) {
  const canvas = document.createElement('canvas');
  canvas.width = W * T;
  canvas.height = H * T;
  const ctx = canvas.getContext('2d');
  drawTiles(ctx, view.g);
  paintRoads(ctx, view);
  return canvas;
}

export function drawTiles(ctx, g) {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const cell = g[y * W + x];
      if (hasPattern(cell.n))
        ctx.drawImage(tileCanvas(cell.tex ?? cell.n, 'top', cell.c, tileVariant(x, y)), x * T, y * T, T, T); // 32 px art, drawn at the map's 16
      else {
        ctx.fillStyle = cell.c;
        ctx.fillRect(x * T, y * T, T, T);
      }
    }
}

// Street roads seen from above, matching the 3D street: kerbs, bridge railings, the lane lines and zebra crossings.
// Lamps and lights are left out: from above they are dots.
function paintRoads(ctx, view) {
  const key = view.seed;
  const { boxes } = streetRoads(view.g, key, { past: 2 }); // a winding road's strips reach in from the next cell
  boxes.push(...parkingBoxes(view.g, key)); // car park bay lines
  // runway and taxiway paint (only civilized streets have airport tiles)
  boxes.push(...airportBoxes(key, view.g.some((c) => c.airport) ? 0 : null));
  boxes.push(...portBoxes(key, view.g.some((c) => c.port) ? 0 : null));
  for (const b of boxes) {
    if (b.y < 0 || b.y > 0.1 || b.h > 0.1) continue; // posts, poles, lamp heads: not seen from above
    ctx.fillStyle = b.c;
    const w = Math.max(1, Math.round(b.w * T)),
      d = Math.max(1, Math.round(b.d * T));
    if (b.yaw === undefined) ctx.fillRect(Math.round(b.x * T - w / 2), Math.round(b.z * T - d / 2), w, d);
    else {
      ctx.save();
      ctx.translate(b.x * T, b.z * T);
      ctx.rotate(b.yaw);
      ctx.fillRect((-b.w * T) / 2, (-b.d * T) / 2, b.w * T, b.d * T);
      ctx.restore();
    }
  }
}

// The sea of a street now: how high it stands over its middle level (`tide`) and up to where the sand is wet (`wet`), in blocks
// (game/tide.js), how much of a beach is `bare`, in tiles, and the `seconds` its waves go by.
export function seaNow({ seed, look }) {
  const range = look ? tideRange(plainBase(streetFrame(seed).base), look.liquid) : 0;
  const tide = tideAt(clockDays(), range);
  return {
    tide,
    wet: wetLine(clockDays(), range),
    bare: waterlineAt(tide),
    seconds: clockDays() * DAY_SECONDS * wavePace(look?.liquid).speed,
  };
}

const FOAM = { lava: '#ffd24a' }; // as in three/toon.js; white elsewhere
const WET = 0.72; // how dark sand is that the sea has just left
const GLINT = { s: 3, shows: 0.45 }; // seconds of a glint's turn, and the share of it that it shows
const seas = new WeakMap(); // a cell's map → { made, shores, glints }

// The sea of a cell: sand the tide has left bare, breakers coming in, foam along the land and glinting ripples, over the tiles
// painted once (paintCell). `cellAt(x, y)`: tiles of the cell and those round it, undefined where not made yet; `made`: how many
// of the cells round it are, as its shores are looked for again when one more is.
export function drawSea(ctx, view, cellAt, made) {
  const { liquid, sand } = view.look;
  if (!hasWaves(liquid)) return;
  let sea = seas.get(view.g);
  if (sea?.made !== made) {
    sea = { made, shores: shoresOf(cellAt), glints: glintsOf(cellAt, view.seed) };
    seas.set(view.g, sea);
  }
  if (!sea.glints.length && !sea.shores.length) return;
  const { seconds, bare } = seaNow(view);
  const paths = { sand: new Path2D(), foam: new Path2D(), breakers: new Path2D() };
  // a strip of a shore's tile, from `far` tiles off the land on, `wide` px deep
  const strip = (path, { x, y, dx, dy }, far, wide) => {
    const from = Math.round(far * T);
    const near = (d, long) => (d > 0 ? T - from - wide : d < 0 ? from : 0) + long * T;
    path.rect(near(dx, x), near(dy, y), dx ? wide : T, dy ? wide : T);
  };
  // the place as the 3D scene counts it, so the same waves come in on both
  const [ox, oy] = [view.origin[0] - MIDDLE * W - W / 2, view.origin[1] - MIDDLE * H - H / 2];
  for (const shore of sea.shores) {
    const crest = crestFrom(shore.x + ox + 0.5, shore.y + oy + 0.5, seconds);
    const dry = shore.isSand ? bare : 0;
    if (dry) strip(paths.sand, shore, 0, Math.round(dry * T));
    const washed = crest < 0.6 || crest > SHORE.long - 0.6; // a wave has just come in
    strip(paths.foam, shore, dry, washed ? 2 : 1);
    if (crest > dry + 0.2 && crest < shore.out - 0.1)
      strip(paths.breakers, shore, crest, crest < 1.2 ? 2 : 1);
  }
  const foam = FOAM[liquid] ?? '#ffffff';
  drawGlints(ctx, sea.glints, foam, seconds);
  for (const [name, colour, alpha] of [
    ['breakers', foam, 0.75],
    ['foam', foam, 0.9],
    ['sand', shade(sand, WET), 1], // over the foam of the shore round the corner
  ]) {
    ctx.fillStyle = colour;
    ctx.globalAlpha = alpha;
    ctx.fill(paths[name]);
  }
  ctx.globalAlpha = 1;
}

// `glints`: game/shoreline.js glintsOf.
export function drawGlints(ctx, glints, colour, seconds) {
  const path = new Path2D();
  for (const { x, y, beat } of glints)
    if ((seconds / GLINT.s + beat) % 1 < GLINT.shows) path.rect(Math.round(x * T), Math.round(y * T), 4, 1);
  ctx.fillStyle = colour;
  ctx.globalAlpha = 0.35;
  ctx.fill(path);
  ctx.globalAlpha = 1;
}

const SHOWN = { red: 0, amber: 1, green: 2 };

// Passers-by from above: a tiny figure (head over shirt), much smaller than a story character's sprite; their legs
// show a step while they walk.
export function drawCrowd(ctx, crowd, t) {
  for (const p of crowd.people) {
    const { x, y } = spotOf(crowd, p);
    const px = Math.round(x * T) - 1,
      py = Math.round(y * T) - 5;
    const look = lookOf(String(p.id), p.shirt);
    ctx.fillStyle = look.skin;
    ctx.fillRect(px, py, 3, 2);
    ctx.fillStyle = p.shirt;
    ctx.fillRect(px - 1, py + 2, 5, 3);
    ctx.fillStyle = theme.ink;
    const stride = p.walking && Math.sin(t * 9 + p.id) > 0 ? 1 : 0;
    ctx.fillRect(px + stride, py + 5, 1, 2);
    ctx.fillRect(px + 2 - stride, py + 5, 1, 2);
  }
}
// Animals and birds from above, bigger than life so they can be made out on the small map: an animal is a body with a
// darker head, a bird a pair of wings, with its shadow on the ground below while it flies.
const ANIMAL_PX = 1.7;
const BIRD_PX = 2;
const SHADOW = 'rgb(20 20 30 / 0.3)';
const FUR_EDGE = '#2b2522'; // a game colour, not the theme's: the head and outline of an animal
export function drawWildlife(ctx, { wildlife, birds }) {
  if (!wildlife) return;
  const turned = (x, y, face, draw) => {
    ctx.save();
    ctx.translate(x * T, y * T);
    ctx.rotate(face);
    draw();
    ctx.restore();
  };
  for (const a of wildlife.animals) {
    const { reach, half } = ANIMALS[a.kind];
    const [long, wide] = [reach * 2 * T * ANIMAL_PX, Math.max(4, half * 2 * T * ANIMAL_PX)];
    const { x, y } = animalSpot(a);
    turned(x, y, a.face, () => {
      ctx.fillStyle = FUR_EDGE;
      ctx.fillRect(-long / 2 - 1, -wide / 2 - 1, long + 2, wide + 2);
      ctx.fillStyle = a.coat;
      ctx.fillRect(-long / 2, -wide / 2, long * 0.72, wide);
    });
  }
  for (const b of birds.birds) {
    const { span, coat, wing } = BIRDS[b.kind];
    const across = Math.max(5, span * T * BIRD_PX) * (b.isUp ? 1 : 0.4);
    const shape = (body, wings) => {
      ctx.fillStyle = wings;
      ctx.fillRect(-1.5, -across / 2, 3, across);
      ctx.fillStyle = body;
      ctx.fillRect(-across * 0.3, -1, across * 0.6, 2);
    };
    if (b.isUp) turned(b.x + 0.25, b.y + 0.35, b.face, () => shape(SHADOW, SHADOW));
    turned(b.x, b.y, b.face, () => shape(coat, wing));
  }
}
const BULB_PX = 3;

// One part of a vehicle seen from above, `along` it from its middle, in tiles; its corners are round in the smooth style.
const CORNER = 0.12; // tiles
function fillPart(ctx, along, len, width) {
  const place = [(along - len / 2) * T, (-width / 2) * T, len * T, width * T];
  if (artStyle() === 'blocks') return ctx.fillRect(...place);
  ctx.beginPath();
  ctx.roundRect(...place, Math.min(CORNER, len / 3, width / 3) * T);
  ctx.fill();
}

// Seen from above: each vehicle's parts as rectangles turned to its heading (roofs over bodies). `isIn(x, y)`: whether
// that place is on the map now. `plain`: just the body, for a map too small to show more.
export function drawTraffic(ctx, { traffic }, isIn, plain = false) {
  for (const v of traffic.vehicles) {
    if (v.off) continue;
    const { x, y, yaw } = drawnSpot(traffic, v);
    if (!isIn(x, y)) continue;
    ctx.save();
    ctx.translate(x * T, y * T);
    ctx.rotate(yaw);
    if (plain) {
      ctx.fillStyle = v.colour;
      ctx.fillRect((-v.len / 2) * T, -0.5 * T, v.len * T, T);
    } else
      for (const [forward, , len, , width, look] of VEHICLE_PARTS[v.type]) {
        if (look === 'tyre') continue; // under the body
        ctx.fillStyle = look === 'body' ? v.colour : PART_COLOURS[look];
        fillPart(ctx, forward, len, width);
      }
    ctx.restore();
  }
}

// Each traffic light as one dot in the colour it shows.
const lightsOf = kept((view) => streetRoads(view.g, view.seed, { live: true }).lights);
export function drawLights(ctx, view, t) {
  for (const light of lightsOf(view)) {
    const k = SHOWN[signalAt(light.offset, t)[light.axis]];
    ctx.fillStyle = SIGNALS[k];
    ctx.fillRect(Math.round(light.x * T) - 1, Math.round(light.z * T) - 1, BULB_PX, BULB_PX);
  }
}

const UNDERGROUND_ALPHA = 0.45;

// A rectangle across a line: `along` from..to, `across` from..to, in tiles, turned to the line's axis.
function lineRect(ctx, line, along0, along1, across0, across1) {
  const [x0, x1, y0, y1] =
    line.axis === 'ns' ? [across0, across1, along0, along1] : [along0, along1, across0, across1];
  ctx.fillRect(x0 * T, y0 * T, (x1 - x0) * T, (y1 - y0) * T);
}

// The subway on the 2D map: station entrances always (a sign in the line's colour on the stairs, glass on the
// skylights); in the underground view also the tunnels, stations and trains under the streets.
const subwayOf = kept((view) => streetSubway(view.g, view.seed, view.civ));
export function drawSubway(ctx, view, t) {
  const { lines } = subwayOf(view);
  if (undergroundShown()) {
    ctx.globalAlpha = UNDERGROUND_ALPHA;
    for (const line of lines) {
      ctx.fillStyle = line.colour;
      lineRect(ctx, line, line.startK, line.endK, line.road, line.road + line.width);
      for (const s of line.stations)
        lineRect(
          ctx,
          line,
          s.centre - STATION.half,
          s.centre + STATION.half,
          line.road - 1 - s.out,
          line.road + line.width + 1 + s.out,
        );
    }
    ctx.globalAlpha = 1;
    for (const line of lines)
      for (const train of trainsAt(line, t)) {
        const switching = line.startCrossover || line.endCrossover;
        const across = switching
          ? elevatedTrackPose(line, train.dir, train.centre).across
          : trackAt(line, train.dir);
        ctx.fillStyle = theme.ink;
        lineRect(
          ctx,
          line,
          train.centre - TRAIN_LEN / 2,
          train.centre + TRAIN_LEN / 2,
          across - 0.42,
          across + 0.42,
        );
        ctx.fillStyle = line.colour;
        for (let car = 0; car < TRAIN.cars; car++) {
          const start = train.centre - TRAIN_LEN / 2 + car * (TRAIN.carLen + TRAIN.gap);
          lineRect(ctx, line, start + 0.1, start + TRAIN.carLen - 0.1, across - 0.3, across + 0.3);
        }
      }
  }
  for (const line of lines)
    for (const s of line.stations)
      for (const o of s.openings) {
        if (o.kind === 'skylight') {
          ctx.fillStyle = '#9ad0e6';
          ctx.fillRect(o.x * T + 2, o.y * T + 2, T - 4, T - 4);
          continue;
        }
        ctx.fillStyle = theme.ink; // the stairwell, with the line's sign in it
        ctx.fillRect(o.x * T + 2, o.y * T + 2, T - 4, T - 4);
        ctx.fillStyle = line.colour;
        ctx.fillRect(o.x * T + 5, o.y * T + 5, T - 10, T - 10);
      }
}

const STATION_DECK = '#b3b0a8';

// Elevated railways from above: covered platforms and ground-to-station buildings at stations, twin beams in the
// line's colour, pylon tops between them and the trains on (or under) the beams. Drawn over the traffic.
// Cable cars from above: ropes, tower heads, station roofs with a stripe in the line's colour, and the cabins.
const CABLES_SEEN = 5; // cells: from the one in sight to the edge of the street when it is in the middle
const cablesOf = kept((view) =>
  view.civ === null ? [] : cableCarsNear(streetFrame(view.seed), CABLES_SEEN),
);
export function drawCableCars(ctx, view, t) {
  for (const line of cablesOf(view)) {
    // a rectangle about (along, across), in tiles, turned to the line's axis
    const rect = (along, across, long, wide, colour) => {
      const [x, y] = offLine(line, along, across);
      const [w, h] = line.axis === 'ns' ? [wide, long] : [long, wide];
      ctx.fillStyle = colour;
      ctx.fillRect((x - w / 2) * T, (y - h / 2) * T, w * T, h * T);
    };
    const [from, to] = [line.stations[0].at, line.stations.at(-1).at];
    for (const side of [-1, 1]) rect((from + to) / 2, side * ROPE, to - from, 0.12, '#1d2026');
    for (const s of line.supports) if (s.tower) rect(s.at, 0, 0.4, 2 * ROPE + 0.7, '#6b7480');
    for (const c of cabinsAt(line, t)) rect(c.along, c.across, CABIN.len, CABIN.width, line.colour);
    for (const s of line.stations) {
      rect(s.at, 0, 2 * CABLE_STATION.half, 2 * CABLE_STATION.wide, '#4a5560');
      for (const side of [-1, 1])
        rect(s.at, side * (CABLE_STATION.wide - 0.15), 2 * CABLE_STATION.half, 0.3, line.colour);
    }
  }
}

// `t` null: without the trains.
const elevatedOf = kept((view) => elevatedLines(view.g, view.seed, view.civ));
export function drawElevated(ctx, view, t) {
  for (const line of elevatedOf(view)) {
    const startK = line.startK ?? 0;
    const endK = line.endK ?? line.length;
    for (const s of line.stations) {
      for (const wing of s.wings ?? []) {
        const a0 = wing.side < 0 ? wing.adj - (wing.depth - 1) : wing.adj;
        const a1 = wing.side < 0 ? wing.adj + 1 : wing.adj + wing.depth;
        ctx.fillStyle = '#3a3f48';
        lineRect(ctx, line, wing.from + 0.06, wing.to - 0.06, a0 + 0.06, a1 - 0.06);
        ctx.fillStyle = line.colour;
        const trim0 = wing.side < 0 ? a1 - 0.22 : a0 + 0.06;
        const trim1 = wing.side < 0 ? a1 - 0.06 : a0 + 0.22;
        lineRect(ctx, line, wing.from + 0.14, wing.to - 0.14, trim0, trim1);
      }
      ctx.fillStyle = STATION_DECK;
      const from = Math.max(startK, s.centre - STATION_HALF),
        to = Math.min(endK, s.centre + STATION_HALF);
      if (to <= from) continue;
      lineRect(ctx, line, from, to, line.road - PLATFORM.out, line.road + PLATFORM.in);
      lineRect(
        ctx,
        line,
        from,
        to,
        line.road + line.width - PLATFORM.in,
        line.road + line.width + PLATFORM.out,
      );
    }
    ctx.fillStyle = line.colour;
    for (const dir of [1, -1]) {
      const across = trackAt(line, dir);
      lineRect(ctx, line, startK, endK, across - 0.09, across + 0.09);
    }
    for (const [sw, swDir] of [
      [line.startCrossover, 1],
      [line.endCrossover, -1],
    ]) {
      if (!sw) continue;
      const [sw0, sw1] = sw;
      if (sw1 <= startK || sw0 >= endK) continue;
      const ca0 = Math.max(startK, sw0),
        ca1 = Math.min(endK, sw1);
      const c0 = elevatedTrackPose(line, swDir, ca0).across;
      const c1 = elevatedTrackPose(line, swDir, ca1).across;
      ctx.strokeStyle = line.colour;
      ctx.lineWidth = Math.max(1.5, 0.18 * T);
      ctx.beginPath();
      if (line.axis === 'ns') {
        ctx.moveTo(c0 * T, ca0 * T);
        ctx.lineTo(c1 * T, ca1 * T);
      } else {
        ctx.moveTo(ca0 * T, c0 * T);
        ctx.lineTo(ca1 * T, c1 * T);
      }
      ctx.stroke();
    }
    ctx.fillStyle = theme.ink;
    for (const k of line.pylons)
      lineRect(
        ctx,
        line,
        k + 0.5 - PYLON,
        k + 0.5 + PYLON,
        line.road + line.width / 2 - PYLON,
        line.road + line.width / 2 + PYLON,
      );
    for (const train of t === null ? [] : trainsAt(line, t)) {
      const tFrom = Math.max(startK + 0.2, train.centre - ELEVATED_TRAIN_LEN / 2);
      const tTo = Math.min(endK - 0.2, train.centre + ELEVATED_TRAIN_LEN / 2);
      if (tTo - tFrom < 0.8) continue;
      for (let car = 0; car < ELEVATED_TRAIN.cars; car++) {
        const start =
          train.centre - ELEVATED_TRAIN_LEN / 2 + car * (ELEVATED_TRAIN.carLen + ELEVATED_TRAIN.gap);
        const c0 = Math.max(startK + 0.25, start + 0.05);
        const c1 = Math.min(endK - 0.25, start + ELEVATED_TRAIN.carLen - 0.05);
        if (c1 - c0 < 0.4) continue;
        const carMid = (c0 + c1) / 2;
        const across =
          line.startCrossover || line.endCrossover
            ? elevatedTrackPose(line, train.dir, carMid).across
            : trackAt(line, train.dir);
        ctx.fillStyle = theme.ink;
        lineRect(ctx, line, c0 - 0.05, c1 + 0.05, across - 0.42, across + 0.42);
        ctx.fillStyle = '#e9e6df';
        lineRect(ctx, line, c0, c1, across - 0.36, across + 0.36);
        ctx.fillStyle = line.colour;
        lineRect(ctx, line, c0, c1, across - 0.08, across + 0.08);
      }
    }
  }
}

// Highways from above: the lower north-south decks, then the ramps (lowest first), then the east-west decks on
// top, each with its vehicles (`sim`: its live traffic, if any), so whatever is higher is drawn over what passes under it.
// Arrows on a ramp, the way its traffic drives.
function rampArrows(ctx, ramp) {
  ctx.strokeStyle = HIGHWAY_COLOURS.line;
  ctx.lineWidth = 0.12 * T;
  ctx.beginPath();
  for (const share of [0.3, 0.5, 0.7]) {
    const { x, y, yaw } = pathPoint(ramp, ramp.length * share);
    const at = (along, side) => [
      (x + Math.cos(yaw) * along - Math.sin(yaw) * side) * T,
      (y + Math.sin(yaw) * along + Math.cos(yaw) * side) * T,
    ];
    ctx.moveTo(...at(-0.3, -0.35));
    ctx.lineTo(...at(0.2, 0));
    ctx.lineTo(...at(-0.3, 0.35));
  }
  ctx.stroke();
}
const highwaysOf = kept((view) => streetHighways(view.g, view.seed, view.civ));
export function drawHighways(ctx, view, sim = null) {
  const hw = sim?.hw ?? highwaysOf(view);
  const vehicles = sim?.vehicles ?? [];
  const layers = [
    ...hw.roads.map((road) => ({ road, h: LEVEL[road.axis], coastal: false })),
    ...(hw.coastalRoads ?? []).map((road) => ({ road, h: road.level ?? LEVEL[road.axis], coastal: true })),
    ...hw.ramps.map((ramp) => ({ ramp, h: ramp.pts.reduce((sum, p) => sum + p.h, 0) / ramp.pts.length })),
    // the barrier down the middle of a curve, over its four lanes
    ...(hw.coastalCurves ?? []).map(({ pts, level }) => ({ middle: pts, h: level + 0.001 })),
    ...hw.ramps.filter((r) => r.divider).map((r) => ({ middle: r.divider, h: LEVEL.ew + 0.001 })), // and of an end ramp
  ].sort((a, b) => a.h - b.h);
  for (const layer of layers) {
    if (layer.middle) {
      ctx.strokeStyle = HIGHWAY_COLOURS.barrier;
      ctx.lineWidth = 0.12 * T;
      ctx.beginPath();
      layer.middle.forEach((p, i) => (i ? ctx.lineTo(p.x * T, p.y * T) : ctx.moveTo(p.x * T, p.y * T)));
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = ctx.strokeStyle = HIGHWAY_COLOURS.asphalt;
    if (layer.road) {
      const { axis, road, centre } = layer.road;
      const line = { axis };
      const len = axis === 'ns' ? H : W;
      const from = layer.road.kMin ?? 0;
      const to = layer.road.kMax ?? len;
      lineRect(ctx, line, from, to, centre - MAIN_HALF.plain, centre + MAIN_HALF.plain);
      if (!layer.coastal) {
        // six lanes inside an interchange
        for (const c of hw.crossings) {
          if ((axis === 'ns' ? c.nsRoad : c.ewRoad) !== road) continue;
          const at = axis === 'ns' ? c.y : c.x;
          const zFrom = Math.max(from, at - REACH);
          const zTo = Math.min(to, at + REACH);
          if (zTo > zFrom) {
            lineRect(ctx, line, zFrom, zTo, centre - MAIN_HALF.zone, centre + MAIN_HALF.zone);
          }
        }
        // more lanes where it is built up, a strip a tile where the deck widens
        const spans = layer.road.spans ?? [];
        for (let k = spans.length ? from : to; k < to; k++) {
          const half = deckHalfAt(spans, Math.min(k + 0.5, to));
          lineRect(ctx, line, k, Math.min(k + 1, to), centre - half, centre + half);
        }
      }
      ctx.fillStyle = HIGHWAY_COLOURS.barrier;
      lineRect(ctx, line, from, to, centre - 0.06, centre + 0.06);
    } else {
      ctx.lineWidth = RAMP_W * T;
      ctx.beginPath();
      layer.ramp.pts.forEach((p, i) => (i ? ctx.lineTo(p.x * T, p.y * T) : ctx.moveTo(p.x * T, p.y * T)));
      ctx.stroke();
      if (layer.ramp.part === 'access') rampArrows(ctx, layer.ramp);
    }
    for (const v of vehicles) {
      if (v.off) continue;
      const onThis = layer.road
        ? (v.path.kind === 'main' || v.path.city) &&
          v.path.road === layer.road.road &&
          (v.path.dir[0] === 0) === (layer.road.axis === 'ns')
        : v.path === layer.ramp;
      if (!onThis) continue;
      const p = highwaySpot(v);
      ctx.save();
      ctx.translate(p.x * T, p.y * T);
      ctx.rotate(p.yaw);
      for (const [forward, , len, , width, look] of VEHICLE_PARTS[v.type]) {
        if (look === 'tyre') continue;
        ctx.fillStyle = look === 'body' ? v.colour : PART_COLOURS[look];
        fillPart(ctx, forward, len, width);
      }
      ctx.restore();
    }
  }
}

const SKY_SHADOW_ALPHA = 0.25;

// Flying cars from above, over everything else, each with a faint shadow on the street far below.
export function drawSky(ctx, sky) {
  if (!sky) return;
  for (const v of sky.vehicles) {
    if (v.off) continue;
    const p = skyStreetSpot(sky, v);
    ctx.save();
    ctx.translate(p.x * T, p.y * T);
    ctx.rotate(p.yaw);
    ctx.globalAlpha = SKY_SHADOW_ALPHA;
    ctx.fillStyle = theme.ink;
    ctx.fillRect((-v.len / 2) * T + 3, -0.3 * T + 3, v.len * T, 0.6 * T);
    ctx.globalAlpha = 1;
    for (const [forward, , len, , width, look] of SKY_PARTS[v.type]) {
      ctx.fillStyle = look === 'body' ? v.colour : SKY_COLOURS[look];
      fillPart(ctx, forward, len, width);
    }
    ctx.restore();
  }
}

const mod = (v, n) => ((v % n) + n) % n;
// Planes at the airports and ships at the ports seen from above, their model parts lowest first (the same
// timetables and models as the 3D view: game/airTraffic.js, game/shipTraffic.js, game/portWork.js). Planes high up are left out.
const partsOf = new Map();
const topParts = (kind, make) => {
  if (!partsOf.has(kind))
    partsOf.set(
      kind,
      [...make(kind)].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2)),
    );
  return partsOf.get(kind);
};
// `isIn(x, y, reach)`: whether a place in the view's tiles is on the map now, or within `reach` of it.
export function drawAirAndSea(ctx, view, t, isIn) {
  const { civ } = view;
  const frame = streetFrame(view.seed);
  if (!frame.wrap) return;
  const near = (gx, gy, reach) => {
    const x = mod(gx - frame.gx0 + PLANET_W / 2, PLANET_W) - PLANET_W / 2,
      y = gy - frame.gy0;
    return isIn(x, y, reach) ? { x, y } : null;
  };
  const draw = (at, heading, parts, colourOf) => {
    ctx.save();
    ctx.translate(at.x * T, at.y * T);
    ctx.rotate(heading);
    for (const p of parts) {
      ctx.fillStyle = colourOf(p.c);
      ctx.fillRect((p.x - p.l / 2) * T, (p.z - p.w / 2) * T, p.l * T, p.w * T);
    }
    ctx.restore();
  };
  if (hasAirports(civ))
    for (const a of planetAirports(frame.base))
      for (const p of airportTraffic(a, frame.base, t)) {
        const at = p.y < 12 && near(a.gx + p.u, a.gy + p.v, 20);
        if (at)
          draw(at, p.heading, topParts(p.kind, vehicleParts), (c) =>
            c === 'livery' ? LIVERIES[p.livery ?? 0] : c,
          );
      }
  if (hasPorts(civ)) {
    for (const v of planetShips(frame.base, t)) {
      const at = near(v.gx, v.gy, 40);
      if (at) draw(at, v.mapHeading, topParts(v.kind, shipParts), (c) => (c === 'hull' ? v.hull : c));
    }
    for (const p of planetPorts(frame.base)) {
      if (!near(p.gx + p.w / 2, p.gy + p.h / 2, Math.max(p.w, p.h))) continue;
      const work = portWork(p, frame.base, t).filter((g) => !(g.pitch > 0.7)); // upright arms: nothing to see from above
      for (const g of work.sort((a, b) => a.y - b.y)) {
        const v = onPlanet(p, g);
        const at = near(v.gx, v.gy, 4);
        if (at)
          draw(at, v.mapHeading, topParts(g.kind, workParts), (c) =>
            c === 'own' ? (g.c ?? TRUCK_PAINT) : c,
          );
      }
    }
  }
}

const NIGHT_SHADE = '#0b1230';
const NIGHT_ALPHA = 0.55; // dark, but the map stays readable

// How dark it is on the street, 0 to 1, and the share of windows that are lit.
export function nightNow(civ) {
  const time = stepDayTime();
  return { dark: 1 - lightAt(time), share: litShare(time, civ) };
}
// After dark the map is dimmed… (`area`: x, y, w, h in tiles)
export function drawDark(ctx, dark, { x, y, w, h }) {
  if (dark <= 0) return;
  ctx.globalAlpha = NIGHT_ALPHA * dark;
  ctx.fillStyle = NIGHT_SHADE;
  ctx.fillRect(x * T, y * T, w * T, h * T);
  ctx.globalAlpha = 1;
}
// …and lit windows show as dots on the buildings, coming on one by one. Territory and characters are drawn over it, so
// they stay clear.
export function drawWindows(ctx, view, share) {
  if (!share) return;
  ctx.fillStyle = GLASS_LIT;
  for (const w of windowsOf(view)) if (w.rank < share) ctx.fillRect(w.px, w.py, 3, 3);
}

// Two windows per building tile, each with its own moment to light.
const windowsOf = kept((view) =>
  view.g.flatMap((cell, i) => {
    if (cell.n !== NAMES.bld) return [];
    const x = i % W,
      y = Math.floor(i / W);
    return [4, 10].map((dx) => ({
      px: x * T + dx,
      py: y * T + 7,
      rank: windowRank(view.seed, x * T + dx, y),
    }));
  }),
);
