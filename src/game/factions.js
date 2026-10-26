// Factions and power systems. Every realm has 3 factions; each one trains a power system, and a faction may swear to
// one of the 3 factions a layer up. All of it comes from its own seeded streams (`fx`, `fl`, `fm`), so adding it
// left mk()'s names, NPC places and stats exactly as they were.
import { hs, rng, cap, SYL, FC, CR } from './world.js';

// Every system climbs the same tier scale. `ceiling` is the highest layer (index into LAYERS) its users can perceive
// or explore, so a faction only trains a system whose ceiling reaches its own layer. `words` name its factions.
export const POWER_SYSTEMS = [
  { id: 'ki', name: 'Ki', ceiling: 1, words: ['Dojo', 'Fist', 'School'] },
  { id: 'prana', name: 'Prana', ceiling: 2, words: ['Ashram', 'Path', 'Breath'] },
  { id: 'aura', name: 'Aura', ceiling: 2, words: ['Lodge', 'Guard', 'Halo'] },
  { id: 'mana', name: 'Mana', ceiling: 3, words: ['Circle', 'Conclave', 'Tower'] },
  { id: 'psi', name: 'Psionics', ceiling: 3, words: ['Choir', 'Lattice', 'Mindhall'] },
  { id: 'qi', name: 'Cultivation', ceiling: 4, words: ['Sect', 'Pavilion', 'Palace'] },
  { id: 'div', name: 'Divinity', ceiling: 5, words: ['Pantheon', 'Church', 'Covenant'] },
  { id: 'void', name: 'Void', ceiling: 5, words: ['Abyss', 'Eclipse', 'Hollow'] },
];
export const powerSystem = (id) => POWER_SYSTEMS.find((p) => p.id === id) || null;
export const systemsFor = (L) => POWER_SYSTEMS.filter((p) => p.ceiling >= L);
export const UNALIGNED_COLOUR = '#9a9a9a';
const UNALIGNED_CHANCE = 1 / 6;
const SWEAR_CHANCE = 2 / 3;

const pickFrom = (r, list) => list[Math.floor(r() * list.length)];

function factionName(r, ps) {
  let root = '';
  for (let i = 0; i < 2 + (r() < 0.4); i++) root += pickFrom(r, SYL);
  const word = pickFrom(r, ps.words);
  return r() < 0.5 ? `${cap(root)} ${word}` : `${word} of ${cap(root)}`;
}

// The 3 factions of the realm with seed key `key` on layer L: distinct names and colours, no parent yet.
export function factionsFor(L, key) {
  const r = rng(hs(key + 'fx')),
    systems = systemsFor(L),
    fac = [],
    colours = [];
  for (let i = 0; i < 3; i++) {
    const ps = pickFrom(r, systems);
    let n, k;
    do n = factionName(r, ps);
    while (fac.some((f) => f.n === n));
    do k = Math.floor(r() * FC.length);
    while (colours.includes(k));
    colours.push(k);
    fac.push({ n, c: FC[k], m: pickFrom(r, CR), ps: ps.id, parent: null });
  }
  return fac;
}

// Swears some of `fac` to factions of the layer above (`upper`, from factionsFor). A faction prefers a patron that
// trains its own system, else one whose ceiling reaches at least as high as its own (no one serves a patron who
// can't perceive their realms). `parent` is a copy ({n, ps, L}) so the lower view needs no link to the upper one.
export function linkParents(fac, upper, upperL, key) {
  const r = rng(hs(key + 'fl'));
  for (const f of fac) {
    if (r() >= SWEAR_CHANCE) continue;
    const kin = upper.filter((u) => u.ps === f.ps);
    const reach = powerSystem(f.ps).ceiling;
    const able = kin.length ? kin : upper.filter((u) => powerSystem(u.ps).ceiling >= reach);
    if (!able.length) continue;
    const p = pickFrom(r, able);
    f.parent = { n: p.n, ps: p.ps, L: upperL };
  }
  return fac;
}

// Membership of generated NPCs: about 1 in 6 belongs to no faction and trains a system of their own.
export function joinFactions(npcs, fac, L, key) {
  const r = rng(hs(key + 'fm')),
    systems = systemsFor(L);
  for (const npc of npcs) {
    const alone = r() < UNALIGNED_CHANCE,
      own = pickFrom(r, systems);
    if (alone) {
      npc.f = -1;
      npc.col = UNALIGNED_COLOUR;
      npc.ps = own.id;
    } else npc.ps = fac[npc.f].ps;
  }
  return npcs;
}
