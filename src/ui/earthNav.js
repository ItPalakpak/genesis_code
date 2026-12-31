// Google Earth's keys and buttons for the 3D view (game/earthControls.js has the list): the compass needle (click =
// north), 2D / 3D, + and −, and Shift + arrows, Page Up / Page Down, + / −, N, R, O, Space and ?. Drags are
// ui/three/earthControls.js. `scene` is ui/three/scene.js, given once Three.js has loaded.
import { earthKey, CONTROLS_HELP } from '../game/earthControls.js';
import { zoomIn, zoomOut } from '../game/actions.js';
import { act } from './input.js';
import { report } from './story.js';
import { $, isTyping } from './dom.js';

// + / − (keys or buttons): nearer or further, and at the layer's limit a layer in or out, as the wheel does.
function zoom(scene, way) {
  const cross = scene.zoomStep(way);
  if (cross === 'in') act(zoomIn)();
  else if (cross === 'out') act(zoomOut)();
}

function flat(scene) {
  const note = scene.flipFlat();
  if (note) report(note);
}

const PRESSABLE = 'button, a, input, select, textarea, [contenteditable]';

export function bindEarthNav(scene) {
  // in the capture phase, before ui/input.js, which takes plain arrows for moving the eye
  addEventListener(
    'keydown',
    (e) => {
      if (!scene.is3D() || isTyping()) return;
      const k = earthKey(e);
      if (!k) return;
      if (k.stop && e.target.closest?.(PRESSABLE)) return; // Space presses a focused button
      e.preventDefault();
      e.stopImmediatePropagation();
      if (k.zoom) zoom(scene, k.zoom);
      else if (k.turn || k.tilt) scene.turnStep(k);
      else if (k.north) scene.turnNorth();
      else if (k.reset) scene.resetView();
      else if (k.flat && !e.repeat) flat(scene);
      else if (k.stop) scene.stopTurning();
      else if (k.help && !e.repeat) report(CONTROLS_HELP);
    },
    true,
  );

  scene.onFarOut(() => act(zoomOut)());
  $('navNorth').onclick = () => scene.turnNorth();
  $('navTilt').onclick = () => flat(scene);
  $('navIn').onclick = () => zoom(scene, 1);
  $('navOut').onclick = () => zoom(scene, -1);

  const box = $('earthNav');
  const needle = $('navNeedle');
  const tilt = $('navTilt');
  let shown = null; // { heading, flat } on screen
  const loop = () => {
    const now = scene.viewAngles();
    box.hidden = !now;
    if (now && (!shown || Math.abs(now.heading - shown.heading) > 0.5 || now.flat !== shown.flat)) {
      shown = now;
      needle.style.transform = `rotate(${-now.heading}deg)`; // the needle points at north on screen
      tilt.textContent = now.flat ? '3D' : '2D'; // what a click switches to, as on Google Earth
      tilt.title = now.flat ? 'Tilt the view (O)' : 'Look straight down (O)';
      tilt.setAttribute('aria-label', tilt.title);
      tilt.disabled = now.globe;
    }
    requestAnimationFrame(loop);
  };
  loop();
}
