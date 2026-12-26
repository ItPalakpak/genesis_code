// Search panel (top strip): type to search everything seen or made (game/search.js) and what is moving about the
// street right now. Click a result to go there: a character is selected, a place or thing is stood beside, a sky
// island is flown to, a page of the story is scrolled to.
// Results are built with DOM nodes and textContent, so player-typed names can't inject HTML.
import { search, indexPlaces, MAX_RESULTS } from '../game/search.js';
import { state, hero } from '../game/state.js';
import { goTo } from '../game/actions.js';
import { render } from './panels.js';
import { report, showPage } from './story.js';
import { openPanel } from './hud.js';
import { movingThings } from './moving.js';
import { askSightAt, sightNames } from './sights.js';
import { $, isTyping } from './dom.js';

const DEBOUNCE_MS = 120;
const HINT =
  'Type at least 2 letters. Finds characters (by name, faction, power, trait or goal), factions, realms, places, the story, and everything in the realms you have visited, down to a bench or a street lamp. Add a realm’s name to narrow it down.';
let results = [];
let timer = 0;
let waiting = 0; // visited realms whose places are not indexed yet
let indexing = false;
const IDLE_MS = 8; // per slice when the browser has no idle callback

// Indexes the places of visited realms in idle moments, so a search never stalls the game working them all out.
function indexInBackground() {
  if (indexing) return;
  indexing = true;
  const later = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn) : setTimeout(fn, 50));
  const slice = (deadline) => {
    waiting = indexPlaces(state, deadline ? Math.max(2, deadline.timeRemaining()) : IDLE_MS);
    if (waiting) later(slice);
    else indexing = false;
  };
  later(slice);
}

// What and where a result is, e.g. "Ki · in Drathu Multiverse ▸ … · tile (3, 4)". A realm's tile is the one on the map
// above it; a thing with no tile hangs in the sky.
const IS_REALM = new Set(['Realm', 'Multiverse']);
function whereText(r) {
  if (r.type === 'Story') return r.extra;
  const isRealm = IS_REALM.has(r.type);
  const at = isRealm ? r.path.at(-1) : (r.tile ?? r.char);
  const tile = at ? ` · ${r.count > 1 ? 'nearest the middle: ' : ''}tile (${at.x}, ${at.y})` : '';
  return (r.extra ? r.extra + ' · ' : '') + (isRealm ? '' : 'in ') + r.trail + tile;
}

function resultItem(r, i) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sres__item';
  button.dataset.i = i;
  const type = document.createElement('span');
  type.className = 'k';
  type.textContent = r.type;
  const name = document.createElement('b');
  name.textContent = r.count > 1 ? `${r.name} ×${r.count}` : r.name;
  const where = document.createElement('span');
  where.className = 'small';
  where.textContent = whereText(r);
  button.append(type, name, where);
  if (r.why) {
    const why = document.createElement('span');
    why.className = 'small';
    why.textContent = r.why;
    button.append(why);
  }
  const li = document.createElement('li');
  li.append(button);
  return li;
}

const liveThings = () => [
  ...movingThings(),
  ...sightNames().map((name, sight) => ({ name, sight, tile: null, count: 1, also: 'floating island' })),
];

function runSearch() {
  const query = $('q').value;
  results = search(state, hero, query, query.trim().length < 2 ? [] : liveThings());
  $('q-results').replaceChildren(...results.map(resultItem));
  if (query.trim().length < 2) $('q-note').textContent = HINT;
  else if (!results.length)
    $('q-note').textContent = 'No matches in what you have seen or made.' + stillIndexing();
  else
    $('q-note').textContent =
      results.length === MAX_RESULTS
        ? `First ${MAX_RESULTS} matches; type more to narrow it down.`
        : `${results.length} found.` + stillIndexing();
}

const stillIndexing = () => (waiting ? ` Still looking through ${waiting} visited realms.` : '');

function open(show) {
  // Leave the hidden panel without focus inside it, or game keys stay paused (isTyping) after Enter opens a result.
  if (!show && $('spanel').contains(document.activeElement)) document.activeElement.blur();
  $('spanel').hidden = !show;
  $('sq').setAttribute('aria-expanded', String(show));
  if (show) {
    indexInBackground(); // realms visited since the last search
    runSearch(); // the world may have changed since the last search
    $('q').focus();
    $('q').select();
  }
}

function openResult(i) {
  const r = results[i];
  if (!r) return;
  open(false);
  if (r.page) {
    openPanel('story');
    return showPage(r.page);
  }
  if (r.sight !== undefined) return askSightAt(r.sight);
  report(goTo(r.root, r.path, r.char || null, r.tile || null));
  if (r.char) openPanel('card'); // their dossier and the actions
  render();
}

export function bindSearch() {
  $('q-note').textContent = HINT;
  indexInBackground();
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
