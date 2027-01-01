// Realm panel: multiverse switcher, the realm you are in, and the picked tile's realm, with add / edit / delete.
// Buttons are static markup and every text is set with textContent, so the 700 ms refresh never replaces a button
// mid-click and player-typed names can't inject HTML.
import { W, NAMES } from '../game/world.js';
import { KINDS, TOP, realmName, seedKey } from '../game/realms.js';
import { state } from '../game/state.js';
import { KARDASHEV, CIV_NATURAL } from '../game/civilization.js';
import {
  switchMultiverse,
  addMultiverse,
  deleteMultiverse,
  addRealmOnTile,
  editRealmAt,
  deleteRealmAt,
  describeRealm,
  targetTile,
  manyHere,
  manyInHere,
  browse,
  browseRandom,
  browseTo,
} from '../game/actions.js';
import { heldBy, sayCount, grouped, childWord } from '../game/subRealms.js';
import { render } from './panels.js';
import { isBeyondRoot } from '../game/beyondMap.js';
import { renderBeyond } from './lore.js';
import { report } from './story.js';
import { $ } from './dom.js';

let afterChange = () => {};
let lastOptions = '';
let submit = null; // what the open realm dialog does with { name, desc, kind, civ }

// The Civilization choices: rolled from the world as usual, none at all, or one of the six Kardashev levels.
const CIV_CHOICES = [
  ['random', 'Random (rolled)'],
  [CIV_NATURAL, 'Natural · no civilization'],
  ...KARDASHEV.map((k, level) => [String(level), `${k.type} · ${k.name}`]),
];
const civValue = (v) => (v === 'random' || v === CIV_NATURAL ? v : Number(v));

function fillMultiverseSelect() {
  // a Cosmos found in a Reality, or the stack past it, is listed while you are there
  const here = state.multiverses.includes(state.root) ? [] : [state.root];
  const names = [...state.multiverses, ...here].map((id) => [id, realmName(state, id, [])]);
  const signature = JSON.stringify(names);
  if (signature !== lastOptions) {
    // Rebuild only on change, so an open dropdown is not reset by the refresh.
    $('mv-select').replaceChildren(...names.map(([id, name]) => new Option(name, id)));
    lastOptions = signature;
  }
  $('mv-select').value = state.root;
}

function showRealm(prefix, info) {
  $(prefix + '-name').textContent = info.erased ? 'Erased' : info.name;
  $(prefix + '-desc').textContent = info.erased ? '' : info.desc;
  $(prefix + '-civ').textContent = info.erased ? '' : info.civAbout;
  $(prefix + '-edit').disabled = info.erased;
  $(prefix + '-del').disabled = info.erased;
}

export function renderRealmPanel() {
  fillMultiverseSelect();
  renderBeyond(state, state.root);
  const onlyOne = state.multiverses.length === 1;
  const beyond = isBeyondRoot(state.root);
  $('mv-del').disabled = onlyOne;

  const here = describeRealm(state.path);
  showRealm('here', here);
  $('here-layer').textContent =
    `${here.layer} (${here.kind}) · ${here.civ}` + (here.edited ? ' · edited by you' : '');
  if (!state.path.length) $('here-del').disabled = onlyOne || beyond; // the top of a multiverse is the multiverse
  $('here-holds').textContent = holdsText(manyInHere());
  showAmong(manyHere());

  // Street maps have no realms on their tiles, so the tile card is hidden there.
  const onStreet = state.view.L === 0;
  $('tile-card').hidden = onStreet;
  if (onStreet) return;
  const tile = targetTile();
  const info = describeRealm(state.path.concat(tile));
  showRealm('tile', info);
  $('tile-xy').textContent = `(${tile.x}, ${tile.y})`;
  const terrain = state.view.g[tile.y * W + tile.x].n;
  $('tile-meta').textContent =
    `${info.layer} (${info.kind}) · on ${terrain} · ${info.civ}` +
    (info.edited && !info.erased ? ' · edited by you' : '');
  const held = heldBy(
    state.view.L,
    state.view.g[tile.y * W + tile.x],
    seedKey(state.realms, state.root, state.path),
    tile.x,
    tile.y,
  );
  $('tile-holds').textContent =
    held > 1n
      ? `This part holds ${grouped(held)} ${childWord(state.view.L)}; the one shown is the first.`
      : '';
  $('tile-add').textContent = info.erased ? 'Restore as new realm' : 'Add realm here';
  $('tile-add').disabled = !KINDS[state.view.L]; // past the Multiverse realms grow by themselves
}

// What the realm on screen holds: so many realms, or a star system's bodies round its sun.
function holdsText(many) {
  if (!many) return '';
  if (many.count === undefined) {
    const { planets, companions } = many;
    const stars = companions ? ` and ${companions} smaller ${companions === 1 ? 'star' : 'stars'}` : '';
    return `${planets} ${planets === 1 ? 'planet' : 'planets'}${stars} round one giant sun (100 bodies at most).`;
  }
  return `Holds ${sayCount(many.count)} ${many.word}, each built only when you visit it.`;
}

