// Map rendering: pixel-art tiles (flat colour in space), then characters with a tier ring, sprite, selection box and name label.
import { parkingBoxes } from '../game/parking.js';
import { airportBoxes, planetAirports, hasAirports, PLANET_W } from '../game/airports.js';
import { airportTraffic, vehicleParts, LIVERIES } from '../game/airTraffic.js';
import { planetShips, shipParts } from '../game/shipTraffic.js';
import { portBoxes, hasPorts } from '../game/ports.js';
import { TIERS, BASE, W, H, T, NAMES, streetFrame } from '../game/world.js';
import { state, characters, colourOf } from '../game/state.js';
import { clamp } from '../game/sim.js';
import { groundOf, originOf } from '../game/ground.js';
import { THEME_EVENT } from './theme.js';
import { hasPattern, tileVariant, lookOf, SPRITE_H, GLASS_LIT } from '../game/pixelPatterns.js';
import { tileCanvas, spriteCanvas } from './pixelArt.js';
import { territoryOf } from '../game/territory.js';
import { onWater, BOAT_PARTS } from '../game/figure.js';
import { streetRoads, SIGNALS } from '../game/roads.js';
import { VEHICLE_PARTS, PART_COLOURS, signalAt, drawnSpot } from '../game/traffic.js';
import { cableCarsNear, cabinsAt, offLine, CABIN, ROPE, STATION as CABLE_STATION } from '../game/cableCar.js';
import { liveTraffic } from './traffic.js';
import { spotOf } from '../game/crowd.js';
import { ANIMALS } from '../game/animals.js';
import { animalSpot } from '../game/wildlife.js';
import { BIRDS } from '../game/birds.js';
import { streetSubway, trainsAt, trackAt, TRAIN, TRAIN_LEN, STATION } from '../game/subway.js';
import { civLevel } from '../game/civilization.js';
import { HIGHWAY_COLOURS, LEVEL, REACH } from '../game/highways.js';
import { MAIN_HALF, RAMP_W } from '../game/interchange.js';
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
import { stepPosition } from '../game/motion.js';
import { swims, flightHeight } from '../game/behaviour.js';
import { worldTime } from './clock.js';
import { stepDayTime } from './daytime.js';
import { lightAt, litShare, windowRank } from '../game/dayNight.js';

const MAX_RING = 6;
const SPRITE_RISE = SPRITE_H - T;
const LABEL_FONT = '600 10px "IBM Plex Mono", monospace';
const WASH_ALPHA = 0.22; // faint, so the pixel art still reads under it
const EDGE = 2; // px of border drawn inside a tile where the holder changes
let showTerritory = true;
let territoryLayer = { g: null, canvas: null };
let roadLayer = { g: null, canvas: null, lights: [] };
let subwayLayer = { g: null, subway: null };
let elevatedLayer = { g: null, lines: [] };
let windowLayer = { g: null, windows: [] };

// F key: show or hide faction territory on the 2D map.
export function toggleTerritory() {
  showTerritory = !showTerritory;
  return showTerritory;
}

// Labels, markers and the selection box follow the Draftline theme; map tiles keep their game colours.
const theme = { ink: '#201b17', paper: '#eee6d8', accent: '#1547c5' };
function refreshThemeColours() {
  const css = getComputedStyle(document.documentElement);
  for (const k of Object.keys(theme)) theme[k] = css.getPropertyValue('--' + k).trim() || theme[k];
  territoryLayer = { g: null, canvas: null }; // banner poles use the theme ink
}

const HULL = BOAT_PARTS.find((p) => p.name === 'hull').colour;
const RIM = BOAT_PARTS.find((p) => p.name === 'gunwaleL').colour;
const BOAT_RISE = 2; // px the sprite sits up, standing in the boat

// A little rowboat under a character on water, in the same browns as the 3D boat.
function drawBoat(ctx, px, py) {
  ctx.fillStyle = HULL;
  ctx.fillRect(px + 1, py + 11, 14, 3);
  ctx.fillRect(px + 3, py + 14, 10, 1);
  ctx.fillStyle = RIM;
  ctx.fillRect(px, py + 10, 16, 1);
}

