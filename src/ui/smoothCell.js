// One cell of a street from above in the smooth style, as two pictures: `ground` (land, water, roads; exactly the cell) and
// `over` (roofs, trees and their shadows, with a margin, as they reach over the cell's edges). Drawn from what the 3D
// view draws: game/streetTerrain.js, structures.js, solids.js (plants), roads.js, fields.js.
import { W, H, T, NAMES, P } from '../game/world.js';
import { streetTerrain } from '../game/streetTerrain.js';
import { TRAIL } from '../game/streetLook.js';
import { streetLift } from '../game/mountainRoutes.js';
import { mountainRoadBoxes } from '../game/mountainRoads.js';
import { grownPlants, groundHeights, plantStand } from '../game/solids.js';
import { GIANT_CUBE, GIANT_FORMS, giantSize, plantLook } from '../game/space.js';
import { featureCubes, parkFeatures, streetStructures } from '../game/structures.js';
import { mergeCubes } from '../game/mergeCubes.js';
import { fieldTile } from '../game/fields.js';
import { streetRoads } from '../game/roads.js';
import { parkingBoxes } from '../game/parking.js';
import { airportBoxes } from '../game/airports.js';
import { portBoxes } from '../game/ports.js';
import { TIDE_MAX } from '../game/tide.js';
import { hasWaves } from '../game/waves.js';
import { glintsOf } from '../game/shoreline.js';
import { SHADOW, clamp, css, disc, rgbOf, tone } from './mapPaint.js';
import { BED, breakersOf, paintBank, shoreColours } from './smoothSea.js';

export const MARGIN = 2; // tiles that `over` reaches past the cell
const PLAZA = '#8a8a90'; // the paving under every structure
const ASPHALT = P.road[0];
const ROAD_PAST = 2; // tiles past a cell's edge from where a winding road still reaches in
const FLAT = 0.1; // blocks: lower than this it is painted on the ground

const newCanvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

// `around`: the cells round this one that are made, itself included, [{ dx, dy, view }]. A generator: yields between pieces of
// some ms and returns { ground, over, shores }; `shores` (smoothSea.js) are left out of `ground`.
export function* smoothCellSteps(view, around) {
  const { g, seed, civ, look } = view;
  const terrain = streetTerrain(
    around.map(({ dx, dy, view: { g: land, seed: own } }) => ({
      dx,
      dy,
      g: land,
      groundOf: groundHeights({ g: land, seed: own }, streetLift(own), null),
    })),
    seed,
  );
  const ground = newCanvas(W * T, H * T);
  const ctx = ground.getContext('2d');
  yield;
  yield* paintLand(ctx, terrain, look);
  const shores = yield* paintWater(ctx, terrain, view);
  yield;
  paintTrails(ctx, terrain, g);
  paintPaved(ctx, terrain, g);
  const boxes = [
    ...streetRoads(g, seed, { past: ROAD_PAST }).boxes,
    ...parkingBoxes(g, seed),
    // roads on a mountain, along their curves (flat on the map: their heights are the 3D view's)
    ...(streetLift(seed)
      ? mountainRoadBoxes(seed, H, civ === null).map((b) => ({ ...b, y: 0, h: 0.01 }))
      : []),
  ].filter(isPaint);
  const works = [
    ...airportBoxes(seed, g.some((cell) => cell.airport) ? 0 : null),
    ...portBoxes(seed, g.some((cell) => cell.port) ? 0 : null),
  ];
  for (const b of [...boxes, ...works.filter(isPaint)]) paintBox(ctx, b);
  yield;
  paintCrops(ctx, g, seed, look);
  yield;

  const over = newCanvas((W + 2 * MARGIN) * T, (H + 2 * MARGIN) * T);
  const top = over.getContext('2d');
  top.translate(MARGIN * T, MARGIN * T);
  const { plants, taken } = grownPlants(view, look, new Set());
  const features = parkFeatures(g, seed, taken);
  const { structures } = streetStructures(g, seed, civ);
  yield;
  const roofs = works.filter((b) => !isPaint(b));
  for (const [owner, { kind, cubes }] of structures.entries()) {
    const isRound = ROUND_KINDS.has(kind);
    for (const b of mergeCubes(cubes)) roofs.push({ ...b, owner, isRound });
    yield;
  }
  for (const f of features)
    if (!ROUND_FEATURES[f.kind]) roofs.push(...mergeCubes(featureCubes(f, look.water)));
  paintRoofs(top, roofs);
  for (const f of features) ROUND_FEATURES[f.kind]?.(top, (f.x + 0.5) * T, (f.y + 0.5) * T, look);
  yield;
  paintPlants(top, plants, seed, g, groundHeights(view, null, null));
  return { ground, over, shores };
}

