// The keys, drags and wheel for playing as your own character (ui/three/play.js), and the strip that says how you move.
// P starts and stops; while playing WASD walk or fly (W twice quickly sprints), the arrows or a drag look round, Space
// jumps (flying: up), C goes down, Shift runs or flies faster, F or Space twice takes off and lands, V switches first
// and third person, E enters what you are near, 1 to 6 emote (wave, dance, cheer, bow, sit, clap), Esc stops. They are
// heard in the capture phase, before ui/earthNav.js and ui/input.js, which take the same keys for the Google Earth
// controls, the eye and the tempo. `scene` is ui/three/scene.js, given once Three.js has loaded.
import { report } from './story.js';
import { $, isTyping } from './dom.js';

// Keys play takes while it is on. Held ones are passed on down and up; the rest act once.
const HELD = new Set([
  'w',
  'a',
  's',
  'd',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
  ' ',
  'c',
  'shift',
]);
const ONCE = new Set(['v', 'f', 'e', 'p', 'escape', '1', '2', '3', '4', '5', '6']);
const PRESSABLE = 'button, a, input, select, textarea, [contenteditable]';
const NOTCH = 100; // pixels of wheel

export function bindPlayKeys(scene) {
  const toggle = () => {
    const note = scene.togglePlay();
    if (note) report(note);
  };

  addEventListener(
    'keydown',
    (e) => {
      if (isTyping() || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (!scene.isPlaying()) {
        if (key === 'p' && !e.repeat) {
          e.preventDefault();
          toggle();
        }
        return;
      }
      if (key === ' ' && e.target.closest?.(PRESSABLE)) return; // Space presses a focused button
      if (!HELD.has(key) && !ONCE.has(key)) return; // Z, X, H, T… work as usual
      e.preventDefault();
      e.stopImmediatePropagation();
      if (HELD.has(key)) {
        if (!e.repeat) scene.playKey(key, true);
        return;
      }
      if (e.repeat) return;
      if (key === 'v') scene.playCamera();
      else if (key === 'f') scene.playFly();
      else if (key === 'e') scene.playEnter();
      else if (key >= '1' && key <= '6') scene.playEmote(Number(key) - 1);
      else scene.stopPlay(); // P or Esc
    },
    true,
  );
  addEventListener(
    'keyup',
    (e) => {
      const key = e.key.toLowerCase();
      if (HELD.has(key)) scene.playKey(key, false);
    },
    true,
  );
  // let go of every key when the window loses focus, or the character walks on by itself
  addEventListener('blur', () => HELD.forEach((k) => scene.playKey(k, false)));

  // A drag on the 3D view looks round (the Google Earth drags wait while playing).
  const map = $('c3');
  let last = null;
  map.addEventListener('pointerdown', (e) => {
    if (scene.isPlaying()) last = { x: e.clientX, y: e.clientY };
  });
  addEventListener('pointermove', (e) => {
    if (!last || !scene.isPlaying()) return;
    scene.playDrag(e.clientX - last.x, e.clientY - last.y);
    last = { x: e.clientX, y: e.clientY };
  });
  addEventListener('pointerup', () => (last = null));
  addEventListener('pointercancel', () => (last = null));
  map.addEventListener(
    'wheel',
    (e) => {
      if (!scene.isPlaying()) return;
      e.preventDefault();
      e.stopImmediatePropagation(); // not through the layers, nor the controls' own zoom
      scene.playWheel(e.deltaY / NOTCH);
    },
    { capture: true, passive: false },
  );

  $('playBtn').onclick = toggle;
  $('playStop').onclick = () => scene.stopPlay();
  $('playCam').onclick = () => scene.playCamera();
  $('playFly').onclick = () => scene.playFly();

  const bar = $('playBar');
  scene.onPlayStatus((status) => {
    bar.hidden = !status;
    $('playBtn').setAttribute('aria-pressed', String(Boolean(status)));
    if (!status) return;
    $('playName').textContent = status.name;
    $('playLine').textContent = status.line;
    $('playCam').textContent = `${status.cam} (V)`;
    $('playFly').textContent = status.line.startsWith('Flying') ? 'Land (F)' : 'Fly (F)';
    $('playNear').textContent = status.near ?? '';
  });
}
