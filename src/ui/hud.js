// The floating panels over the full-window map: tabs in the side panel, folding a panel down to its header, and
// telling the CSS where panels may sit (--hud-top under the top bar, --hud-bottom over the control bar).
// The open tab and folded panels are remembered in this browser only.
// The whole HUD (top bar, story, side panel, minimap, control bar) starts hidden, so the realm opens clean: the corner
// button, H (input.js) or a tap on the map (touch) shows it; H, Esc, the button or another tap hides it again.
import { $ } from './dom.js';

const KEYS = { tab: 'g_code-tab', fold: (name) => 'g_code-fold-' + name, hint: 'g_code-hud-hint' };
const HUD_PARTS = ['topbar', 'story-panel', 'side-panel', 'controls', 'mapZoom', 'compass', 'c'];
const TAP_MS = 300; // a second tap this soon is a double tap (zoom in), not a second toggle
const HINT_MS = 8000; // how long the first-visit hint stays
const PHONE = matchMedia('(max-width: 760px)');
const GAP = 8;
const DEFAULT_TAB = 'card';

const load = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked: defaults
  }
};
const store = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // storage blocked: the choice lasts until reload
  }
};

const tabs = () => [...document.querySelectorAll('.tab')];

// Opens tab `name`. 'story' only exists on phones (the story has its own panel on wider screens).
function openTab(name, remember = true) {
  const wanted = name === 'story' && !PHONE.matches ? DEFAULT_TAB : name;
  const known = tabs().some((t) => t.dataset.tab === wanted) ? wanted : DEFAULT_TAB;
  for (const tab of tabs()) {
    const on = tab.dataset.tab === known;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    const pane = $(tab.getAttribute('aria-controls'));
    if (pane.classList.contains('tabpane')) pane.hidden = !on;
  }
  document.body.dataset.sheet = known === 'story' ? 'story' : '';
  if (remember) store(KEYS.tab, known);
  measure();
}

function setFolded(panel, folded) {
  const button = panel.querySelector('.panel__fold');
  panel.toggleAttribute('data-folded', folded);
  button.setAttribute('aria-expanded', String(!folded));
  button.textContent = folded ? '+' : '–';
  button.setAttribute('aria-label', (folded ? 'Show ' : 'Hide ') + button.dataset.what);
  store(KEYS.fold(panel.dataset.foldKey), folded ? '1' : null);
  measure();
}

// Where the floating panels can go: between the top bar and the control bar.
function measure() {
  const root = document.documentElement.style;
  root.setProperty('--hud-top', $('topbar').getBoundingClientRect().bottom + GAP + 'px');
  root.setProperty('--hud-bottom', innerHeight - $('controls').getBoundingClientRect().top + GAP + 'px');
}

// Brings a panel to the front for something found by search: 'story' or 'card' (the character and their actions).
export function openPanel(name) {
  const inSide = name !== 'story' || PHONE.matches; // on phones the story is a tab of the side panel
  if (inSide) openTab(name, false);
  const panel = $(inSide ? 'side-panel' : 'story-panel');
  if (panel.hasAttribute('data-folded')) setFolded(panel, false);
}

export const hudShown = () => !document.body.hasAttribute('data-hud-hidden');

export function showHud(on) {
  if (on === hudShown()) return;
  if (!on) {
    // Close the top bar's pop-ups and leave no focus in a hidden panel, or game keys stay paused (isTyping).
    if (!$('spanel').hidden) $('sq').click();
    if (!$('tpanel').hidden) $('th').click();
    const el = document.activeElement;
    if (el && HUD_PARTS.some((id) => $(id).contains(el))) el.blur();
  }
  document.body.toggleAttribute('data-hud-hidden', !on);
  const button = $('hud-btn');
  button.setAttribute('aria-expanded', String(on));
  button.setAttribute('aria-label', (on ? 'Hide' : 'Show') + ' the controls (H)');
  button.title = (on ? 'Hide' : 'Show') + ' the controls (H)';
  button.textContent = on ? '×' : '☰';
  if (on) {
    dropHint();
    measure();
  }
}

export const toggleHud = () => showHud(!hudShown());

// A tap on the map with a finger: toggles the HUD a moment later, unless a second tap makes it a double tap.
let tapTimer = 0;
export function tapHud() {
  clearTimeout(tapTimer);
  tapTimer = setTimeout(toggleHud, TAP_MS);
}
export const cancelTap = () => clearTimeout(tapTimer);

// A character picked while the HUD is hidden: show it with their dossier and actions.
export function revealCharacter() {
  if (hudShown()) return;
  showHud(true);
  openPanel('card');
}

// Once per browser, when the realm first opens: how to bring the controls up.
let hintTimer = 0;
function offerHint() {
  if (load(KEYS.hint) || hudShown()) return;
  store(KEYS.hint, '1');
  const keys = matchMedia('(any-pointer: fine)').matches;
  const touch = matchMedia('(any-pointer: coarse)').matches;
  const hint = $('hud-hint');
  hint.textContent =
    keys && touch
      ? 'Press H or tap the map to show controls'
      : touch
        ? 'Tap the map or ☰ to show controls'
        : 'Press H or click ☰ to show controls';
  hint.hidden = false;
  hintTimer = setTimeout(dropHint, HINT_MS);
}
function dropHint() {
  clearTimeout(hintTimer);
  $('hud-hint').hidden = true;
}

export function bindHud() {
  $('hud-btn').onclick = toggleHud;
  $('hud-hint').onclick = () => showHud(true);
  for (const tab of tabs()) tab.onclick = () => openTab(tab.dataset.tab);
  for (const panel of document.querySelectorAll('.panel[data-fold-key]')) {
    const button = panel.querySelector('.panel__fold');
    button.dataset.what = button.getAttribute('aria-label').replace(/^Hide /, '');
    button.onclick = () => setFolded(panel, !panel.hasAttribute('data-folded'));
    if (load(KEYS.fold(panel.dataset.foldKey))) setFolded(panel, true);
  }
  openTab(load(KEYS.tab) || DEFAULT_TAB, false);
  PHONE.addEventListener('change', () => openTab(load(KEYS.tab) || DEFAULT_TAB, false));
  const watch = new ResizeObserver(measure);
  watch.observe($('topbar'));
  watch.observe($('controls'));
  addEventListener('resize', measure);
  offerHint();
}
