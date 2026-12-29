// The 2D map: its tiles, whoever stands on them with a tier ring, sprite, selection box and name label, and who holds the
// land. A street is drawn by streetMap.js, zoomed and following who the player controls (game/mapCamera.js).
import { TIERS, BASE, T } from '../game/world.js';
import { state, characters, colourOf, gaze, isUp, tileOf } from '../game/state.js';
import { clamp } from '../game/sim.js';
import { groundOf, originOf } from '../game/ground.js';
import { mapCamera, tileAtShare, clampZoom, ZOOM_STEP } from '../game/mapCamera.js';
import { lookOf, SPRITE_H } from '../game/pixelPatterns.js';
import { spriteCanvas } from './pixelArt.js';
import { territoryOf, seatsOf } from '../game/territory.js';
import { onWater, BOAT_PARTS } from '../game/figure.js';
import { stepPosition } from '../game/motion.js';
import { swims, flightHeight } from '../game/behaviour.js';
import { worldTime } from './clock.js';
import { THEME_EVENT } from './theme.js';
import { theme, refreshThemeColours } from './mapTheme.js';
import { drawTiles, seaNow } from './streetLayers.js';
import { isBared } from '../game/shoreline.js';
import { paintTerritory, softTerritorySteps } from './territoryLayer.js';
import { drawRealm } from './realmMap.js';
import { runSteps } from '../game/steps.js';
import { artStyle, STYLE_EVENT } from './artStyle.js';
import { drawStreet, drawStreetTerritory } from './streetMap.js';
import { $ } from './dom.js';

const MAX_RING = 6;
const SPRITE_RISE = SPRITE_H - T;
const LABEL_FONT = '600 10px "IBM Plex Mono", monospace';
let showTerritory = true;
let territoryLayer = { g: null, canvas: null }; // with `steps` while it is still being painted
const TERRITORY_MS = 6; // of a frame, for painting it
// Planets and realms in space in the smooth style: no tiles to see, and people are marked with dots, as with pins in 3D.
const isSmooth = (view) => !view.street && artStyle() === 'smooth';

// F key: show or hide faction territory on the 2D map.
export function toggleTerritory() {
  showTerritory = !showTerritory;
  return showTerritory;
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
  const { cell } = groundOf(state.view);
  // on sand the tide has left they stand, as in 3D
  const wet =
    onWater(cell(c.x, c.y)) && !(state.view.street && isBared(cell, c.x, c.y, seaNow(state.view).tide));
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
}

function drawLabel(ctx, c, x, y) {
  ctx.font = LABEL_FONT;
  ctx.fillStyle = theme.paper;
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = 3;
  const label = c.name + ' · ' + TIERS[c.t].name;
  ctx.strokeText(label, x, y);
  ctx.fillText(label, x, y);
}

function drawTerritory(ctx, view) {
  if (territoryLayer.g !== view.g)
    territoryLayer = isSmooth(view)
      ? { g: view.g, canvas: null, steps: softTerritorySteps(view) }
      : { g: view.g, canvas: paintTerritory(view) };
  if (territoryLayer.steps) {
    const { done, value } = runSteps(territoryLayer.steps, TERRITORY_MS);
    if (!done) return;
    territoryLayer = { g: view.g, canvas: value };
  }
  ctx.drawImage(territoryLayer.canvas, 0, 0);
}

// A faction's banner at its seat, the same size at every zoom.
function drawSeat(ctx, colour, px, py) {
  ctx.fillStyle = theme.ink;
  ctx.fillRect(px + 4, py + 2, 2, 12); // banner pole
  ctx.fillRect(px + 6, py + 2, 8, 6);
  ctx.fillStyle = colour;
  ctx.fillRect(px + 7, py + 3, 6, 4);
}

// The map's zoom (game/mapCamera.js): where it is going, where it is now, and remembered in this browser.
const ZOOM_KEY = 'g_code-map-zoom';
const ZOOM_EASE = 0.2; // of the way there, a frame
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let wanted = 0;
let zoom = 0;
let camera = null; // what the last frame showed
try {
  wanted = zoom = clampZoom(parseFloat(localStorage.getItem(ZOOM_KEY)));
} catch {
  // storage blocked: the whole street
}
export function zoomMap(steps) {
  wanted = clampZoom(wanted + steps * ZOOM_STEP);
  $('mapIn').disabled = wanted === 1;
  $('mapOut').disabled = wanted === 0;
  try {
    localStorage.setItem(ZOOM_KEY, String(wanted));
  } catch {
    // storage blocked: the zoom lasts until reload
  }
}

