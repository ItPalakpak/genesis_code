// The novel's kinds of realm (lore.js `settings`: a Demon World, a Realm of Hell, the Dark Universe…) and its powers
// as factions. About one realm in five of a level with settings is one of them; it favours the setting's races
// (lineage.js) and has a faction that trains the setting's system. Rolled from the realm's seed on streams of their own
// (`setting`, `nf`), so everything else in a realm stays as it was.
import { hs, rng, cap, SYL } from './world.js';
import { LAYER_RANK, settingsAt, factionsAt } from './lore.js';

const SETTING_CHANCE = 0.22;
const NOVEL_FACTION_CHANCE = 0.35;

export function settingOf(L, key) {
  const list = settingsAt(LAYER_RANK[L]);
  if (!list.length || (hs(key + ':setting') % 1000) / 1000 >= SETTING_CHANCE) return null;
  return list[hs(key + ':settingpick') % list.length];
}

const rootName = (r) => {
  let s = '';
  for (let i = 0; i < 2 + (r() < 0.4); i++) s += SYL[Math.floor(r() * SYL.length)];
  return cap(s);
};

// Changes `fac` (factionsFor's three) where the novel has something to say: the first may be a branch of one of the
// novel's powers at this level ("Celestials of Karithu"), the second trains the realm's setting's system.
// `trains(id)` = whether a system can be trained on this layer; `nameFor(r, ps)` names a faction of system ps.
export function novelFactions(fac, L, key, trains, nameFor) {
  const r = rng(hs(key + 'nf'));
  const powers = factionsAt(LAYER_RANK[L]).filter((f) => trains(f.system));
  if (powers.length && r() < NOVEL_FACTION_CHANCE) {
    const power = powers[Math.floor(r() * powers.length)];
    let n;
    do n = `${power.name} of ${rootName(r)}`;
    while (fac.some((f, i) => i && f.n === n));
    Object.assign(fac[0], { n, ps: power.system, novel: power.name });
  }
  const system = settingOf(L, key)?.systems?.find(trains);
  if (system && fac[1].ps !== system) {
    let n;
    do n = nameFor(r, system);
    while (fac.some((f, i) => i !== 1 && f.n === n));
    Object.assign(fac[1], { n, ps: system });
  }
  return fac;
}
