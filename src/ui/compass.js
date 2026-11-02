// The compass under the top bar (game/compass.js): on the street in 3D it shows which way the camera looks as a
// heading tape (the 16 points and ticks sliding past a centre mark) and a readout ("NE 47°"); clicking it turns the
// camera to face north. Hidden everywhere else. `source` is the 3D scene's { viewHeading, faceNorth }, given once
// Three.js has loaded.
import { heading, pointName, tapeMarks } from '../game/compass.js';
import { $ } from './dom.js';

const SPAN = 75; // degrees shown either side of the centre
const MIN_CHANGE = 0.5; // degrees the heading must move before the tape is redrawn

let shown = null; // the heading on screen, or null while hidden

export function bindCompass(source) {
  const box = $('compass');
  box.addEventListener('click', () => source.faceNorth());
  const loop = () => {
    const view = source.viewHeading();
    if (!view) hide(box);
    else {
      const h = heading(view.dx, view.dz);
      if (shown === null || Math.abs(((h - shown + 540) % 360) - 180) >= MIN_CHANGE) draw(box, h);
    }
    requestAnimationFrame(loop);
  };
  loop();
}

function hide(box) {
  if (shown === null) return;
  box.hidden = true;
  shown = null;
}

function draw(box, h) {
  shown = h;
  box.hidden = false;
  const tape = $('compassTape');
  const marks = tapeMarks(h, SPAN).flatMap((m) => {
    const left = `${50 + (m.at / SPAN) * 50}%`;
    const tick = document.createElement('span');
    tick.className = 'compass__tick' + (m.label ? ' compass__tick--named' : '');
    tick.style.left = left;
    if (!m.label) return [tick];
    const label = document.createElement('span');
    label.className =
      'compass__label' +
      (m.main ? ' compass__label--main' : '') +
      (m.label === 'N' ? ' compass__label--north' : '');
    label.style.left = left;
    label.textContent = m.label;
    return [tick, label];
  });
  tape.replaceChildren(...marks);
  const degrees = Math.round(h) % 360;
  $('compassRead').textContent = `${pointName(h)} ${degrees}°`;
  box.setAttribute('aria-label', `Facing ${pointName(h)}, ${degrees} degrees. Click to face north.`);
}
