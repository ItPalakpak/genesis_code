// Mouse on the map, keyboard (WASD/arrows, Z/X, [ and ] the others of a realm's tile, F territory, U underground, I sky islands,
// T time of day, H the HUD, 0–3 and Esc tempo) and the on-screen pad. The 3D view's Google Earth keys (Shift + arrows, Page Up / Down, + / −,
// N, R, O, Space, ?) are ui/earthNav.js, which hears them first.
import { state, characterAt } from '../game/state.js';
import { zoomIn, zoomOut, jumpTo, move, clickTile, goOnStreet, browse } from '../game/actions.js';
import { tileFromEvent, toggleTerritory, zoomMap } from './canvas.js';
import { wheelPixels } from './wheel.js';
import { render, onRender, showHint, showTip, clearHover } from './panels.js';
import { report } from './story.js';
import { $ } from './dom.js';
import { toggleUnderground } from './underground.js';
import { clockDays, dayTime, skipDayPart } from './daytime.js';
import { clockText } from '../game/dayNight.js';
import { isTidal, tideName } from '../game/tide.js';
import { askSight, onSight, sightShown } from './sights.js';
import { pressTempoKey } from './controls.js';
import { hudShown, showHud, toggleHud, tapHud, cancelTap, revealCharacter } from './hud.js';

const KEY_MOVES = {
  w: [0, -1],
  arrowup: [0, -1],
  s: [0, 1],
  arrowdown: [0, 1],
  a: [-1, 0],
  arrowleft: [-1, 0],
  d: [1, 0],
  arrowright: [1, 0],
};

// Runs an action, tells the story (or shows its refusal as a note) and redraws the side panel.
export const act =
  (fn) =>
  (...args) => {
    report(fn(...args));
    render();
  };

function flipTerritory() {
  const shown = toggleTerritory();
  $('terr').setAttribute('aria-pressed', String(shown));
  report(shown ? 'Faction territory shown (F).' : 'Faction territory hidden (F).');
}

function flipUnderground() {
  const shown = toggleUnderground();
  $('ug').setAttribute('aria-pressed', String(shown));
  report(shown ? 'Underground view on: the subway shows under the street (U).' : 'Underground view off (U).');
}

// The time and, where the sea is in sight, the tide.
function showClock() {
  const tide = state.view.L === 0 && state.view.g.some(isTidal) ? ` · ${tideName(clockDays())}` : '';
  $('tod').textContent = `${clockText(dayTime())}${tide} (T)`;
}

function skipTime() {
  if (state.view.L !== 0) return report('Day and night pass on the streets: zoom in to one first (T).');
  report(`${skipDayPart()} on the street (T skips on through the day).`);
  showClock();
}

// The Islands button: start the island viewer, or end it when it is on.
const flipSights = () => askSight(sightShown() ? 0 : 1);

// A step by the controlled character. A refusal worth telling (private ground at an airport or port) goes to the
// log, at most once every few seconds so a held key does not fill it.
let toldAt = -Infinity;
function walk(dx, dy) {
  const note = move(dx, dy);
  if (note && performance.now() - toldAt > 4000) {
    toldAt = performance.now();
    report(note);
  }
}

// Esc closes an open Search or Theme panel (their own handlers) before it means pause.
const panelOpen = () => !$('spanel').hidden || !$('tpanel').hidden;

// A click or tap on the map at a tile. A character opens their dossier, also with the HUD hidden. With a finger, a
// tap that did nothing else (no order to a follower) toggles the HUD; a mouse click on empty ground never does,
// as the Realm panel and orders use those.
export function pickTile(tile, touch) {
  state.picked = tile; // the Realm panel acts on the last clicked tile
  const hit = characterAt(tile.x, tile.y);
  const line = clickTile(tile.x, tile.y);
  report(line);
  render();
  if (hit) revealCharacter();
  else if (touch && !line) tapHud();
}

const WHEEL_STEP = 100; // pixels of wheel for one step of the map's zoom: a notch

export function bindInput({ isTyping }) {
  const canvas = $('c');
  canvas.addEventListener('mousemove', (e) => {
    const tile = (state.hover = tileFromEvent(canvas, e));
    showHint(tile);
    showTip(characterAt(tile.x, tile.y), e);
  });
  canvas.addEventListener('mouseleave', () => {
    state.hover = null;
    clearHover();
  });
  let pointer = 'mouse';
  canvas.addEventListener('pointerdown', (e) => (pointer = e.pointerType));
  canvas.addEventListener('click', (e) => {
    // as the minimap (3D on) the 2D map is part of the HUD, so a tap on it never hides the HUD
    const touch = pointer === 'touch' && !document.body.hasAttribute('data-minimap');
    pickTile(tileFromEvent(canvas, e), touch);
  });
  canvas.addEventListener('dblclick', (e) => {
    cancelTap();
    const tile = (state.hover = tileFromEvent(canvas, e));
    if (state.view.street) act(() => goOnStreet(tile))();
    else act(zoomIn)();
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!state.view.street) return;
      e.preventDefault();
      zoomMap(-wheelPixels(e) / WHEEL_STEP);
    },
    { passive: false },
  );
  $('mapIn').onclick = () => zoomMap(1);
  $('mapOut').onclick = () => zoomMap(-1);
  onRender(() => ($('mapZoom').hidden = !state.view.street));

  addEventListener('keydown', (e) => {
    if (isTyping()) return; // typing a name in the Add character dialog must not move or zoom
    const key = e.key.toLowerCase();
    const step = KEY_MOVES[key];
    if (step) {
      walk(...step);
      e.preventDefault();
    } else if (key === 'z') act(zoomIn)();
    else if (key === 'x') act(zoomOut)();
    else if (e.key === '[' || e.key === ']')
      act(browse)(e.key === ']' ? 1 : -1); // the others of this realm's tile
    else if (key === 'f') flipTerritory();
    else if (key === 'u') flipUnderground();
    else if (key === 't') skipTime();
    else if (key === 'i') askSight(e.shiftKey ? -1 : 1);
    else if (key === 'h' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (!e.repeat) toggleHud();
    } else if (e.key === '/')
      showHud(true); // search.js opens Search, in the top bar
    else if (key === 'escape' && sightShown()) askSight(0);
    else if (key === 'escape' && (panelOpen() || e.repeat)) return;
    else if (key === 'escape' && hudShown())
      showHud(false); // Esc hides the HUD before it means pause
    else if (!e.ctrlKey && !e.metaKey && !e.altKey) pressTempoKey(e.key); // Ctrl+0 is the browser's zoom
  });
  onSight((label, note) => {
    $('isl').setAttribute('aria-pressed', String(Boolean(label)));
    if (note) report(note);
    if (label) $('hint').textContent = label;
  });

  document.querySelectorAll('.pad button').forEach((b) => {
    b.onclick = () => walk(...b.dataset.d.split(',').map(Number));
  });
  $('crumb').addEventListener('click', (e) => {
    const link = e.target.closest('[data-depth]');
    if (link) act(jumpTo)(Number(link.dataset.depth));
  });
  $('zi').onclick = act(zoomIn);
  $('zo').onclick = act(zoomOut);
  $('terr').onclick = flipTerritory;
  $('ug').onclick = flipUnderground;
  $('isl').onclick = flipSights;
  $('tod').onclick = skipTime;
  onRender(showClock);
}
