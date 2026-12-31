// The setting G_Code follows, read from one data file (lore/infiniteMana.js), checked, and turned into what the
// rest of the game asks for: the tier ladder, each layer's base tier, the power systems, races, the smaller ladders,
// the universe stack and the civilization words. Nothing here is random; lineage.js rolls a character's share of it.
// No imports from the rest of the game, so world.js and factions.js can both use it.
import SETTING from './lore/infiniteMana.js';

const has = (list, id) => list.some((x) => x.id === id);
// How a level past the top layer can be drawn (ui/three/beyond.js, ui/beyondMap.js).
export const MOTIFS = [
  'sea',
  'strata',
  'rings',
  'crystal',
  'triad',
  'atlas',
  'wheel',
  'folds',
  'threads',
  'gap',
  'scales',
  'pillars',
  'spires',
  'lattice',
  'mountain',
  'range',
];

// Every problem in a setting, as plain sentences (empty when it is fine). lore.test.js runs this on the real file.
export function checkLore(s) {
  const problems = [];
  const say = (m) => problems.push(m);
  const unique = (list, what) => {
    const seen = new Set();
    for (const x of list) {
      if (typeof x.id !== 'string' || !x.id) say(`${what} without an id`);
      else if (seen.has(x.id)) say(`${what} id "${x.id}" is used twice`);
      seen.add(x.id);
      if (typeof x.name !== 'string' || !x.name) say(`${what} "${x.id}" has no name`);
    }
  };
  const stack = s.stack || [];
  const tiers = (s.stages || []).flatMap((st) => st.tiers || []);
  unique(stack, 'stack level');
  unique(s.stages || [], 'stage');
  unique(tiers, 'tier');
  unique(s.systems || [], 'power system');
  unique(s.races || [], 'race');
  unique(s.ladders || [], 'ladder');
  const rank = (id) => stack.findIndex((x) => x.id === id);
  const level = (id, what) => {
    if (rank(id) < 0) say(`${what} names "${id}", which is not a level of the stack`);
  };
  const tier = (id, what) => {
    if (!has(tiers, id)) say(`${what} names tier "${id}", which is not on the ladder`);
  };
  if (!tiers.length) say('the ladder has no tiers');
  for (const st of s.stages || []) if (!st.tiers?.length) say(`stage "${st.id}" has no tiers`);
  if ((s.layers || []).length !== 6) say('there must be 6 layers, Street to Multiverse');
  let lastBase = -1,
    lastStack = -1;
  (s.layers || []).forEach((l, i) => {
    level(l.stack, `layer ${i}`);
    tier(l.base, `layer ${i}`);
    const b = tiers.findIndex((t) => t.id === l.base);
    if (b >= 0 && b <= lastBase) say(`layer ${i}'s base tier must be above the layer below's`);
    if (b >= 0 && b + 2 >= tiers.length) say(`layer ${i}'s base tier leaves no room for +2`);
    if (rank(l.stack) >= 0 && rank(l.stack) <= lastStack)
      say(`layer ${i} must play a bigger level than the layer below`);
    lastBase = Math.max(lastBase, b);
    lastStack = Math.max(lastStack, rank(l.stack));
  });
  tier(s.hero?.tier, 'hero');
  if (!has(s.races || [], s.hero?.race)) say(`hero's race "${s.hero?.race}" is not a race`);
  const ladders = s.ladders || [];
  for (const p of s.systems || []) {
    level(p.from, `power system "${p.id}"`);
    level(p.ceiling, `power system "${p.id}"`);
    if (rank(p.from) > rank(p.ceiling)) say(`power system "${p.id}" starts above its ceiling`);
    if (!p.words?.length) say(`power system "${p.id}" has no words for faction names`);
    for (const m of p.marks || [])
      if (!has(ladders, m)) say(`power system "${p.id}" carries "${m}", which is not a ladder`);
    if (p.infinite !== undefined && !(p.infinite >= 0 && p.infinite <= 1))
      say(`power system "${p.id}": infinite must be a chance from 0 to 1`);
  }
  for (const r of s.races || []) {
    level(r.from, `race "${r.id}"`);
    level(r.upTo, `race "${r.id}"`);
    if (rank(r.from) > rank(r.upTo)) say(`race "${r.id}" starts above where it ends`);
    if (!(r.weight > 0)) say(`race "${r.id}" needs a weight above 0`);
  }
  for (const x of stack) {
    if (x.names !== undefined && (!Array.isArray(x.names) || !x.names.length))
      say(`stack level "${x.id}" has an empty names list`);
    if (x.called !== undefined && !String(x.called).includes('{name}'))
      say(`stack level "${x.id}": called needs {name}`);
  }
  for (const l of ladders) {
    if (!l.steps?.length) say(`ladder "${l.id}" has no steps`);
    if (l.from !== undefined) level(l.from, `ladder "${l.id}"`);
    if (l.race !== undefined && !has(s.races || [], l.race)) say(`ladder "${l.id}" names race "${l.race}"`);
  }
  (s.layers || []).forEach((l, L) => {
    const at = rank(l.stack);
    const systems = (s.systems || []).filter((p) => rank(p.from) <= at && at <= rank(p.ceiling));
    if (systems.length < 1) say(`no power system is trained on layer ${L} (${l.name})`);
    if (!(s.races || []).some((r) => rank(r.from) <= at && at <= rank(r.upTo)))
      say(`no race lives on layer ${L}`);
  });
  // Past the top layer every level of the stack is a layer of its own: it needs a base tier above the one below it,
  // a medium, a look and a name for its hidden realms.
  const top = rank(s.layers?.at(-1)?.stack);
  stack.forEach((x, r) => {
    if (r <= top) return;
    tier(x.base, `stack level "${x.id}"`);
    const b = tiers.findIndex((t) => t.id === x.base);
    if (b >= 0 && b <= lastBase) say(`stack level "${x.id}"'s base tier must be above the level below's`);
    if (b >= 0 && b + 2 >= tiers.length) say(`stack level "${x.id}"'s base tier leaves no room for +2`);
    lastBase = Math.max(lastBase, b);
    if (!x.medium) say(`stack level "${x.id}" has no medium`);
    if (!MOTIFS.includes(x.look?.motif))
      say(`stack level "${x.id}" has no known look.motif (${MOTIFS.join(', ')})`);
    if (!x.secret) say(`stack level "${x.id}" has no name for its secret realms`);
    if (!(s.systems || []).some((p) => rank(p.from) <= r && r <= rank(p.ceiling)))
      say(`no power system is trained at "${x.id}"`);
    if (!(s.races || []).some((q) => rank(q.from) <= r && r <= rank(q.upTo)))
      say(`no race lives at "${x.id}"`);
  });
  for (const x of stack) {
    for (const f of x.factions || []) {
      if (!f.name) say(`a faction at "${x.id}" has no name`);
      if (!has(s.systems || [], f.system))
        say(`faction "${f.name}" at "${x.id}" trains "${f.system}", which is not a system`);
    }
    for (const st of x.settings || []) {
      if (!st.id || !st.name) say(`a setting at "${x.id}" needs an id and a name`);
      for (const q of st.races || []) if (!has(s.races || [], q)) say(`setting "${st.id}" names race "${q}"`);
      for (const p of st.systems || [])
        if (!has(s.systems || [], p)) say(`setting "${st.id}" names system "${p}"`);
    }
  }
  if ((s.civilizations || []).length !== 6) say('there must be 6 civilization levels, Type 0 to Type V');
  for (const [code, id] of Object.entries(s.legacy || {})) tier(id, `legacy code ${code}`);
  for (const [old, id] of Object.entries(s.renamed || {})) {
    tier(id, `renamed "${old}"`);
    if (has(tiers, old)) say(`renamed "${old}" is still on the ladder`);
  }
  if (typeof s.home?.name !== 'string' || !s.home.name.trim()) say('the default world needs a name');
  return problems;
}

