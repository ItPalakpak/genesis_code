// Search across what the player has seen or made. The world is practically infinite (1,040 realms per map),
// so the index covers: every multiverse, every visited realm, the realm on every tile of a seen map, every
// player-made realm record, every character in a visited realm (plus the hero), the story told so far, and what is in
// every visited realm: its factions, its notable places (interchanges, stations, landmarks, airports, ports; bases and
// spaceports on planets) one by one, and every other thing down to benches and manholes by kind (searchParts.js).
// Names count most, then what is known about a thing (trait, goal, power system, kind, description…), then all the
// words of the query spread over the name, those facts and the realm it is in ("bench veto prime").
// Erased realms are left out.
import { W, H, LAYERS, tierLabel } from './world.js';
import { realmKey, parseKey, realmName, isErased, seedKey, layerAt } from './realms.js';
import { civLevel, civLabel } from './civilization.js';
import { novelKind } from './beyond.js';
import { isBeyondRoot } from './beyondMap.js';
import { powerSystem } from './factions.js';
import { territoryOf, seatsOf } from './territory.js';
import { cellAtTile, gather } from './street.js';
import { partSteps, streetBuilt, tally } from './searchParts.js';
import { roman } from './narrator.js';
import { civSites } from './planetCiv.js';
import { planetCities, planetType } from './planetTypes.js';

export const MAX_RESULTS = 30;
const MIN_QUERY = 2;
const TYPE_ORDER = { Multiverse: 0, Realm: 1, Place: 2, Faction: 3, Character: 4, Thing: 5, Story: 6 };

// Structure kinds worth finding by name (structures.js); houses, plain towers, blocks and kiosks are left out.
export const LANDMARKS = {
  stadium: 'Stadium',
  castle: 'Castle',
  pyramid: 'Pyramid',
  ziggurat: 'Ziggurat',
  lighthouse: 'Lighthouse',
  clockTower: 'Clock tower',
  observatory: 'Observatory',
  pagoda: 'Pagoda',
  windmill: 'Windmill',
  statue: 'Statue',
  obelisk: 'Obelisk',
  spire: 'Spire',
  twistedTower: 'Twisted tower',
  twinTowers: 'Twin towers',
  ruinedHall: 'Ruined hall',
  ruinedColumns: 'Ruined columns',
  ruinedArch: 'Ruined arch',
  stoneCircle: 'Stone circle',
  archGate: 'Arch gate',
  domeHall: 'Dome hall',
  greenhouse: 'Greenhouse',
  factory: 'Factory',
  radioMast: 'Radio mast',
  waterTower: 'Water tower',
  roundTower: 'Round tower',
  arcology: 'Arcology',
  holoTower: 'Holo tower',
  landingPad: 'Landing pad',
  skyBridges: 'Sky bridges',
  hoverBlock: 'Hover block',
  maglev: 'Maglev',
  // designed anew on every lot (designs.js); flats are left out, like plain blocks
  officeTower: 'Office tower',
  hotel: 'Hotel',
  mall: 'Shopping mall',
  concertHall: 'Concert hall',
  casino: 'Casino',
  museum: 'Museum',
  cinema: 'Cinema',
  conventionHall: 'Convention hall',
  gardenTower: 'Garden tower',
};

const inside = (x, y, rows) => x >= 0 && y >= 0 && x < W && y < rows;

// A rail station's tile: its stairs if it has any (subway), else the road above or under its middle.
function stationTile(line, s) {
  const o = s.openings?.[0];
  if (o) return { x: o.x, y: o.y };
  const along = Math.round(s.centre);
  return line.axis === 'ns' ? { x: line.road, y: along } : { x: along, y: line.road };
}

const AIRPORT_PLACES = {
  terminal: 'Airport terminal',
  tower: 'Control tower',
  runway: 'Runway',
  hangar: 'Hangars',
  station: 'Airport station',
};
const PORT_PLACES = {
  'container yard': 'Container terminal',
  'tank farm': 'Oil terminal',
  'ferry terminal': 'Ferry and cruise terminal',
  station: 'Port station',
};

