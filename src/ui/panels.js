import { groundOf, originOf } from '../game/ground.js';
import { tierLabel, LAYERS, NAMES } from '../game/world.js';
import { realmKey } from '../game/realms.js';
import { esc } from '../game/custom.js';
import { state, placeNameAt, tileRealmName, colourOf, factionName, powerOf } from '../game/state.js';
import { powerSystem } from '../game/factions.js';
import { levelPhrase, race, stageOf, TIERS } from '../game/lore.js';
import { markLines } from '../game/lineage.js';
import { territoryOf, holderAt } from '../game/territory.js';
import { scaleNote, canEnter } from '../game/actions.js';
import { civLevel } from '../game/civilization.js';
import { oceanTileMode } from '../game/planetTypes.js';
import { $ } from './dom.js';

export const STAT_LABELS = [
  ['pow', 'Power'],
  ['spd', 'Speed'],
  ['dur', 'Durability'],
  ['int', 'Intellect'],
  ['cha', 'Charisma'],
];
const TIP_WIDTH = 200; // #tip width (190px) + its 2px border and offset shadow
const TIP_OFFSET = 10;
let lastCrumbHtml = '';

// Stat bars use the Draftline .bars/.track/.fill kit; widths and the swatch colour are the only inline (runtime) styles.
export function dossier(c) {
  const bars = STAT_LABELS.map(
    ([k, label]) =>
      `<div class="row"><span>${label}</span><div class="track"><div class="fill" style="width:${c.st[k]}%"></div></div><span>${c.st[k]}</span></div>`,
  ).join('');
  const fac = c.f < 0 ? null : state.view.fac[c.f];
  const motto = fac ? `<em class="dossier__note">“${fac.m}”</em>` : '';
  const sworn = fac?.parent ? `<br>Sworn to: ${esc(fac.parent.n)} (${LAYERS[fac.parent.L]})` : '';
  return (
    `<span class="dossier__swatch" style="background:${colourOf(c)}"></span>` +
    `<b class="dossier__name">${esc(c.name)}</b><br>` +
    `<span class="dossier__meta">${esc(factionName(c))} · ${tierLabel(c.t)} · ${c.hero ? 'protagonist' : 'relation ' + c.rel}</span><br>` +
    `<span class="dossier__power">${powerLine(c)}${sworn}</span><br>` +
    `<span class="muted">${novelLines(c)}</span>` +
    `<span class="muted">Trait: ${esc(c.trait)}<br>Goal: ${esc(c.goal)}<br>Home: ${esc(c.home)}</span>` +
    `<div class="bars bars--mini">${bars}</div>` +
    motto
  );
}

// The ceiling is the highest level of the universe stack a system's users can perceive or explore. The hero is
// bound by none.
function powerLine(c) {
  if (c.hero) return 'Power: Unbound · perceives every layer';
  const ps = powerOf(c);
  return ps ? `Power: ${ps.name} · perceives up to ${levelPhrase(ps.ceiling)}` : 'Power: Untrained';
}

// What the novel says of them: tier stage, race, the steps of their smaller ladders and Infinite Mana.
function novelLines(c) {
  const tier = TIERS[c.t];
  const lines = [`${tier.name}: ${tier.about || 'a tier of the novel'} (${stageOf(c.t).name})`];
  const r = race(c.race);
  if (r) lines.push('Race: ' + r.name);
  lines.push(...markLines(c.marks));
  if (c.infinite) lines.push('Infinite Mana: their mana never runs out');
  return lines.map(esc).join('<br>') + '<br>';
}

// The realm's factions: name, system and the faction a layer up they answer to.
function factionList() {
  const { share } = territoryOf(state.view);
  const rows = state.view.fac.map((f, i) => {
    const ps = powerSystem(f.ps);
    const sworn = f.parent ? ` · sworn to ${esc(f.parent.n)}` : '';
    return (
      `<li class="factions__item"><span class="dossier__swatch" style="background:${f.c}"></span>` +
      `<b>${esc(f.n)}</b><br><span class="muted">${ps.name}, up to ${levelPhrase(ps.ceiling)}${sworn}<br>` +
      `holds ${Math.round(share[i] * 100)}% of the realm</span></li>`
    );
  });
  return `<hr class="card__rule"><span class="k">Factions here</span><ul class="factions">${rows.join('')}</ul>`;
}