const problems = checkLore(SETTING);
if (problems.length) throw new Error(`lore/${SETTING.id}: ${problems.join('; ')}.`);

export const LORE = SETTING;

// --- the universe stack ---
export const STACK = SETTING.stack;
export const stackRank = (id) => STACK.findIndex((x) => x.id === id);
// G_Code's six zoom layers (0 Street … 5 Multiverse) and, above them, one for every level of the stack past the
// Cosmos (6 Reality … the Megaverses): every layer index L has a level of the stack, a name and a base tier.
export const TOP_LAYER = SETTING.layers.length - 1; // the Multiverse, the top of a zoom path
const PAST_TOP = STACK.slice(stackRank(SETTING.layers.at(-1).stack) + 1);
export const LAYER_RANK = [
  ...SETTING.layers.map((l) => stackRank(l.stack)),
  ...PAST_TOP.map((x) => stackRank(x.id)),
];
export const OUTER_TOP = LAYER_RANK.length - 1; // the Megaverses
export const isBeyondLayer = (L) => L > TOP_LAYER;
export const levelName = (rank) => STACK[rank]?.name ?? 'beyond';
// For a sentence: "the Wheel of Existence", but "THE Mountain" as it is.
export const levelPhrase = (rank) => {
  const name = levelName(rank);
  return name.startsWith('THE ') ? name : 'the ' + name;
};
// The level G_Code layer L plays, and the levels past the top layer (the frame round every multiverse).
export const layerLevel = (L) => STACK[LAYER_RANK[L]];
export const BEYOND = PAST_TOP;
// What sits at stack level `rank`: the novel's factions and kinds of realm (settings) there.
export const factionsAt = (rank) => STACK[rank]?.factions || [];
export const settingsAt = (rank) => STACK[rank]?.settings || [];