// The notable places in a street view: [{ name, kind, x, y }], using the same calls as the 3D street.
function streetPlaces(view, civ, built) {
  const rows = view.g.length / W;
  const out = [];
  const add = (name, kind, x, y) => {
    x = Math.round(x);
    y = Math.round(y);
    if (inside(x, y, rows)) out.push({ name, kind, x, y });
  };
  for (const { kind, rect } of built.structures())
    if (LANDMARKS[kind])
      add(LANDMARKS[kind], 'landmark', rect.x + rect.w / 2 - 0.5, rect.y + rect.h / 2 - 0.5);
  if (civ === null || civ === undefined) return out; // a natural street: no transport
  // an airport's or port's buildings on this street, each once (game/airports.js, game/ports.js)
  const seen = new Set();
  view.g.forEach((cell, i) => {
    const name = AIRPORT_PLACES[cell.airport] ?? PORT_PLACES[cell.port];
    if (!name || seen.has(name)) return;
    seen.add(name);
    add(name, cell.airport ? 'airport' : 'port', i % W, Math.floor(i / W));
  });
  const hw = built.highways();
  for (const c of hw.crossings) add('Interchange', 'highway', c.x, c.y);
  for (const c of hw.coastalNodes) add('Coastal interchange', 'highway', c.x, c.y);
  for (const lines of [built.subway().lines, built.elevated()])
    for (const line of lines)
      for (const s of line.stations) {
        const t = stationTile(line, s);
        add(`${line.name} station`, 'station', t.x, t.y);
      }
  return out;
}

// A planet view's bases and spaceports (the same sites the 3D planet draws).
function planetPlaces(view, key, civ) {
  if (civ === null || civ === undefined) return [];
  const { bases, ports } = civSites(view.g, key, civ, planetCities(view.g, key, civ));
  return [
    ...bases.map((t) => ({ name: 'Base', kind: 'base', ...t })),
    ...ports.map((t) => ({ name: 'Spaceport', kind: 'spaceport', ...t })),
  ];
}

// A realm's factions, each at its seat on the map.
function factionItems(view, seats = territoryOf(view).seats) {
  return view.fac.map((f, i) => ({
    type: 'Faction',
    name: f.n,
    extra: powerSystem(f.ps).name,
    tags: [f.m, f.parent ? `Sworn to ${f.parent.n}` : ''],
    tile: { x: seats[i].x, y: seats[i].y },
  }));
}

// Lists everything in a view that search can find besides its people, a step at a time: call it until it returns the
// list, [{ type, name, extra, tags, tile, count? }].
function lister(view, key, civ) {
  const built = streetBuilt(view, civ);
  const { add, list } = tally();
  let items = [];
  const place = (p) => ({ type: 'Place', name: p.name, extra: p.kind, tags: [], tile: { x: p.x, y: p.y } });
  const steps = [
    ...partSteps(view, key, civ, built).map((step) => () => step(add)),
    () => {
      if (view.L > 1) return;
      items = (view.L ? planetPlaces(view, key, civ) : streetPlaces(view, civ, built)).map(place);
    },
    () => {
      const listed = new Set(items.map((p) => p.name.toLowerCase())); // one by one, so not again by kind
      const things = list().filter((p) => !listed.has(p.name.toLowerCase()));
      const factions = view.street ? [] : factionItems(view); // a street's: eachItem
      items = [...items, ...factions, ...things.map(thing)];
    },
  ];
  return () => {
    steps.shift()();
    return steps.length ? null : items;
  };
}
const thing = ({ also, ...rest }) => ({ type: 'Thing', extra: '', tags: [also], ...rest });

// Working these out takes a street's highways, structures and plants (some ms each; a long game has visited hundreds
// of streets), so each view's list is worked out once and kept, a few at a time in idle moments (indexPlaces), and
// search lists only the views indexed so far, plus the realm the player is in.
const itemCache = new WeakMap(); // view -> { civ, g, items }; g is replaced when a realm on the map is made or erased
function cachedItems(world, view, root, path) {
  const hit = itemCache.get(view);
  return hit && hit.g === view.g && hit.civ === civLevel(root, path, world.realms) ? hit.items : null;
}
function startIndex(world, view, key, root, path) {
  const civ = civLevel(root, path, world.realms);
  const { g } = view;
  const next = lister(view, key, civ);
  const step = () => {
    const items = next();
    if (items) itemCache.set(view, { civ, g, items });
    return items;
  };
  return { view, g, civ, step };
}
function indexView(world, view, key, root, path) {
  const job = startIndex(world, view, key, root, path);
  let items = null;
  while (!items) items = job.step();
  return items;
}
const liveViews = (world) =>
  Object.entries(world.views)
    .map(([key, view]) => ({ key, view, ...parseKey(key) }))
    .filter(({ root, path }) => world.multiverses.includes(root) && !isErased(world, root, path));
// The maps in those views: a street's are its cells, those of it that were made (street.js).
const liveMaps = (world) =>
  liveViews(world).flatMap(({ key, view, root, path }) => {
    if (view.sight) gather(view);
    return view.cells
      ? [...view.cells].map(([id, cell]) => {
          const [i, j] = id.split(',').map(Number);
          return { key, view: cell, root, path: path.slice(0, -1).concat({ ...path.at(-1), i, j }) };
        })
      : [{ key, view, root, path }];
  });