// Other panels (e.g. the Realm panel) refresh with this one; registering avoids a circular import.
const renderHooks = [];
export const onRender = (fn) => renderHooks.push(fn);

export function render() {
  const depth = state.path.length;
  const crumbs = [];
  // Ancestors are buttons (ui/input.js handles the click); the current realm is plain text.
  for (let i = 0; i <= depth; i++) {
    const name = esc(placeNameAt(i));
    crumbs.push(
      i === depth
        ? `<b aria-current="location">${name}</b>`
        : `<button class="crumb" type="button" data-depth="${i}" title="Go to ${name}">${name}</button>`,
    );
  }
  // Rebuild only on change: replacing the buttons mid-click (render runs every 700 ms) would drop the click and focus.
  const crumbHtml = crumbs.join(' ▸ ');
  if (crumbHtml !== lastCrumbHtml) $('crumb').innerHTML = lastCrumbHtml = crumbHtml;
  $('layer').textContent = LAYERS[state.view.L];
  $('realm').textContent = state.view.name;

  const c = state.controlled;
  $('card').innerHTML =
    (c
      ? `<span class="k">Possessing</span><b class="dossier__name">${esc(c.name)}</b><br>` +
        `<span class="dossier__meta">${tierLabel(c.t)} · ${scaleNote()}</span>`
      : `<span class="k">Watching</span><b class="dossier__name">${esc(state.view.name)}</b><br>` +
        `<span class="dossier__meta">You possess no one. Select a character and press Possess.</span>`) +
    '<hr class="card__rule">' +
    (state.selected ? dossier(state.selected) : 'Click or hover a character to read their dossier.') +
    factionList();
  for (const hook of renderHooks) hook();
}

// Hint line under the map: tile name and where zooming in would go.
export function showHint(tile) {
  const v = state.view;
  const [ox, oy] = originOf(v);
  const t = groundOf(v).cell(tile.x + ox, tile.y + oy); // someone clicked in 3D may stand past the cell's edge
  if (!t) return clearHover();
  const holder = holderAt(v, tile.x, tile.y);
  if (v.L === 1 && t.n === NAMES.ocean) {
    const civ = civLevel(state.root, state.path, state.realms);
    const key = realmKey(state.root, state.path);
    const mode = oceanTileMode(v.g, tile.x, tile.y, key, civ);
    const claim = holder < 0 ? ' · unclaimed' : ' · held by ' + v.fac[holder].n;
    if (mode === 'abyss') {
      $('hint').textContent = (t.label || t.n) + claim + ' – uncharted deep ocean abyss, nothing to enter';
      return;
    }
    if (mode === 'floating') {
      $('hint').textContent = 'floating city' + claim + ' – double-click or Z to enter floating city';
      return;
    }
    if (mode === 'underwater') {
      $('hint').textContent = 'underwater city' + claim + ' – double-click or Z to enter underwater city';
      return;
    }
  }
  $('hint').textContent =
    (t.label || t.n) +
    (holder < 0 ? ' · unclaimed' : ' · held by ' + v.fac[holder].n) +
    (t.erased
      ? ' – nothing left to enter'
      : t.kind === 'anomaly'
        ? ' – an anomaly: it can be seen, not entered'
        : t.closed
          ? ' – no realm in it to enter'
          : !canEnter(t)
            ? ' – too hot for life, nothing to enter'
            : v.L
              ? (t.secret ? ' – hidden: double-click or Z to enter ' : ' – double-click or Z to enter ') +
                tileRealmName(tile)
              : ' – finest layer');
}

// Hint for a neighbouring street under the mouse in 3D (from streetAt; null when there is none).
export function showStreetHint(street) {
  $('hint').textContent = street ? `${street.name} – double-click to walk across` : '';
}

export function showTip(c, event) {
  const tip = $('tip');
  if (!c) {
    tip.style.display = 'none';
    return;
  }
  tip.innerHTML = dossier(c);
  tip.style.display = 'block';
  tip.style.left = Math.min(event.clientX + TIP_OFFSET, innerWidth - TIP_WIDTH) + 'px';
  tip.style.top = event.clientY + TIP_OFFSET + 'px';
}

export function clearHover() {
  $('hint').textContent = '';
  $('tip').style.display = 'none';
}