const FLY_PX = 12; // how far up a flyer is drawn at cruising height
const WATERLINE = 6; // px below the head where a swimmer's sprite disappears into the water

// What the character is doing, as 2D cues: up in the air, in the water (swimming or in a boat), a jab in a fight.
function cuesFor(c, at, now) {
  const wet = onWater(groundOf(state.view).cell(c.x, c.y));
  const flying = c.act?.kind === 'fly';
  const lift = Math.round(flightHeight(c, now) * FLY_PX);
  const swimming =
    (wet || (at.moving && ['wadeIn', 'climbOut'].includes(c.step?.motion))) && swims(c) && !flying;
  // how deep: past the bank's edge the water climbs from the feet to the shoulders; climbing out, it falls away again
  const motion = at.moving ? c.step?.motion : null;
  const depth =
    motion === 'wadeIn' ? Math.max(0, at.k * 2 - 1) : motion === 'climbOut' ? Math.max(0, 1 - at.k * 2) : 1;
  const rowing = (wet || (at.moving && c.step?.motion === 'row')) && !swims(c) && !flying; // boat until they step out
  const fighting = c.act?.kind === 'fight';
  const jab = fighting ? Math.round(Math.sin(now * Math.PI * 4)) : 0;
  const running = at.moving && c.step?.motion === 'run';
  return { lift, swimming, depth, rowing, flying, jab, running };
}

function drawCharacter(ctx, c, layer) {
  const now = worldTime();
  const at = stepPosition(c, now);
  const cue = cuesFor(c, at, now);
  const px = Math.round(at.x * T) + cue.jab;
  const afloat = cue.rowing;
  const ground = Math.round(at.y * T);
  const py = ground - (afloat ? BOAT_RISE : 0) - cue.lift;
  const ring = clamp(c.t - BASE[layer], 0, MAX_RING); // bigger ring = stronger than this layer's base tier
  const colour = colourOf(c);

  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(px + 8, ground + 14, 6 + ring * 1.5, 3 + ring * 0.75, 0, 0, 6.3); // ground ring at the feet
  ctx.stroke();
  if (cue.lift) {
    ctx.fillStyle = theme.ink; // a flyer's shadow on the ground below
    ctx.beginPath();
    ctx.ellipse(px + 8, ground + 14, 5, 2, 0, 0, 6.3);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Sprites are 1.5 tiles tall: the feet sit on the character's tile, the head pokes into the tile above.
  const strides = cue.running ? 8 : 4; // steps per tile: quicker when running
  const frame = afloat || cue.flying || !at.moving ? 0 : Math.floor(at.k * strides) % 2;
  const sprite = spriteCanvas(frame, lookOf(c.name, colour, c.hurt));
  if (cue.swimming) {
    // only what is above the water shows (head and shoulders when swimming), with a ripple round them
    const shown = Math.round(SPRITE_H - (SPRITE_H - SPRITE_RISE - WATERLINE) * cue.depth);
    ctx.drawImage(sprite, 0, 0, T, shown, px, py - SPRITE_RISE, T, shown);
    ctx.strokeStyle = theme.paper;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(px + 8, py - SPRITE_RISE + shown, 7, 2, 0, 0, 6.3);
    ctx.stroke();
    ctx.globalAlpha = 1;
  } else ctx.drawImage(sprite, px, py - SPRITE_RISE);
  if (afloat) drawBoat(ctx, px, py + BOAT_RISE);

  if (c === state.selected) {
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 1, py - SPRITE_RISE + 1, T - 2, T + SPRITE_RISE - 2);
  }
  if (c === state.controlled) {
    ctx.fillStyle = theme.paper;
    ctx.fillRect(px + 6, py - SPRITE_RISE - 4 - (state.frame % 2), 4, 2);
  }
  if (c === state.selected || c === state.controlled) {
    ctx.font = LABEL_FONT;
    ctx.fillStyle = theme.paper;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 3;
    const label = c.name + ' · ' + TIERS[c.t].name;
    ctx.strokeText(label, px - 6, py - SPRITE_RISE - 7);
    ctx.fillText(label, px - 6, py - SPRITE_RISE - 7);
  }
}