const isPaint = (b) => b.y >= 0 && b.y <= FLAT && b.h <= FLAT;

function paintBox(ctx, b) {
  ctx.fillStyle = b.c;
  // pavement laid in thin strips (a bend's outer side): a little over each other, or the joints show
  const d = b.h > 0.02 && b.d < 0.11 ? b.d + 0.04 : b.d;
  if (b.yaw === undefined) return ctx.fillRect((b.x - b.w / 2) * T, (b.z - d / 2) * T, b.w * T, d * T);
  ctx.save();
  ctx.translate(b.x * T, b.z * T);
  ctx.rotate(b.yaw);
  ctx.fillRect((-b.w * T) / 2, (-b.d * T) / 2, b.w * T, b.d * T);
  ctx.restore();
}

// --- The land: its colour at some spots a tile, blended in between -------------------------------------------------
const SPOTS = 2; // a tile, each way
const RELIEF = 0.07; // how much a slope brightens or darkens the ground
function* paintLand(ctx, terrain, look) {
  const [wide, high] = [W * SPOTS + 2, H * SPOTS + 2]; // one more all round, so cells blend into each other
  const colourIn = terrain.painter({ sand: look.sand, rock: look.rock, trails: false }, rgbOf); // paintTrails does
  const picture = newCanvas(wide, high);
  const small = picture.getContext('2d');
  const image = small.createImageData(wide, high);
  for (let j = 0; j < high; j++) {
    for (let i = 0; i < wide; i++) {
      let [x, y] = [(i - 0.5) / SPOTS, (j - 0.5) / SPOTS];
      let t = terrain.tileAt(Math.floor(x), Math.floor(y));
      if (!t) {
        // past what is made, or past the street's edge: as at the cell's own edge
        [x, y] = [clamp(x, 0.01, W - 0.01), clamp(y, 0.01, H - 0.01)];
        t = terrain.tileAt(Math.floor(x), Math.floor(y));
      }
      const h = terrain.heightIn(t, x, y) ?? t.top;
      const slope = t.land ? terrain.slopeAt(t, x, y, h) : [0, 0];
      const lit = t.land ? clamp(1 + (slope[0] + slope[1]) * RELIEF, 0.7, 1.2) : 1;
      const colour = colourIn(t, x, y, slope, h);
      for (let q = 0; q < 3; q++) image.data[(j * wide + i) * 4 + q] = colour[q] * lit;
      image.data[(j * wide + i) * 4 + 3] = 255;
    }
    if (j % 4 === 3) yield;
  }
  small.putImageData(image, 0, 0);
  const spot = T / SPOTS;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(picture, -spot, -spot, wide * spot, high * spot);
}

// --- Water: open and still water here, the sea's shores in smoothSea.js --------------------------------------------
// Returns the shores the tide moves, for smoothSea.js, which paints them; or null where the sea stands still.
function* paintWater(ctx, terrain, { g, look, seed, origin }) {
  const liquid = look.liquid;
  const wet = g.flatMap((cell, i) => (cell.n === NAMES.water ? [{ i, cell }] : []));
  if (!wet.length) return null;
  const picture = newCanvas(W * T, H * T);
  const image = new ImageData(T, T);
  const layer = picture.getContext('2d');
  const places = Array.from({ length: (BED + 1) ** 2 }, (_, k) => [(k % (BED + 1)) / BED, Math.floor(k / (BED + 1)) / BED]); // prettier-ignore
  const tiles = [];
  let laid = 0;
  for (const { i, cell } of wet) {
    const [tx, ty] = [i % W, Math.floor(i / W)];
    const deep = rgbOf(liquid === 'ice' ? cell.c : look.water);
    const t = terrain.tileAt(tx, ty);
    if (!terrain.hasShore(t)) {
      layer.fillStyle = css(deep);
      layer.fillRect(tx * T, ty * T, T, T);
      continue;
    }
    const ask = (what) => Float32Array.from(places, ([u, v]) => what(tx + u, ty + v));
    const under = ask((x, y) => t.top - terrain.heightIn(t, x, y));
    const felt = ask((x, y) => terrain.tidalIn(t, x, y));
    if (felt.some((share) => share > 0)) {
      tiles.push({ x: tx, y: ty, under, felt });
      // here only what never falls dry, or the land would show through the seams between this picture and theirs
      const lowest = under.map((depth, k) => depth - TIDE_MAX * felt[k]);
      paintBank(image.data, lowest, { deep, shallow: deep, foam: deep });
    } else paintBank(image.data, under, shoreColours(deep, liquid));
    layer.putImageData(image, tx * T, ty * T);
    if (++laid % 20 === 0) yield;
  }
  ctx.drawImage(picture, 0, 0);
  if (!hasWaves(liquid)) return null;
  yield;
  const cellAt = (x, y) => terrain.tileAt(x, y)?.cell;
  return {
    tiles,
    colours: shoreColours(rgbOf(look.water), liquid),
    breakers: breakersOf(terrain.coastAt, origin),
    glints: glintsOf(cellAt, seed),
  };
}

