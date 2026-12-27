// How planets are drawn in 3D: 'smooth' (rounded land) or 'blocks' (the pixel-art globe). Chosen in the Theme panel
// and remembered per browser, like the theme.
import { $ } from './dom.js';

const KEY = 'g_code-planet-style';
const DEFAULT = 'smooth';
export const STYLE_EVENT = 'g_code:planet-style'; // fired on document after the style changes

let style = DEFAULT;
try {
  if (localStorage.getItem(KEY) === 'blocks') style = 'blocks';
} catch {
  // Storage blocked: the default style.
}

export const planetStyle = () => style;

function choose(value) {
  if (value === style) return;
  style = value;
  try {
    if (value === DEFAULT) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, value);
  } catch {
    // Storage blocked: the choice still applies for this visit.
  }
  document.dispatchEvent(new Event(STYLE_EVENT));
}

export function bindPlanetStyle() {
  const buttons = [...$('tpanel').querySelectorAll('[data-planet-style]')];
  const mark = () =>
    buttons.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.planetStyle === style)));
  for (const b of buttons)
    b.addEventListener('click', () => {
      choose(b.dataset.planetStyle);
      mark();
    });
  mark();
}