// Territory is drawn once per map into its own canvas, then copied each frame.
function paintTerritory(view) {
  const { owner, seats } = territoryOf(view);
  const canvas = document.createElement('canvas');
  canvas.width = W * T;
  canvas.height = H * T;
  const ctx = canvas.getContext('2d');
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : owner[y * W + x]);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const f = at(x, y);
      if (f < 0) continue;
      const px = x * T,
        py = y * T;
      ctx.fillStyle = view.fac[f].c;
      ctx.globalAlpha = WASH_ALPHA;
      ctx.fillRect(px, py, T, T);
      ctx.globalAlpha = 0.9;
      if (at(x, y - 1) !== f) ctx.fillRect(px, py, T, EDGE);
      if (at(x, y + 1) !== f) ctx.fillRect(px, py + T - EDGE, T, EDGE);
      if (at(x - 1, y) !== f) ctx.fillRect(px, py, EDGE, T);
      if (at(x + 1, y) !== f) ctx.fillRect(px + T - EDGE, py, EDGE, T);
    }
  ctx.globalAlpha = 1;
  seats.forEach((s, f) => {
    const px = s.x * T,
      py = s.y * T;
    ctx.fillStyle = theme.ink;
    ctx.fillRect(px + 4, py + 2, 2, 12); // banner pole
    ctx.fillRect(px + 6, py + 2, 8, 6);
    ctx.fillStyle = view.fac[f].c;
    ctx.fillRect(px + 7, py + 3, 6, 4);
  });
  return canvas;
}

// Street roads seen from above, matching the 3D street: kerbs, bridge railings, the lane lines and zebra crossings.
// Painted once per map into its own canvas, like territory. Lamps and lights are left out: from above they are dots.
function paintRoads(view, key) {
  const canvas = document.createElement('canvas');
  canvas.width = W * T;
  canvas.height = H * T;
  const ctx = canvas.getContext('2d');
  const { boxes } = streetRoads(view.g, key);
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
  return canvas;
}

function drawRoads(ctx, view) {
  if (roadLayer.g !== view.g)
    roadLayer = {
      g: view.g,
      canvas: paintRoads(view, view.seed),
      lights: streetRoads(view.g, view.seed, { live: true }).lights,
    };
  ctx.drawImage(roadLayer.canvas, 0, 0);
}

const SHOWN = { red: 0, amber: 1, green: 2 };