// Winding trails, pixel by pixel: their edges are curves (streetTerrain.js trailAt).
function paintTrails(ctx, terrain, g) {
  const [r, green, b] = rgbOf(TRAIL.c);
  const image = new ImageData(T, T);
  const tile = newCanvas(T, T);
  g.forEach((_, i) => {
    const [x, y] = [i % W, Math.floor(i / W)];
    const t = terrain.tileAt(x, y);
    if (!t.land || !terrain.hasTrail(t)) return;
    for (let k = 0; k < T * T; k++) {
      const share = terrain.trailAt(x + ((k % T) + 0.5) / T, y + (Math.floor(k / T) + 0.5) / T);
      image.data.set([r, green, b, 255 * share], k * 4);
    }
    tile.getContext('2d').putImageData(image, 0, 0);
    ctx.drawImage(tile, x * T, y * T);
  });
}

// --- What is paved: roads, lots, aprons. Trails have no kerb, so their corners are round ---------------------------
const WINDING = new Set(['trail', 'dirt', 'mountain road']);
const isTrail = (cell) => cell?.n === NAMES.road && WINDING.has(cell.label);
const ROUND = 0.5; // tiles: a trail's corners
function paintPaved(ctx, terrain, g) {
  const trail = (x, y) => {
    const t = terrain.tileAt(x, y);
    return Boolean(t) && !t.land && isTrail(t.cell); // trodden ones are part of the land
  };
  g.forEach((cell, i) => {
    const [x, y] = [i % W, Math.floor(i / W)];
    if (trail(x, y)) {
      ctx.fillStyle = cell.c;
      ctx.beginPath();
      ctx.roundRect(
        x * T,
        y * T,
        T,
        T,
        corners((dx, dy) => !trail(x + dx, y) && !trail(x, y + dy)),
      );
      ctx.fill();
      return;
    }
    const t = terrain.tileAt(x, y);
    if (t.land || t.water) return fillCorners(ctx, x, y, trail, terrain);
    ctx.fillStyle = cell.n === NAMES.bld ? PLAZA : cell.n === NAMES.road && !cell.tex ? ASPHALT : cell.c;
    ctx.fillRect(x * T, y * T, T, T);
  });
}
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
]; // as roundRect takes them
const corners = (isRound) => CORNERS.map(([dx, dy]) => (isRound(dx, dy) ? ROUND * T : 0));
// The inner side of a trail's bend, rounded with a little trail on the land beside it.
function fillCorners(ctx, x, y, trail, terrain) {
  for (const [dx, dy] of CORNERS) {
    if (!trail(x + dx, y) || !trail(x, y + dy)) continue;
    const [cx, cy] = [(x + (dx + 1) / 2) * T, (y + (dy + 1) / 2) * T]; // the tile's corner
    const r = (ROUND * T) / 2;
    ctx.fillStyle = terrain.tileAt(x + dx, y).cell.c;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - dx * r, cy);
    ctx.quadraticCurveTo(cx, cy, cx, cy - dy * r);
    ctx.fill();
  }
}

function paintCrops(ctx, g, seed, look) {
  g.forEach((cell, i) => {
    if (!cell.crop) return;
    const [x, y] = [i % W, Math.floor(i / W)];
    const boxes = fieldTile(g, x, y, `${seed}:${x},${y}`, look.water);
    for (const b of boxes.sort((p, q) => p.y + p.h - q.y - q.h)) {
      ctx.fillStyle = b.c;
      ctx.beginPath();
      ctx.ellipse((x + b.x) * T, (y + b.z) * T, (b.w / 2) * T, (b.d / 2) * T, 0, 0, 2 * Math.PI);
      ctx.fill();
    }
  });
}

