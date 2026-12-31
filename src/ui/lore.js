// The novel G_Code follows, as a reference: the frame of realms round the multiverse (Realm panel) and the whole
// setting (World panel: tiers, power systems, the universe stack, races, the smaller ladders, key ideas). Built with
// textContent from lore.js, so nothing in the data file can inject HTML.
import {
  LORE,
  STAGES,
  TIERS,
  POWER,
  STACK,
  RACES,
  LADDERS,
  CONCEPTS,
  levelName,
  LAYER_RANK,
} from '../game/lore.js';
import { beyondFrame, stackName } from '../game/beyond.js';
import { isBeyondRoot, stackOfRoot } from '../game/beyondMap.js';
import { frameOf } from '../game/realms.js';
import { LAYERS } from '../game/world.js';
import { $ } from './dom.js';

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const item = (title, text) => {
  const li = el('li', 'lore__item');
  li.append(el('b', '', title));
  if (text) li.append(document.createTextNode(' · ' + text));
  return li;
};
const section = (title, ...children) => {
  const d = el('details', 'lore__part');
  d.append(el('summary', 'lore__head', title), ...children);
  return d;
};
const list = (items, ordered = false) => {
  const l = el(ordered ? 'ol' : 'ul', 'lore__list');
  l.append(...items);
  return l;
};
const chapter = (ch) => (ch ? ` (C.${ch})` : '');

let shown = null;
// The levels past this multiverse, from the Reality round it up to the Megaverses. Rebuilt only when the
// multiverse or a name changes, so an open list stays open through the 700 ms refresh.
export function renderBeyond(world, root) {
  if (!$('beyond-list')) return;
  const stack = isBeyondRoot(root) ? stackOfRoot(root) : frameOf(world, root).stack;
  const frame = beyondFrame(world, isBeyondRoot(root) ? stack : root);
  const signature = root + JSON.stringify(frame.map((l) => l.name));
  if (signature === shown) return;
  shown = signature;
  $('beyond-stack').textContent = `· the ${stackName(stack)} stack · zoom out (X) to go there`;
  $('beyond-list').replaceChildren(
    ...frame.map((level) => {
      const li = item(level.name, level.about);
      const more = [
        ...level.powers.map((p) => 'Held by ' + p),
        ...level.places.map((p) => 'Known place: ' + p),
      ];
      if (more.length) li.append(el('br'), el('span', 'muted', more.join(' · ')));
      return li;
    }),
  );
}

// The whole setting, once, into the World panel.
export function renderLore() {
  const box = $('lore');
  if (!box || box.childElementCount) return;
  const playedBy = new Map(LAYER_RANK.map((rank, L) => [rank, LAYERS[L]]));
  box.append(
    el('span', 'k', 'The novel'),
    el('p', 'small lore__about', `G_Code follows ${LORE.title}, up to chapter ${LORE.upTo}.`),
    section(
      `Power tiers (${TIERS.length})`,
      ...STAGES.map((stage) =>
        section(
          `${stage.name} · C.${stage.chapters[0]}–${stage.chapters[1]}`,
          el('p', 'small muted', `Made of: ${stage.madeOf}. Grow by: ${stage.growth}.`),
          list(
            stage.tiers.map((t) =>
              item(
                t.name,
                (t.about || '') + chapter(t.ch) + (t.shown === false ? ' · only named so far' : ''),
              ),
            ),
            true,
          ),
        ),
      ),
    ),
    section(
      `Power systems (${POWER.length})`,
      list(
        POWER.map((p) =>
          item(p.name, `${p.about} From the ${levelName(p.from)} up to ${levelName(p.ceiling)}.`),
        ),
      ),
    ),
    section(
      `Universe stack (${STACK.length} levels)`,
      list(
        STACK.map((s, rank) =>
          item(s.name + (playedBy.has(rank) ? ` (${playedBy.get(rank)} layer)` : ''), s.about),
        ),
        true,
      ),
    ),
    section(
      `Races (${RACES.length})`,
      list(
        RACES.map((r) =>
          item(
            r.name,
            `${levelName(STACK.findIndex((s) => s.id === r.from))} to ${levelName(STACK.findIndex((s) => s.id === r.upTo))}`,
          ),
        ),
      ),
    ),
    section(
      `Smaller ladders (${LADDERS.length})`,
      list(LADDERS.map((l) => item(l.name, (l.about ? l.about + ': ' : '') + l.steps.join(', ')))),
    ),
    section('Key ideas', list(CONCEPTS.map((c) => item(c.name, c.about)))),
  );
}
