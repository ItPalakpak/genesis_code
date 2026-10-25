// Add character dialog: fills the tier and faction lists for the current view, then hands the form to addCustom().
import { TIERS, tierLabel, BASE } from '../game/world.js';
import { state } from '../game/state.js';
import { addCustom, canAddCustom, addCustomRefusal } from '../game/actions.js';
import { STAT_LABELS, render } from './panels.js';
import { say } from './log.js';
import { $ } from './dom.js';

export const isAddDialogOpen = () => $('add-dlg').open;

function open() {
  if (!canAddCustom()) return say(addCustomRefusal());
  const form = $('add-form');
  const base = BASE[state.view.L];
  form.elements.t.replaceChildren(
    ...TIERS.map((_, i) => new Option(tierLabel(i), i, i === base, i === base)),
  );
  form.elements.f.replaceChildren(
    ...state.view.fac.map((x, i) => new Option(x.n, i)),
    new Option('Independent', -1),
  );
  form.reset();
  $('add-err').textContent = '';
  $('add-dlg').showModal();
}

function readForm(form) {
  const data = Object.fromEntries(new FormData(form));
  const num = (k) => Number(data[k]);
  return {
    name: data.name,
    col: data.col,
    f: num('f'),
    t: num('t'),
    st: Object.fromEntries(STAT_LABELS.map(([k]) => [k, num(k)])),
  };
}

export function bindAddDialog({ onAdded }) {
  $('add').onclick = open;
  $('add-cancel').onclick = () => $('add-dlg').close();
  $('add-form').onsubmit = (e) => {
    e.preventDefault();
    let line;
    try {
      line = addCustom(readForm(e.target));
    } catch (err) {
      $('add-err').textContent = err.message;
      return;
    }
    $('add-dlg').close();
    say(line);
    render();
    onAdded();
  };
}