// --- Roofs: every part of a building, the highest last, with one shadow for all ------------------------------------
const ROUND_KINDS = new Set(['domeHall', 'roundTower', 'observatory', 'landingPad']);
const FALLS = 0.09; // tiles a shadow reaches for each block of height…
const HIGHEST = 14; // …up to this height
const SEEN = 0.1; // tiles: anything thinner is a post
const LINE = 'rgb(20 20 30 / 0.4)';
const INSET = 0.14; // tiles: the parapet round a flat roof
function paintRoofs(ctx, boxes) {
  const parts = roofParts(boxes);
  ctx.fillStyle = SHADOW;
  ctx.beginPath();
  for (const part of parts) for (const b of part.round ? [part] : part.boxes) traceShadow(ctx, b, part.top);
  ctx.fill();
  for (const part of parts) paintRoof(ctx, part);
}

// The boxes as whole parts of roofs, lowest first: { boxes, c, top, x0, y0, x1, y1 (tiles), round }. Merged cubes leave a
// dome in many boxes of all heights: a building's part of one colour is taken level by level, each with all that stands
// at least that high, and drawn as a disc if that is its shape.
function roofParts(boxes) {
  const seen = boxes.filter((b) => Math.max(b.w, b.d) > SEEN && Math.min(b.w, b.d) > SEEN / 2);
  const alike = Map.groupBy(seen, (b, i) => (b.owner === undefined ? `alone${i}` : b.owner + b.c));
  const parts = [];
  for (const group of alike.values())
    for (const top of new Set(group.map(topOf)))
      parts.push(
        partOf(
          group.filter((b) => topOf(b) >= top && b.y < top),
          top,
        ),
      );
  return parts.sort((a, b) => a.top - b.top);
}
const topOf = (b) => b.y + b.h;
function partOf(boxes, top) {
  const x0 = Math.min(...boxes.map((b) => b.x - b.w / 2)),
    y0 = Math.min(...boxes.map((b) => b.z - b.d / 2)),
    x1 = Math.max(...boxes.map((b) => b.x + b.w / 2)),
    y1 = Math.max(...boxes.map((b) => b.z + b.d / 2));
  return {
    boxes,
    c: boxes[0].c,
    top,
    x0,
    y0,
    x1,
    y1,
    round: boxes[0].isRound && isDisc(boxes, x0, y0, x1, y1),
  };
}
// Whether part of a round building is a disc: as wide as it is deep, with nothing in the corners.
function isDisc(boxes, x0, y0, x1, y1) {
  if (boxes.length < 3 || Math.abs(x1 - x0 - (y1 - y0)) > 0.6) return false;
  const isOn = (x, y) => boxes.some((b) => Math.abs(b.x - x) < b.w / 2 && Math.abs(b.z - y) < b.d / 2);
  const near = 0.05;
  return ![x0 + near, x1 - near].some((x) => [y0 + near, y1 - near].some((y) => isOn(x, y)));
}

function traceShadow(ctx, b, top) {
  const far = Math.min(top, HIGHEST) * FALLS * T;
  if (b.round) {
    const [cx, cy, r] = [((b.x0 + b.x1) / 2) * T, ((b.y0 + b.y1) / 2) * T, ((b.x1 - b.x0) / 2) * T];
    ctx.moveTo(cx + r, cy);
    ctx.arc(cx, cy, r, 0, 2 * Math.PI);
    ctx.moveTo(cx + far + r, cy + far);
    ctx.arc(cx + far, cy + far, r, 0, 2 * Math.PI);
    return;
  }
  const [x0, y0, x1, y1] = [b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2].map((v) => v * T);
  // the box and its shadow's far end, with the straight lines between them
  ctx.moveTo(x0, y0);
  for (const [x, y] of [[x1, y0], [x1 + far, y0 + far], [x1 + far, y1 + far], [x0 + far, y1 + far], [x0, y1]])
    ctx.lineTo(x, y); // prettier-ignore
  ctx.closePath();
}

