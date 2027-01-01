// The character maker (K or the Character button): name, body, height, skin, hair and its colour, outfit and its
// colours, with a picture of the look as it changes: the lifelike body in 3D once Three.js has loaded, a flat one before. Save keeps it in state.me (saved with the game, v56) and, while
// playing, draws the character again at once.
import { state } from '../game/state.js';
import {
  BUILDS,
  HEIGHTS,
  SKINS,
  HAIRSTYLES,
  OUTFITS,
  LABELS,
  DEFAULT_LOOK,
  checkLook,
  randomLook,
} from '../game/avatar.js';
import { drawLook } from './mePreview.js';
import { report } from './story.js';
import { $, isTyping } from './dom.js';

const COLOURS = ['hair', 'top', 'bottom', 'shoes', 'accent'];
let scene = null; // ui/three/scene.js once 3D has loaded
let preview = null; // the 3D picture (three/avatarPreview.js), or false when it cannot be drawn
export const bindMeScene = (s) => (scene = s);

const options = (list) => list.map((v) => new Option(LABELS[v] ?? v, v));

function fill(form) {
  form.elements.build.replaceChildren(...options(Object.keys(BUILDS)));
  form.elements.height.replaceChildren(...options(Object.keys(HEIGHTS)));
  form.elements.hairstyle.replaceChildren(...options(HAIRSTYLES));
  form.elements.outfit.replaceChildren(...options(OUTFITS));
  $('me-skins').replaceChildren(
    ...SKINS.map((colour, i) => {
      const label = document.createElement('label');
      label.className = 'me__skin';
      label.title = `Skin ${i + 1}`;
      const input = Object.assign(document.createElement('input'), {
        type: 'radio',
        name: 'skin',
        value: colour,
      });
      input.setAttribute('aria-label', label.title);
      label.style.background = colour; // the swatch's own colour: a runtime value
      label.append(input);
      return label;
    }),
  );
}

const readForm = (form) => Object.fromEntries(new FormData(form));

function showLook(form, look) {
  for (const k of ['name', 'build', 'height', 'hairstyle', 'outfit', ...COLOURS])
    form.elements[k].value = look[k];
  const skin = [...form.elements.skin].find((r) => r.value === look.skin);
  if (skin) skin.checked = true;
  else form.elements.skin[0].checked = true;
  redraw(form);
}

let waiting = false;
function redraw(form) {
  if (waiting) return; // a colour dragged round asks many times a frame: once is enough
  waiting = true;
  requestAnimationFrame(() => {
    waiting = false;
    const look = { ...DEFAULT_LOOK, ...readForm(form) };
    if (preview) preview.show(look);
    else drawLook($('me-pic'), look);
  });
}

// The 3D picture, when Three.js is there (it loads with the 3D view).
async function start3D(form) {
  if (preview === false || !scene) return;
  try {
    if (!preview) {
      const { createPreview } = await import('./three/avatarPreview.js');
      preview = createPreview($('me-3d'));
    }
    $('me-3d').hidden = false;
    $('me-pic').hidden = true;
    redraw(form);
    preview.start();
  } catch (error) {
    console.error('The 3D picture of your character could not be drawn:', error);
    preview = false;
  }
}

function open() {
  const form = $('me-form');
  $('me-err').textContent = '';
  showLook(form, state.me.look);
  $('me-dlg').showModal();
  start3D(form);
}

export function bindMeDialog({ onSaved }) {
  const form = $('me-form');
  fill(form);
  $('meBtn').onclick = open;
  addEventListener('keydown', (e) => {
    if (isTyping() || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.key.toLowerCase() === 'k') open();
  });
  form.addEventListener('input', () => redraw(form));
  form.addEventListener('change', () => redraw(form));
  $('me-random').onclick = () => showLook(form, randomLook(undefined, form.elements.name.value || DEFAULT_LOOK.name)); // prettier-ignore
  $('me-reset').onclick = () => showLook(form, { ...DEFAULT_LOOK, name: form.elements.name.value || DEFAULT_LOOK.name }); // prettier-ignore
  $('me-cancel').onclick = () => $('me-dlg').close();
  $('me-dlg').addEventListener('close', () => preview?.stop());
  form.onsubmit = (e) => {
    e.preventDefault();
    let look;
    try {
      look = checkLook(readForm(form));
    } catch (err) {
      $('me-err').textContent = err.message;
      return;
    }
    state.me.look = look;
    $('me-dlg').close();
    scene?.playLookChanged();
    report(`${look.name} is ready. P plays as them in the 3D view.`);
    onSaved();
  };
}
