// Side panel buttons: character actions, tempo and the world menu (Export / Import / New world).
import { talk, provoke, challenge, empower, possess, release } from '../game/actions.js';
import { tempoAfterKey } from '../game/tempo.js';
import { exportSave, importFile, newWorld } from '../storage/persist.js';
import { act } from './input.js';
import { $ } from './dom.js';

export const tempo = () => Number($('sp').value);
let resume = tempo() || 1; // the last running tempo: Esc goes back to it

function showTempo() {
  $('spv').textContent = tempo();
  if (tempo() > 0) resume = tempo();
}

// Sets the tempo from a key press (0–3, Esc). Returns whether it was a tempo key.
export function pressTempoKey(key) {
  const next = tempoAfterKey(key, tempo(), resume);
  if (next === null) return false;
  $('sp').value = next;
  showTempo();
  return true;
}

export function bindControls() {
  $('talk').onclick = act(talk);
  $('prov').onclick = act(provoke);
  $('chal').onclick = act(challenge);
  $('emp').onclick = act(empower);
  $('pos').onclick = act(possess);
  $('rel').onclick = act(release);
  $('sp').oninput = showTempo;

  $('exp').onclick = exportSave;
  $('imp').onclick = () => $('imp-file').click();
  $('imp-file').onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) importFile(file);
  };
  $('new').onclick = newWorld;
}