// Indexes what is in the views not yet indexed until `budgetMs` is spent; returns how many are still waiting.
let job = null; // the view being indexed, part-way through
export function indexPlaces(world, budgetMs, now = () => performance.now()) {
  const end = now() + budgetMs;
  const waiting = liveMaps(world).filter(({ view, root, path }) => !cachedItems(world, view, root, path));
  let done = 0;
  for (const { key, view, root, path } of waiting) {
    const civ = civLevel(root, path, world.realms);
    // carry on with the view the last call stopped in, unless it changed since
    if (now() < end && !(job?.view === view && job.g === view.g && job.civ === civ))
      job = startIndex(world, view, key, root, path);
    while (job && now() < end) {
      if (!job.step()) continue;
      job = null;
      done++;
    }
    if (now() >= end) break;
  }
  return waiting.length - done;
}

// The lists below call `found(item, root, path, place)` for each thing that can be searched; `place` is the name of the
// realm it is in.
function eachItem(world, found) {
  const here = realmKey(world.root, world.path);
  for (const { key, view, root, path } of liveMaps(world)) {
    const isHere = key === here && (!view.street || view === world.view);
    const items =
      cachedItems(world, view, root, path) ?? (isHere ? indexView(world, view, key, root, path) : []);
    for (const item of items) found(item, root, path, view.name);
  }
  for (const { view, root, path } of liveViews(world))
    if (view.cells)
      for (const item of factionItems(view, seatsOf(view))) {
        const { i, j } = cellAtTile(item.tile.x, item.tile.y);
        const tile = { x: item.tile.x - i * W, y: item.tile.y - j * H };
        found({ ...item, tile }, root, path.slice(0, -1).concat({ ...path.at(-1), i, j }), view.name);
      }
}

function eachRealm(world, found) {
  const seen = new Set(); // a realm is listed once however it was found
  // `known`: visited or made, so its civilization is known too; `cell`: its tile on the map above
  const add = (root, path, known, cell = null) => {
    const key = realmKey(root, path);
    if (seen.has(key) || isErased(world, root, path)) return;
    seen.add(key);
    const L = layerAt(root, path);
    const layer = LAYERS[L];
    const kind = L === 1 ? `${planetType(key)} planet` : cell ? cell.label || cell.n : '';
    const tags = [world.realms[key]?.desc || ''];
    if (known) tags.push(civLabel(civLevel(root, path, world.realms)));
    tags.push(novelKind(L, seedKey(world.realms, root, path))); // "a Demon World"
    found(
      {
        type: path.length ? 'Realm' : 'Multiverse',
        name: realmName(world, root, path),
        extra: kind && kind.toLowerCase() !== layer.toLowerCase() ? `${layer} (${kind})` : layer,
        tags,
      },
      root,
      path,
      '',
    );
  };
  for (const id of world.multiverses) add(id, [], true);
  for (const id of Object.keys(world.cosmoses ?? {})) add(id, [], true); // found in a Reality
  for (const key of Object.keys(world.views)) add(...rootAndPath(key), true);
  for (const [key, rec] of Object.entries(world.realms)) {
    const [root, path] = rootAndPath(key);
    if (!rec.deleted && (world.multiverses.includes(root) || isBeyondRoot(root) || world.cosmoses?.[root]))
      add(root, path, true);
  }
  for (const [key, view] of Object.entries(world.views)) {
    if (view.L === 0) continue; // Street maps have no realms on their tiles
    const [root, path] = rootAndPath(key);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) add(root, path.concat({ x, y }), false, view.g[y * W + x]);
  }
}
const rootAndPath = (key) => {
  const { root, path } = parseKey(key);
  return [root, path];
};

const bond = (rel) => (rel <= -2 ? 'Hunting you' : rel >= 2 ? 'Ally' : '');
function eachCharacter(world, hero, found) {
  const about = (c, faction, ps) => ({
    type: 'Character',
    name: c.name,
    extra: `${faction} ${tierLabel(c.t)}`,
    tags: [
      ps ? `Power: ${ps.name}` : '',
      c.trait ? `Trait: ${c.trait}` : '',
      c.goal ? `Goal: ${c.goal}` : '',
      c.home ? `Home: ${c.home}` : '',
      c.hero ? 'Protagonist' : bond(c.rel),
      c.custom ? 'Made by you' : '',
    ],
    char: c,
  });
  const { root: r, path: p } = hero.at; // wherever he has gone
  found(about(hero, 'Wanderer', null), r, p, realmName(world, r, p));
  for (const { view, root, path } of liveViews(world))
    for (const c of view.npcs) {
      if (c.away) continue; // not on the map: a street closed to them (obstacles.js settle)
      const fac = c.f < 0 ? null : view.fac[c.f];
      found(about(c, fac ? fac.n : 'Independent', powerSystem(c.ps || fac?.ps)), root, path, view.name);
    }
}

