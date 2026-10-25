// Autosave, load on start, Export/Import and New world. localStorage can throw (blocked storage, private
// windows), so every call is guarded and the game keeps running with saving switched off.
import { snapshot, restore } from '../game/save.js';
import { state, hero, currentView } from '../game/state.js';
import { render } from '../ui/panels.js';
import { say } from '../ui/log.js';

// Kept from the old "Tier Realms" name so existing saves still load.
const SAVE_KEY = 'g_code.tier-realms.save';
const EXPORT_NAME = 'g-code-save.json';

let saveOff = false;

function stopSaving(e) {
  saveOff = true;
  say('Saving is off: ' + e.message);
}

const currentSnapshot = () => snapshot(state, hero);

export function saveNow() {
  if (saveOff) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(currentSnapshot()));
  } catch (e) {
    stopSaving(e);
  }
}

// restore() throws before anything changes, so a bad file never half-loads.
function load(data) {
  const r = restore(data);
  state.path = r.path;
  state.views = r.views;
  state.root = r.root;
  state.multiverses = r.multiverses;
  state.realms = r.realms;
  Object.assign(hero, r.hero);
  state.view = currentView();
  state.controlled = hero;
  state.selected = null;
  render();
}

export function boot() {
  let raw = null;
  try {
    raw = localStorage.getItem(SAVE_KEY);
  } catch (e) {
    stopSaving(e);
  }
  if (raw) {
    try {
      load(JSON.parse(raw));
      return say(`Your story continues in ${state.view.name}.`);
    } catch (e) {
      try {
        localStorage.setItem(SAVE_KEY + '.broken', raw);
      } catch (e2) {
        stopSaving(e2);
      }
      say('Your save could not be read (' + e.message + ') It was kept as a backup; starting a new story.');
    }
  }
  state.view = currentView();
  say(
    `Our story opens in ${state.view.name}. Move with WASD, dive with Z, climb with X, and the world will write itself around you.`,
  );
  render();
}

export function exportSave() {
  const blob = new Blob([JSON.stringify(currentSnapshot(), null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = EXPORT_NAME;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  say(`A copy of the story was saved as ${EXPORT_NAME}.`);
}

export async function importFile(file) {
  try {
    load(JSON.parse(await file.text()));
    saveNow();
    say(`Imported ${file.name}. The story resumes in ${state.view.name}.`);
  } catch (err) {
    say('Import failed: ' + err.message);
  }
}

export function newWorld() {
  if (
    !confirm(
      'Start a new world? This deletes the saved story in this browser. Export first if you want to keep it.',
    )
  )
    return;
  saveOff = true; // otherwise the pagehide autosave would write the old world straight back
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (e) {
    say('Could not delete the save: ' + e.message);
  }
  location.reload();
}
