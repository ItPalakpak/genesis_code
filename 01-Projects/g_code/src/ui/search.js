// Search panel (top strip): type to search characters, realms and multiverses; click a result to open it.
// Results are built with DOM nodes and textContent, so player-typed names can't inject HTML.
import { search, MAX_RESULTS } from '../game/search.js';
import { state, hero } from '../game/state.js';
import { goTo } from '../game/actions.js';
import { render } from './panels.js';
import { report } from './story.js';
import { $, isTyping } from './dom.js';

const DEBOUNCE_MS = 120;
const HINT =
  'Type at least 2 letters. Covers everything you have visited or made, and the realms on maps you have seen.';
let results = [];
let timer = 0;

function resultItem(r, i) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sres__item';
  button.dataset.i = i;
  const type = document.createElement('span');
  type.className = 'k';
  type.textContent = r.type;
  const name = document.createElement('b');
  name.textContent = r.name;
  const where = document.createElement('span');
  where.className = 'small';
  const tile = r.path.length ? ` · tile (${r.path.at(-1).x}, ${r.path.at(-1).y})` : '';
  where.textContent = (r.type === 'Character' ? r.extra + ' · in ' : '') + r.trail + tile;
  button.append(type, name, where);
  const li = document.createElement('li');
  li.append(button);
  return li;
}

function runSearch() {
  const query = $('q').value;
  results = search(state, hero, query);
  $('q-results').replaceChildren(...results.map(resultItem));
  if (query.trim().length < 2) $('q-note').textContent = HINT;
  else if (!results.length) $('q-note').textContent = 'No matches in what you have seen or made.';
  else
    $('q-note').textContent =
      results.length === MAX_RESULTS
        ? `First ${MAX_RESULTS} matches; type more to narrow it down.`
        : `${results.length} found.`;
}

function open(show) {
  // Leave the hidden panel without focus inside it, or game keys stay paused (isTyping) after Enter opens a result.
  if (!show && $('spanel').contains(document.activeElement)) document.activeElement.blur();
  $('spanel').hidden = !show;
  $('sq').setAttribute('aria-expanded', String(show));
  if (show) {
    runSearch(); // the world may have changed since the last search
    $('q').focus();
    $('q').select();
  }
}

function openResult(i) {
  const r = results[i];
  if (!r) return;
  open(false);
  report(goTo(r.root, r.path, r.char || null));
  render();
}

export function bindSearch() {
  $('q-note').textContent = HINT;
  $('sq').onclick = () => open($('spanel').hidden);
  $('q').addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(runSearch, DEBOUNCE_MS);
  });
  $('q').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      clearTimeout(timer);
      runSearch();
      openResult(0);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      $('q-results').querySelector('button')?.focus();
    }
  });
  $('q-results').addEventListener('click', (e) => {
    const item = e.target.closest('[data-i]');
    if (item) openResult(Number(item.dataset.i));
  });
  $('q-results').addEventListener('keydown', (e) => {
    const items = [...$('q-results').querySelectorAll('button')];
    const at = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' && at < items.length - 1) items[at + 1].focus();
    else if (e.key === 'ArrowUp') (at > 0 ? items[at - 1] : $('q')).focus();
    else return;
    e.preventDefault();
  });
  document.addEventListener('click', (e) => {
    if (!$('spanel').hidden && !$('spanel').contains(e.target) && e.target !== $('sq')) open(false);
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('spanel').hidden) {
      open(false);
      $('sq').focus();
    } else if (e.key === '/' && $('spanel').hidden && !isTyping()) {
      e.preventDefault(); // "/" opens search, as on many sites
      open(true);
    }
  });
}