// The others of the tile this realm lies in: which one this is, and the buttons to move among them.
let amongAt = '';
function showAmong(many) {
  const shown = Boolean(many && many.count > 1n);
  $('among').hidden = !shown;
  if (!shown) return;
  $('among-text').textContent =
    `${cap(many.word)} No. ${grouped(many.index + 1n)} of ${sayCount(many.count)} in this part of ${many.where}.`;
  const at = many.where + many.count;
  if (at !== amongAt) {
    $('among-num').placeholder = `1 to ${grouped(many.count)}`;
    amongAt = at;
  }
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// --- realm dialog (shared by New multiverse, Edit, Add realm) ---
function openDialog({ title, note, ok, name = '', desc = '', kinds = null, civ = 'random', onSubmit }) {
  const form = $('realm-form');
  form.reset();
  $('realm-dlg-h').textContent = title;
  $('realm-dlg-note').textContent = note;
  $('realm-ok').textContent = ok;
  form.elements.name.value = name;
  form.elements.desc.value = desc;
  $('realm-kind-field').hidden = !kinds;
  if (kinds) form.elements.kind.replaceChildren(...kinds.map((k) => new Option(NAMES[k], k)));
  form.elements.civ.replaceChildren(...CIV_CHOICES.map(([value, label]) => new Option(label, value)));
  form.elements.civ.value = String(civ);
  $('realm-err').textContent = '';
  submit = onSubmit;
  $('realm-dlg').showModal();
}

const done = (line) => {
  report(line);
  render();
  afterChange();
};

function confirmErase(name) {
  return confirm(
    `Erase "${name}" and everything inside it? This cannot be undone. Export first if you want to keep a copy.`,
  );
}

export function bindRealmPanel({ onChange }) {
  afterChange = onChange;

  $('mv-select').onchange = (e) => done(switchMultiverse(e.target.value));
  $('among-prev').onclick = () => done(browse(-1));
  $('among-next').onclick = () => done(browse(1));
  $('among-rand').onclick = () => done(browseRandom());
  $('among').onsubmit = (e) => {
    e.preventDefault();
    const box = $('among-num');
    done(browseTo(box.value));
    box.value = '';
    box.blur(); // game keys pause while a text field has focus
  };
  $('mv-add').onclick = () =>
    openDialog({
      title: 'New multiverse',
      note: 'A whole new generated world. Leave the name empty to get a generated one.',
      ok: 'Create',
      onSubmit: (input) => addMultiverse(input),
    });
  $('mv-del').onclick = () => {
    const name = realmName(state, state.root, []);
    if (confirmErase(name)) done(deleteMultiverse(state.root));
  };

  $('here-edit').onclick = () => {
    const info = describeRealm(state.path);
    openDialog({
      title: 'Edit this realm',
      note: `${info.layer}: the realm you are in.`,
      ok: 'Save',
      name: info.name,
      desc: info.desc,
      civ: info.civSet,
      onSubmit: (input) => editRealmAt(state.path, input),
    });
  };
  $('here-del').onclick = () => {
    if (confirmErase(describeRealm(state.path).name)) done(deleteRealmAt(state.path));
  };

  $('tile-add').onclick = () => {
    const tile = targetTile();
    const info = describeRealm(state.path.concat(tile));
    openDialog({
      title: 'Add a realm here',
      note: `A new ${info.layer.toLowerCase()} on tile (${tile.x}, ${tile.y}). Whatever was there is replaced, with a fresh inside.`,
      ok: 'Add',
      kinds: KINDS[TOP - state.path.length],
      onSubmit: (input) => addRealmOnTile(tile, input),
    });
  };
  $('tile-edit').onclick = () => {
    const path = state.path.concat(targetTile());
    const info = describeRealm(path);
    openDialog({
      title: 'Edit realm on this tile',
      note: `${info.layer} on tile (${path.at(-1).x}, ${path.at(-1).y}).`,
      ok: 'Save',
      name: info.name,
      desc: info.desc,
      civ: info.civSet,
      onSubmit: (input) => editRealmAt(path, input),
    });
  };
  $('tile-del').onclick = () => {
    const path = state.path.concat(targetTile());
    if (confirmErase(describeRealm(path).name)) done(deleteRealmAt(path));
  };

  $('realm-cancel').onclick = () => $('realm-dlg').close();
  $('realm-form').onsubmit = (e) => {
    e.preventDefault();
    const form = e.target;
    const input = {
      name: form.elements.name.value,
      desc: form.elements.desc.value,
      kind: form.elements.kind.value,
      civ: civValue(form.elements.civ.value),
    };
    let line;
    try {
      line = submit(input);
    } catch (err) {
      $('realm-err').textContent = err.message;
      return;
    }
    $('realm-dlg').close();
    done(line);
  };
}