// Passers-by from above: a tiny figure (head over shirt), much smaller than a story character's sprite; their legs
// show a step while they walk.
function drawCrowd(ctx, crowd, t) {
  for (const p of crowd.people) {
    if (p.off) continue;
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
function drawWildlife(ctx, { wildlife, birds }) {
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

// Seen from above: each vehicle's parts as rectangles turned to its heading (roofs over bodies), and each traffic
// light as one dot in the colour it shows.
function drawTraffic(ctx) {
  const live = liveTraffic();
  if (!live) return;
  const { traffic, t } = live;
  for (const v of traffic.vehicles) {
    if (v.off) continue;
    const { x, y, yaw } = drawnSpot(traffic, v);
    if (x < -2 || y < -2 || x > W + 2 || y > H + 2) continue; // in a neighbouring street: off this map
    ctx.save();
    ctx.translate(x * T, y * T);
    ctx.rotate(yaw);
    for (const [forward, , len, , width, look] of VEHICLE_PARTS[v.type]) {
      if (look === 'tyre') continue; // under the body
      ctx.fillStyle = look === 'body' ? v.colour : PART_COLOURS[look];
      ctx.fillRect((forward - len / 2) * T, (-width / 2) * T, len * T, width * T);
    }
    ctx.restore();
  }
  drawCrowd(ctx, live.crowd, t);
  for (const light of roadLayer.lights) {
    const k = SHOWN[signalAt(light.offset, t)[light.axis]];
    ctx.fillStyle = SIGNALS[k];
    ctx.fillRect(Math.round(light.x * T) - 1, Math.round(light.z * T) - 1, BULB_PX, BULB_PX);
  }
}

function drawTerritory(ctx, view) {
  if (territoryLayer.g !== view.g) territoryLayer = { g: view.g, canvas: paintTerritory(view) };
  ctx.drawImage(territoryLayer.canvas, 0, 0);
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
function drawSubway(ctx, view) {
  if (subwayLayer.g !== view.g)
    subwayLayer = {
      g: view.g,
      subway: streetSubway(view.g, view.seed, civLevel(state.root, state.path, state.realms)),
    };
  const { lines } = subwayLayer.subway;
  if (undergroundShown()) {
    const t = liveTraffic()?.t ?? 0;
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
          line.road - 1,
          line.road + line.width + 1,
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
let cableLayer = { g: null, lines: [] };
function drawCableCars(ctx, view) {
  if (cableLayer.g !== view.g) {
    const civ = civLevel(state.root, state.path, state.realms);
    cableLayer = { g: view.g, lines: civ === null ? [] : cableCarsNear(streetFrame(view.seed), 1) };
  }
  const t = liveTraffic()?.t ?? 0;
  for (const line of cableLayer.lines) {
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

function drawElevated(ctx, view) {
  if (elevatedLayer.g !== view.g)
    elevatedLayer = {
      g: view.g,
      lines: elevatedLines(view.g, view.seed, civLevel(state.root, state.path, state.realms)),
    };
  const t = liveTraffic()?.t ?? 0;
  for (const line of elevatedLayer.lines) {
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
    for (const train of trainsAt(line, t)) {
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
// top, each with its vehicles, so whatever is higher is drawn over what passes under it.
function drawHighways(ctx) {
  const live = liveTraffic();
  if (!live) return;
  const { hw, vehicles } = live.highway;
  const layers = [
    ...hw.roads.map((road) => ({ road, h: LEVEL[road.axis], coastal: false })),
    ...(hw.coastalRoads ?? []).map((road) => ({ road, h: road.level ?? LEVEL[road.axis], coastal: true })),
    ...hw.ramps.map((ramp) => ({ ramp, h: ramp.pts.reduce((sum, p) => sum + p.h, 0) / ramp.pts.length })),
  ].sort((a, b) => a.h - b.h);
  for (const layer of layers) {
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
        // six lanes through city streets
        for (const [a, b] of layer.road.spans ?? []) {
          const [zFrom, zTo] = [Math.max(from, a), Math.min(to, b)];
          if (zTo > zFrom) lineRect(ctx, line, zFrom, zTo, centre - MAIN_HALF.zone, centre + MAIN_HALF.zone);
        }
      }
      ctx.fillStyle = HIGHWAY_COLOURS.barrier;
      lineRect(ctx, line, from, to, centre - 0.06, centre + 0.06);
    } else {
      ctx.lineWidth = RAMP_W * T;
      ctx.beginPath();
      layer.ramp.pts.forEach((p, i) => (i ? ctx.lineTo(p.x * T, p.y * T) : ctx.moveTo(p.x * T, p.y * T)));
      ctx.stroke();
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
        ctx.fillRect((forward - len / 2) * T, (-width / 2) * T, len * T, width * T);
      }
      ctx.restore();
    }
  }
}

const SKY_SHADOW_ALPHA = 0.25;

// Flying cars from above, over everything else, each with a faint shadow on the street far below.
function drawSky(ctx) {
  const sky = liveTraffic()?.sky;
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
      ctx.fillRect((forward - len / 2) * T, (-width / 2) * T, len * T, width * T);
    }
    ctx.restore();
  }
}

const mod = (v, n) => ((v % n) + n) % n;
// Planes at the airports and ships at the ports seen from above, their model parts lowest first (the same
// timetables and models as the 3D view: game/airTraffic.js, game/shipTraffic.js). Planes high up are left out.
const partsOf = new Map();
const topParts = (kind, make) => {
  if (!partsOf.has(kind))
    partsOf.set(
      kind,
      [...make(kind)].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2)),
    );
  return partsOf.get(kind);
};
function drawAirAndSea(ctx, view) {
  const civ = civLevel(state.root, state.path, state.realms);
  const frame = streetFrame(view.seed);
  if (!frame.wrap) return;
  const t = liveTraffic()?.t ?? 0;
  const near = (gx, gy, reach) => {
    const x = mod(gx - frame.gx0 + PLANET_W / 2, PLANET_W) - PLANET_W / 2,
      y = gy - frame.gy0;
    return x > -reach && x < W + reach && y > -reach && y < H + reach ? { x, y } : null;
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
  if (hasPorts(civ))
    for (const v of planetShips(frame.base, t)) {
      const at = near(v.gx, v.gy, 40);
      if (at) draw(at, v.mapHeading, topParts(v.kind, shipParts), (c) => (c === 'hull' ? v.hull : c));
    }
}

const NIGHT_SHADE = '#0b1230';
const NIGHT_ALPHA = 0.55; // dark, but the map stays readable

// After dark the street is dimmed and lit windows show as dots on the buildings, coming on one by one. Territory
// and characters are drawn over it, so they stay clear.
function drawNight(ctx, view) {
  const time = stepDayTime();
  const dark = 1 - lightAt(time);
  if (dark > 0) {
    ctx.globalAlpha = NIGHT_ALPHA * dark;
    ctx.fillStyle = NIGHT_SHADE;
    ctx.fillRect(0, 0, W * T, H * T);
    ctx.globalAlpha = 1;
  }
  const share = litShare(time, civLevel(state.root, state.path, state.realms));
  if (!share) return;
  if (windowLayer.g !== view.g) windowLayer = { g: view.g, windows: buildingWindows(view) };
  ctx.fillStyle = GLASS_LIT;
  for (const w of windowLayer.windows) if (w.rank < share) ctx.fillRect(w.px, w.py, 3, 3);
}

// Two windows per building tile, each with its own moment to light.
const buildingWindows = (view) =>
  view.g.flatMap((cell, i) => {
    if (cell.n !== NAMES.bld) return [];
    const x = i % W,
      y = Math.floor(i / W);
    return [4, 10].map((dx) => ({
      px: x * T + dx,
      py: y * T + 7,
      rank: windowRank(view.seed, x * T + dx, y),
    }));
  });

function drawFrame(ctx) {
  const v = state.view;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const cell = v.g[y * W + x];
      if (hasPattern(cell.n))
        ctx.drawImage(tileCanvas(cell.tex ?? cell.n, 'top', cell.c, tileVariant(x, y)), x * T, y * T, T, T); // 32 px art, drawn at the map's 16
      else {
        ctx.fillStyle = cell.c;
        ctx.fillRect(x * T, y * T, T, T);
      }
    }
  }
  if (v.L === 0) {
    drawRoads(ctx, v);
    drawTraffic(ctx);
    const live = liveTraffic();
    if (live) drawWildlife(ctx, live);
    drawSubway(ctx, v);
    drawElevated(ctx, v);
    drawHighways(ctx);
    drawCableCars(ctx, v);
    drawAirAndSea(ctx, v);
    drawSky(ctx);
    drawNight(ctx, v);
  }
  if (showTerritory) drawTerritory(ctx, v);
  if (state.picked) {
    ctx.setLineDash([3, 2]);
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(state.picked.x * T + 1, state.picked.y * T + 1, T - 2, T - 2);
    ctx.setLineDash([]);
  }
  if (state.hover) {
    ctx.strokeStyle = theme.paper;
    ctx.lineWidth = 1;
    ctx.strokeRect(state.hover.x * T + 0.5, state.hover.y * T + 0.5, T - 1, T - 1);
  }
  // people stand on street tiles, of which the map shows one cell
  const [ox, oy] = originOf(v);
  ctx.save();
  ctx.translate(-ox * T, -oy * T);
  for (const c of characters()) {
    const isNear = c.x >= ox - 1 && c.y >= oy - 1 && c.x <= ox + W && c.y <= oy + H;
    if (isNear && (!v.street || c.hero || c.awake)) drawCharacter(ctx, c, v.L);
  }
  ctx.restore();
}

export function startDrawing(canvas) {
  refreshThemeColours();
  document.addEventListener(THEME_EVENT, refreshThemeColours);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', refreshThemeColours);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const loop = () => {
    drawFrame(ctx);
    requestAnimationFrame(loop);
  };
  loop();
}

// Grid tile under the mouse, clamped to the map.
export function tileFromEvent(canvas, e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: clamp(Math.floor(((e.clientX - r.left) / r.width) * W), 0, W - 1),
    y: clamp(Math.floor(((e.clientY - r.top) / r.height) * H), 0, H - 1),
  };
}