// --- tiers ---
// `t`, the index into TIERS, is what the game compares; ids are what saves keep.
export const TIERS = SETTING.stages.flatMap((stage) =>
  stage.tiers.map((t) => ({
    id: t.id,
    name: t.name,
    about: t.about || '',
    ch: t.ch ?? null,
    shown: t.shown !== false,
    stage: stage.id,
  })),
);
export const STAGES = SETTING.stages;
export const tierIndex = (id) => TIERS.findIndex((t) => t.id === id);
export const stageOf = (t) => STAGES.find((s) => s.id === TIERS[t].stage);
export const BASE_TIERS = [
  ...SETTING.layers.map((l) => tierIndex(l.base)),
  ...PAST_TOP.map((x) => tierIndex(x.base)),
];
export const HERO_TIER = tierIndex(SETTING.hero.tier);
export const LAYER_NAMES = [...SETTING.layers.map((l) => l.name), ...PAST_TOP.map((x) => x.name)];

// The tier a saved id stands for now: itself, what it was renamed to, or -1 if it is gone.
export function tierNow(id) {
  let at = tierIndex(id);
  for (let hops = 0, next = id; at < 0 && SETTING.renamed[next] && hops < 20; hops++) {
    next = SETTING.renamed[next];
    at = tierIndex(next);
  }
  return at;
}
// A tier of the old 30-step scale (saves v49 and older), by its code.
export const legacyTier = (code) => tierIndex(SETTING.legacy[code] ?? TIERS[0].id);

// --- power systems ---
export const POWER = SETTING.systems.map((p) => ({
  ...p,
  from: stackRank(p.from),
  ceiling: stackRank(p.ceiling),
  marks: p.marks || [],
  infinite: p.infinite || 0,
}));

// --- races and the smaller ladders ---
export const RACES = SETTING.races;
export const race = (id) => RACES.find((r) => r.id === id) || null;
export const racesAt = (rank) => RACES.filter((r) => stackRank(r.from) <= rank && rank <= stackRank(r.upTo));
export const LADDERS = SETTING.ladders.map((l) => ({ ...l, rollable: l.rollable !== false }));
export const ladder = (id) => LADDERS.find((l) => l.id === id) || null;
export const CONCEPTS = SETTING.concepts || [];
export const CIVILIZATIONS = SETTING.civilizations;
export const HOME_NAME = SETTING.home.name.trim();
