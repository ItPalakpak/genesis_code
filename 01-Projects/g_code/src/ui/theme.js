// Theme panel (Draftline): palette = hue, mode = Auto/Light/Dark. Ported from arsenic_rf_project/assets/js/theme.js.
// The choice is a per-browser convenience. The pre-paint script in index.html applies it before the first paint,
// so the page does not flash; keep its storage keys in sync with THEME_KEYS.
import { $ } from './dom.js';

export const THEME_KEYS = { palette: 'g_code-palette', mode: 'g_code-mode' };
export const THEME_EVENT = 'g_code:theme'; // fired on document after the palette or mode changes
const DEFAULT = { palette: 'paper', mode: 'auto' };
const ATTR = { palette: 'data-palette', mode: 'data-theme' };
const root = document.documentElement;

function remember(kind, value) {
  try {
    if (value === DEFAULT[kind]) localStorage.removeItem(THEME_KEYS[kind]);
    else localStorage.setItem(THEME_KEYS[kind], value);
  } catch {
    // Storage blocked: the choice still applies for this visit.
  }
}

function choose(kind, value) {
  if (value === DEFAULT[kind]) root.removeAttribute(ATTR[kind]);
  else root.setAttribute(ATTR[kind], value);
  remember(kind, value);
  document.dispatchEvent(new Event(THEME_EVENT));
}

const current = (kind) => root.getAttribute(ATTR[kind]) || DEFAULT[kind];

function markChecked(panel) {
  for (const kind of ['palette', 'mode']) {
    panel.querySelectorAll(`[data-${kind}]`).forEach((b) => {
      b.setAttribute('aria-checked', String(b.dataset[kind] === current(kind)));
    });
  }
}

export function bindThemePanel() {
  const button = $('th');
  const panel = $('tpanel');

  const open = (show) => {
    panel.hidden = !show;
    button.setAttribute('aria-expanded', String(show));
    if (show) panel.querySelector('[aria-checked="true"]')?.focus();
  };

  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.palette) choose('palette', b.dataset.palette);
    if (b.dataset.mode) choose('mode', b.dataset.mode);
    markChecked(panel);
  });
  button.onclick = () => open(panel.hidden);
  document.addEventListener('click', (e) => {
    if (!panel.hidden && !panel.contains(e.target) && e.target !== button) open(false);
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) {
      open(false);
      button.focus();
    }
  });
  markChecked(panel);
}

export const isThemePanelOpen = () => !$('tpanel').hidden;
