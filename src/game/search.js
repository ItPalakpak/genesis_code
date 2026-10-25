// Search across what the player has seen or made. The world is practically infinite (1,040 realms per map),
// so the index covers: every multiverse, every visited realm, the realm on every tile of a seen map, every
// player-made realm record, and every character in a visited realm (plus the hero). Erased realms are left out.
import { W, H, tierLabel } from './world.js';
import { realmKey, parseKey, realmName, isErased } from './realms.js';

export const MAX_RESULTS = 30;
const MIN_QUERY = 2;
const TYPE_ORDER = { Multiverse: 0, Realm: 1, Character: 2 };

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
  return [...realmEntries(world), ...characterEntries(world, hero)]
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
