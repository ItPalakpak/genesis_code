// Side panel buttons: character actions, tempo and the world menu (Export / Import / New world).
import { talk, provoke, challenge, empower, possess, release } from '../game/actions.js';
import { exportSave, importFile, newWorld } from '../storage/persist.js';
import { act } from './input.js';
import { $ } from './dom.js';

export const tempo = () => Number($('sp').value);

export function bindControls() {
  $('talk').onclick = act(talk);
  $('prov').onclick = act(provoke);
  $('chal').onclick = act(challenge);
  $('emp').onclick = act(empower);
  $('pos').onclick = act(possess);
  $('rel').onclick = act(release);
  $('sp').oninput = () => {
    $('spv').textContent = $('sp').value;
  };

  $('exp').onclick = exportSave;
  $('imp').onclick = () => $('imp-file').click();
  $('imp-file').onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) importFile(file);
  };
  $('new').onclick = newWorld;
}