const SPRITES = 7; // pixels a tile from which people are drawn as figures, not dots
const DOT = 2.1; // the size of a dot on the page, in CSS pixels
const BOX = 6; // and the least size of the box round a tile
let perPixel = 1; // the map's own pixels in one CSS pixel: it is drawn smaller than it is (the minimap)

function drawFrame(ctx) {
  const v = state.view;
  const ground = groundOf(v);
  zoom = calm.matches || Math.abs(wanted - zoom) < 0.002 ? wanted : zoom + (wanted - zoom) * ZOOM_EASE;
  camera = mapCamera(ground, zoom, stepPosition(gaze(), worldTime()));
  const k = camera.scale / T;
  const onPage = (x, y) => [(x - camera.x) * camera.scale, (y - camera.y) * camera.scale];

  ctx.setTransform(k, 0, 0, k, -camera.x * camera.scale, -camera.y * camera.scale);
  ctx.imageSmoothingEnabled = k < 1; // shrunk art is blended, or single pixels of it would flicker
  if (v.street) drawStreet(ctx, v, camera);
  else if (isSmooth(v)) drawRealm(ctx, v);
  else drawTiles(ctx, v.g);
  if (showTerritory)
    (v.street ? () => drawStreetTerritory(ctx, v.street, camera) : () => drawTerritory(ctx, v))();
  ctx.imageSmoothingEnabled = false;
  const isClose = camera.scale >= SPRITES && !isSmooth(v);
  const seen = characters().filter(isUp);
  if (isClose) for (const c of seen) drawCharacter(ctx, c, v.L);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (showTerritory) {
    const seats = v.street ? seatsOf(v.street) : territoryOf(v).seats;
    seats.forEach((s, f) => drawSeat(ctx, v.fac[f].c, ...onPage(s.x, s.y)));
  }
  const [ox, oy] = originOf(v);
  const boxed = (tile, colour, width, dash) => {
    const size = Math.max(camera.scale, BOX * perPixel);
    const [px, py] = onPage(tile.x + ox + 0.5, tile.y + oy + 0.5);
    ctx.setLineDash(dash);
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    if (isSmooth(v)) ctx.arc(px, py, size / 2, 0, 2 * Math.PI);
    else ctx.rect(px - size / 2 + width / 2, py - size / 2 + width / 2, size - width, size - width);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  if (state.picked) boxed(state.picked, theme.accent, 2, [3, 2]);
  if (!state.controlled) boxed(tileOf(state.eye), theme.ink, 1, [2, 2]); // what the player looks at
  if (state.hover) boxed(state.hover, theme.paper, 1, []);
  // far out: a dot for everyone on the street, also those too far from the player to be worked out (sim.js strollFar)
  if (!isClose) for (const c of characters()) drawDot(ctx, c, onPage);
  if (perPixel < 1.5)
    for (const c of seen)
      if (c === state.selected || c === state.controlled) {
        const at = stepPosition(c, worldTime());
        const [px, py] = onPage(at.x, at.y);
        drawLabel(ctx, c, px - 6, py - SPRITE_RISE * k - 7);
      }
}

function drawDot(ctx, c, onPage) {
  const at = stepPosition(c, worldTime());
  const [px, py] = onPage(at.x + 0.5, at.y + 0.5);
  const isTheirs = c === state.controlled;
  const r = DOT * perPixel * (isTheirs ? 1.7 : 1);
  const circle = (radius, colour) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, 2 * Math.PI);
    ctx.fill();
  };
  if (c === state.selected || isTheirs) circle(r + 1.9 * perPixel, isTheirs ? theme.paper : theme.accent);
  circle(r + 0.7 * perPixel, theme.ink);
  circle(r, isTheirs ? theme.accent : colourOf(c));
}

export function startDrawing(canvas) {
  const recolour = () => {
    refreshThemeColours();
    territoryLayer = { g: null, canvas: null };
  };
  recolour();
  document.addEventListener(THEME_EVENT, recolour);
  document.addEventListener(STYLE_EVENT, recolour);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolour);
  new ResizeObserver(() => (perPixel = canvas.width / (canvas.clientWidth || canvas.width))).observe(canvas);
  zoomMap(0);
  const ctx = canvas.getContext('2d');
  const loop = () => {
    drawFrame(ctx);
    requestAnimationFrame(loop);
  };
  loop();
}

// Grid tile under the mouse, clamped to the map; on a street in the tiles of the cell in sight, which it may lie past.
export function tileFromEvent(canvas, e) {
  const r = canvas.getBoundingClientRect();
  const ground = groundOf(state.view);
  const shown = camera ?? mapCamera(ground, zoom, gaze());
  const { x, y } = tileAtShare(shown, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, ground);
  const [ox, oy] = originOf(state.view);
  return { x: x - ox, y: y - oy };
}