// The story: chapters by their title, paragraphs by their text. `page` is the block in the book.
function eachPage(world, found) {
  let chapter = '';
  for (const page of world.book?.pages ?? []) {
    if (page.type === 'chapter') chapter = `Chapter ${roman(page.number)}`;
    const item =
      page.type === 'chapter'
        ? { type: 'Story', name: page.title, extra: chapter, tags: [], page }
        : { type: 'Story', name: chapter || 'The story so far', extra: '', tags: [page.text], page };
    found(item, null, [], '');
  }
}

// A word also matches without its plural ending: "benches" finds a bench, "cities" a city.
function forms(word) {
  const out = [word];
  if (word.length < 4 || !word.endsWith('s') || word.endsWith('ss')) return out;
  out.push(word.slice(0, -1));
  if (word.endsWith('ies')) out.push(word.slice(0, -3) + 'y');
  else if (word.endsWith('es')) out.push(word.slice(0, -2));
  return out;
}

const WORST = 5;
// 0 = exact, 1 = name starts with it, 2 = a word starts with it, 3 = anywhere in the name, 4 = in one of the facts,
// 5 = all its words, spread over the name, the facts and the realm's name; -1 = no match.
function rank(item, place, query) {
  const name = item.name.toLowerCase();
  let best = -1;
  for (const [i, q] of query.forms.entries()) {
    let r = -1;
    if (name === q) r = 0;
    else if (name.startsWith(q)) r = 1;
    else if (name.includes(' ' + q)) r = 2;
    else if (name.includes(q)) r = 3;
    if (r >= 0 && (best < 0 || r < best)) best = r;
    if (i === 0 && best === 0) return 0;
  }
  if (best >= 0) return best;
  const facts = [item.extra, ...item.tags].join('\n').toLowerCase();
  if (query.forms.some((q) => facts.includes(q))) return 4;
  if (query.words.length < 2) return -1;
  const all = `${name}\n${facts}\n${place.toLowerCase()}`;
  return query.words.every((w) => w.some((q) => all.includes(q))) ? WORST : -1;
}

// The fact that made an item match, to show with the result, cut to the words round the match; '' when its name did.
const WHY_BEFORE = 30;
const WHY_LENGTH = 110;
function whyOf(item, r, query) {
  if (r < 4) return '';
  const wanted = [...query.forms, ...query.words.flat()];
  for (const q of wanted)
    for (const tag of item.tags) {
      const at = tag.toLowerCase().indexOf(q);
      if (at < 0) continue;
      const from = tag.length <= WHY_LENGTH ? 0 : Math.max(0, at - WHY_BEFORE);
      const cut = tag.slice(from, from + WHY_LENGTH);
      return (from ? '…' : '') + cut + (from + WHY_LENGTH < tag.length ? '…' : '');
    }
  return '';
}

const trail = (world, root, path) =>
  root === null
    ? ''
    : path
        .map((_, i) => realmName(world, root, path.slice(0, i + 1)))
        .reduce((t, n) => t + ' ▸ ' + n, realmName(world, root, []));

// `world` is the game state (root, multiverses, realms, views, path, book). `live` lists what is moving about the
// realm the player is in right now ({ name, tile, count, also }, ui/search.js). Returns ranked results, each with its
// path trail and `why` it matched; what is in the realm the player is in comes before the same thing elsewhere.
export function search(world, hero, text, live = []) {
  const q = text.trim().toLowerCase().replace(/\s+/g, ' ');
  if (q.length < MIN_QUERY) return [];
  const query = { forms: forms(q), words: q.split(' ').map(forms) };
  const here = realmKey(world.root, world.path);
  const hits = [];
  const found = (item, root, path, place) => {
    const r = rank(item, place, query);
    if (r >= 0)
      hits.push({ item, root, path, r, away: root !== null && realmKey(root, path) === here ? 0 : 1 });
  };
  eachRealm(world, found);
  eachItem(world, found);
  eachCharacter(world, hero, found);
  for (const item of live)
    found(thing(item), world.root, world.path, realmName(world, world.root, world.path));
  eachPage(world, found);
  return hits
    .sort(
      (a, b) =>
        a.r - b.r ||
        TYPE_ORDER[a.item.type] - TYPE_ORDER[b.item.type] ||
        a.away - b.away ||
        a.path.length - b.path.length ||
        a.item.name.localeCompare(b.item.name),
    )
    .slice(0, MAX_RESULTS)
    .map(({ item, root, path, r }) => ({
      ...item,
      root,
      path,
      why: whyOf(item, r, query),
      trail: trail(world, root, path),
    }));
}
