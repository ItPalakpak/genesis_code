// Search across what the player has seen or made. The world is practically infinite (1,040 realms per map),
// so the index covers: every multiverse, every visited realm, the realm on every tile of a seen map, every
// player-made realm record, every character in a visited realm (plus the hero), and the notable places in every
// visited realm: interchanges, stations, landmark buildings, airport and port buildings on streets; bases,
// spaceports, airports and sea ports on planets.
// Erased realms are left out.
import { W, H, tierLabel } from './world.js';
import { realmKey, parseKey, realmName, isErased } from './realms.js';
import { civLevel } from './civilization.js';
import { streetStructures } from './structures.js';
import { streetHighways } from './highways.js';
import { streetSubway } from './subway.js';
import { elevatedLines } from './elevated.js';
import { civSites } from './planetCiv.js';
import { planetCities } from './planetTypes.js';
import { planetAirports, hasAirports } from './airports.js';
import { planetPorts, hasPorts, fromPort } from './ports.js';

const mod = (v, n) => ((v % n) + n) % n;

export const MAX_RESULTS = 30;
const MIN_QUERY = 2;
const TYPE_ORDER = { Multiverse: 0, Realm: 1, Place: 2, Character: 3 };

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
};
const PORT_PLACES = {
  'container yard': 'Container terminal',
  'tank farm': 'Oil terminal',
  'ferry terminal': 'Ferry and cruise terminal',
};

// The notable places in a street view: [{ name, kind, x, y }], using the same calls as the 3D street.
function streetPlaces(view, civ) {
  const rows = view.g.length / W;
  const seed = view.seed;
  const out = [];
  const add = (name, kind, x, y) => {
    x = Math.round(x);
    y = Math.round(y);
    if (inside(x, y, rows)) out.push({ name, kind, x, y });
  };
  for (const { kind, rect } of streetStructures(view.g, seed, civ).structures)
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
  const hw = streetHighways(view.g, seed, civ);
  for (const c of hw.crossings) add('Interchange', 'highway', c.x, c.y);
  for (const c of hw.coastalNodes) add('Coastal interchange', 'highway', c.x, c.y);
  for (const lines of [streetSubway(view.g, seed, civ).lines, elevatedLines(view.g, seed, civ)])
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
  // the planet tile under each airport's terminal and each port's quay middle
  const tileOf = (gx, gy) => ({ x: mod(Math.floor(gx / W), W), y: Math.floor(gy / H) });
  const airports = hasAirports(civ)
    ? planetAirports(key).map((a) => ({
        name: 'Airport',
        kind: 'airport',
        ...tileOf(a.gx + a.w / 2, a.gy + a.h - 20),
      }))
    : [];
  const seaPorts = hasPorts(civ)
    ? planetPorts(key).map((p) => {
        const at = fromPort(p, p.length / 2, -2);
        return { name: 'Sea port', kind: 'port', ...tileOf(at.gx, at.gy) };
      })
    : [];
  return [
    ...bases.map((t) => ({ name: 'Base', kind: 'base', ...t })),
    ...ports.map((t) => ({ name: 'Spaceport', kind: 'spaceport', ...t })),
    ...airports,
    ...seaPorts,
  ];
}

// Working these out takes a street's highways and structures (a few ms each; a long game has visited hundreds of
// streets), so each view's list is worked out once and kept, a few at a time in idle moments (indexPlaces), and
// search lists only the views indexed so far, plus the realm the player is in.
const placeCache = new WeakMap(); // view -> { civ, places }
function cachedPlaces(world, view, root, path) {
  const hit = placeCache.get(view);
  return hit && hit.civ === civLevel(root, path, world.realms) ? hit.places : null;
}
function indexView(world, view, key, root, path) {
  const civ = civLevel(root, path, world.realms);
  const places = view.L === 0 ? streetPlaces(view, civ) : view.L === 1 ? planetPlaces(view, key, civ) : [];
  placeCache.set(view, { civ, places });
  return places;
}
const liveViews = (world) =>
  Object.entries(world.views)
    .map(([key, view]) => ({ key, view, ...parseKey(key) }))
    .filter(({ root, path }) => world.multiverses.includes(root) && !isErased(world, root, path));