function paintRoof(ctx, { boxes, c, x0, y0, x1, y1, round }) {
  if (boxes[0].yaw !== undefined) return boxes.forEach((b) => paintBox(ctx, b));
  const least = Math.min(x1 - x0, y1 - y0);
  ctx.beginPath();
  if (round) ctx.arc(((x0 + x1) / 2) * T, ((y0 + y1) / 2) * T, ((x1 - x0) / 2) * T, 0, 2 * Math.PI);
  else for (const b of boxes) ctx.rect((b.x - b.w / 2) * T, (b.z - b.d / 2) * T, b.w * T, b.d * T);
  if (least >= 0.4) {
    // the line first, then the colour over its inner half and over the joints between the boxes
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.fillStyle = ctx.strokeStyle = c;
  ctx.fill();
  ctx.lineWidth = 0.6;
  if (boxes.length > 1) ctx.stroke();
  if (least < 1.5 || (boxes.length > 1 && !round)) return;
  ctx.strokeStyle = tone(c, 0.25);
  ctx.lineWidth = 0.8;
  const edge = INSET * T;
  ctx.beginPath();
  if (round) ctx.arc(((x0 + x1) / 2) * T, ((y0 + y1) / 2) * T, ((x1 - x0) / 2) * T - edge, 0, 2 * Math.PI);
  else ctx.rect(x0 * T + edge, y0 * T + edge, (x1 - x0) * T - 2 * edge, (y1 - y0) * T - 2 * edge);
  ctx.stroke();
}

const ROUND_FEATURES = {
  fountain(ctx, x, y, look) {
    disc(ctx, x + 1.5, y + 1.5, 7.5, SHADOW);
    disc(ctx, x, y, 7.5, '#b8b0a0');
    disc(ctx, x, y, 5.6, look.water);
    disc(ctx, x, y, 2.2, '#d8d0c0');
    disc(ctx, x, y, 1.1, '#ffffff');
  },
  bench(ctx, x, y) {
    ctx.fillStyle = SHADOW;
    ctx.fillRect(x - 3.4, y - 0.6, 8, 5);
    ctx.fillStyle = '#8a5a34';
    ctx.beginPath();
    ctx.roundRect(x - 4, y - 1.8, 8, 3.4, 0.8);
    ctx.roundRect(x - 4, y + 2, 8, 1.4, 0.6);
    ctx.fill();
  },
  lamp(ctx, x, y) {
    disc(ctx, x + 1, y + 1, 2.2, SHADOW);
    disc(ctx, x, y, 2.2, '#3a3f48');
    disc(ctx, x, y, 1.3, '#fff0b8');
  },
};

// --- Plants: a crown each, as wide as in 3D ------------------------------------------------------------------------
const WIDE = new Set(['palm', 'acacia']); // reach two cubes out from the trunk, the rest one
const CROWNS = {
  palm: fronds,
  fern: fronds,
  pine: cone,
  snowpine: cone,
  sequoia: cone,
  cypress: cone,
  flowers: petals,
  tulips: petals,
  daisies: petals,
  lavender: petals,
  sunflowers: petals,
  tallgrass: blades,
  reeds: blades,
  bamboo: blades,
  deadtree: branches,
  crystal,
  mushroom: cap,
  cactus,
};
function paintPlants(ctx, plants, seed, g, groundOf) {
  const crowns = plants.map((plant) => {
    const key = `${seed}:${plant.x},${plant.y}`;
    const { dx, dz, s, toWall } = plantStand(plant, key, g, groundOf);
    const reach = plant.giant ? giantReach(plant.kind, key) : (WIDE.has(plant.kind) ? 2.5 : 1.5) * s;
    const [x, y] = [(plant.x + 0.5 + dx) * T, (plant.y + 0.5 + dz) * T];
    return { kind: plant.kind, x, y, r: Math.min(reach, toWall) * T, look: plantLook(plant.kind, key) };
  });
  for (const { kind, x, y, r, look } of crowns.sort((a, b) => a.r - b.r)) (CROWNS[kind] ?? puffs)(ctx, x, y, r, look, kind);
} // prettier-ignore
// `reach` is rounded up to whole tiles; how far the canopy itself goes is in cubes.
const giantReach = (kind, key) =>
  giantSize(kind, key).reachCubes *
  GIANT_CUBE *
  (['cone', 'spire', 'column'].includes(GIANT_FORMS[kind]) ? 0.7 : 1);

const leafOf = (kind, look) => (kind === 'cherry' ? look.blossom : look.leaf);
const drop = (ctx, x, y, r) => disc(ctx, x + r * 0.22, y + r * 0.28, r, SHADOW);

// A round crown: puffs in a ring, lit from the upper left.
const PUFFS = [0, 1, 2, 3, 4, 5].map((k) => [Math.cos((k * Math.PI) / 3), Math.sin((k * Math.PI) / 3)]);
function puffs(ctx, x, y, r, look, kind) {
  const leaf = leafOf(kind, look);
  drop(ctx, x, y, r * 0.95);
  for (const [a, b] of PUFFS) disc(ctx, x + a * r * 0.52, y + b * r * 0.52, r * 0.48, tone(leaf, -0.28));
  for (const [a, b] of PUFFS)
    disc(ctx, x + a * r * 0.44 - r * 0.06, y + b * r * 0.44 - r * 0.07, r * 0.4, leaf);
  disc(ctx, x - r * 0.2, y - r * 0.24, r * 0.36, tone(leaf, 0.16));
}
// A conifer: ring over ring, narrower to the tip.
function cone(ctx, x, y, r, look, kind) {
  drop(ctx, x, y, r * 0.9);
  const tip = kind === 'snowpine' ? '#eef4f6' : tone(look.leaf, 0.22);
  for (const [share, colour] of [
    [0.92, tone(look.leaf, -0.32)],
    [0.7, tone(look.leaf, -0.12)],
    [0.45, look.leaf],
    [0.22, tip],
  ])
    disc(ctx, x - (1 - share) * r * 0.1, y - (1 - share) * r * 0.12, r * share, colour);
}
function fronds(ctx, x, y, r, look) {
  for (const [off, colour] of [[r * 0.16, SHADOW], [0, look.leaf]]) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * 2 * Math.PI + r;
      const [mx, my] = [x + off + Math.cos(a) * r * 0.5, y + off + Math.sin(a) * r * 0.5];
      ctx.moveTo(mx, my);
      ctx.ellipse(mx, my, r * 0.5, r * 0.15, a, 0, 2 * Math.PI);
    }
    ctx.fill();
  } // prettier-ignore
  disc(ctx, x, y, r * 0.16, tone(look.leaf, 0.25));
}
function petals(ctx, x, y, r, look) {
  disc(ctx, x, y, r * 0.55, 'rgb(74 143 58 / 0.55)');
  for (const [a, b] of PUFFS.filter((_, k) => k % 2 === 0)) disc(ctx, x + a * r * 0.6, y + b * r * 0.6, r * 0.32, look.petal);
} // prettier-ignore
function blades(ctx, x, y, r, look) {
  strokes(ctx, x, y, r * 0.8, look.leaf, Math.max(0.8, r * 0.16), 5);
}
function branches(ctx, x, y, r, look) {
  strokes(ctx, x + r * 0.2, y + r * 0.2, r * 0.85, SHADOW, r * 0.16, 5);
  strokes(ctx, x, y, r * 0.85, look.bark, r * 0.16, 5);
}
function strokes(ctx, x, y, r, colour, width, count) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let k = 0; k < count; k++) {
    const a = (k / count) * 2 * Math.PI + x;
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.stroke();
  ctx.lineCap = 'butt';
}
function crystal(ctx, x, y, r, look) {
  drop(ctx, x, y, r * 0.6);
  for (const [side, colour] of [[-1, tone(look.leaf, 0.35)], [1, look.leaf]]) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(x, y - r * 0.85);
    ctx.lineTo(x + side * r * 0.5, y);
    ctx.lineTo(x, y + r * 0.85);
    ctx.fill();
  } // prettier-ignore
}
function cap(ctx, x, y, r, look) {
  drop(ctx, x, y, r * 0.8);
  disc(ctx, x, y, r * 0.8, look.cap);
  for (const [a, b] of PUFFS.filter((_, k) => k % 2)) disc(ctx, x + a * r * 0.42, y + b * r * 0.42, r * 0.13, '#f7f3e8');
} // prettier-ignore
function cactus(ctx, x, y, r, look) {
  drop(ctx, x, y, r * 0.42);
  for (const side of [-1, 1]) disc(ctx, x + side * r * 0.55, y, r * 0.24, tone(look.leaf, -0.15));
  disc(ctx, x, y, r * 0.42, look.leaf);
  disc(ctx, x - r * 0.1, y - r * 0.12, r * 0.2, tone(look.leaf, 0.2));
}