// Indexes the places of views not yet indexed until `budgetMs` is spent; returns how many are still waiting.
export function indexPlaces(world, budgetMs, now = () => performance.now()) {
  const end = now() + budgetMs;
  const waiting = liveViews(world).filter(({ view, root, path }) => !cachedPlaces(world, view, root, path));
  let done = 0;
  for (const { key, view, root, path } of waiting) {
    if (now() >= end) break;
    indexView(world, view, key, root, path);
    done++;
  }
  return waiting.length - done;
}

function placeEntries(world) {
  const out = [];
  const here = realmKey(world.root, world.path);
  for (const { key, view, root, path } of liveViews(world)) {
    const places =
      cachedPlaces(world, view, root, path) ?? (key === here ? indexView(world, view, key, root, path) : []);
    for (const p of places)
      out.push({ type: 'Place', name: p.name, extra: p.kind, root, path, tile: { x: p.x, y: p.y } });
  }
  return out;
}

function realmEntries(world) {
  const out = new Map(); // key -> entry, so a realm is listed once however it was found
  const add = (root, path) => {
    const key = realmKey(root, path);
    if (out.has(key) || isErased(world, root, path)) return;
    const rec = world.realms[key];
    out.set(key, {
      type: path.length ? 'Realm' : 'Multiverse',
      name: realmName(world, root, path),
      extra: rec?.desc || '',
      root,
      path,
    });
  };
  for (const id of world.multiverses) add(id, []);
  for (const [key, view] of Object.entries(world.views)) {
    const { root, path } = parseKey(key);
    add(root, path);
    if (view.L === 0) continue; // Street maps have no realms on their tiles
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) add(root, path.concat({ x, y }));
  }
  for (const [key, rec] of Object.entries(world.realms)) {
    const { root, path } = parseKey(key);
    if (!rec.deleted && world.multiverses.includes(root)) add(root, path);
  }
  return [...out.values()];
}

function characterEntries(world, hero) {
  const out = [
    { type: 'Character', name: hero.name, extra: '', root: world.root, path: world.path, char: hero },
  ];
  for (const [key, view] of Object.entries(world.views)) {
    const { root, path } = parseKey(key);
    if (isErased(world, root, path)) continue;
    for (const c of view.npcs) {
      if (c.away) continue; // not on the map: a street closed to them (obstacles.js settle)
      const faction = c.f < 0 ? 'Independent' : view.fac[c.f].n;
      out.push({
        type: 'Character',
        name: c.name,
        extra: `${faction} ${tierLabel(c.t)}`,
        root,
        path,
        char: c,
      });
    }
  }
  return out;
}

// 0 = exact, 1 = name starts with it, 2 = a word starts with it, 3 = anywhere in the name, 4 = only in the extra text.
function rank(entry, q) {
  const name = entry.name.toLowerCase();
  if (name === q) return 0;
  if (name.startsWith(q)) return 1;
  if (name.split(/\s+/).some((w) => w.startsWith(q))) return 2;
  if (name.includes(q)) return 3;
  return entry.extra.toLowerCase().includes(q) ? 4 : -1;
}

const trail = (world, root, path) =>
  path
    .map((_, i) => realmName(world, root, path.slice(0, i + 1)))
    .reduce((t, n) => t + ' ▸ ' + n, realmName(world, root, []));

// `world` is the game state (root, multiverses, realms, views, path). Returns ranked results with a path trail.
export function search(world, hero, query) {
  const q = query.trim().toLowerCase();
  if (q.length < MIN_QUERY) return [];
  return [...realmEntries(world), ...placeEntries(world), ...characterEntries(world, hero)]
    .map((e) => ({ e, r: rank(e, q) }))
    .filter(({ r }) => r >= 0)
    .sort(
      (a, b) =>
        a.r - b.r ||
        TYPE_ORDER[a.e.type] - TYPE_ORDER[b.e.type] ||
        a.e.path.length - b.e.path.length ||
        a.e.name.localeCompare(b.e.name),
    )
    .slice(0, MAX_RESULTS)
    .map(({ e }) => ({ ...e, trail: trail(world, e.root, e.path) }));
}
