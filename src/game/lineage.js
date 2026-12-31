// A generated character's share of the novel (lore.js): race, the steps of the smaller ladders their power system
// carries (bloodline grade, Halo, Edict…), and, rarely, Infinite Mana. Rolled from its own seeded stream (`lr`),
// so names, places, stats and factions stay as they were; nothing of it is saved, it is rolled again on load.
import { hs, rng } from './world.js';
import { POWER, LADDERS, LAYER_RANK, racesAt, stackRank, BASE_TIERS } from './lore.js';
import { settingOf } from './settings.js';

const pickWeighted = (r, list) => {
  let roll = r() * list.reduce((sum, x) => sum + x.weight, 0);
  for (const x of list) if ((roll -= x.weight) < 0) return x;
  return list.at(-1);
};

// Lower steps are common; someone above their layer's base tier climbs a little further.
const stepOf = (r, steps, above) => Math.min(steps - 1, Math.floor(Math.pow(r(), 2.4 - 0.4 * above) * steps));

// The ladders someone of `race` training `ps` carries at stack level `rank`.
export function laddersFor(ps, raceId, rank) {
  const system = POWER.find((p) => p.id === ps);
  return LADDERS.filter(
    (l) =>
      l.rollable &&
      ((system?.marks.includes(l.id) ?? false) ||
        (l.race !== undefined && l.race === raceId) ||
        (l.from !== undefined && stackRank(l.from) <= rank)),
  );
}

// Sets `race`, `marks` ({ ladder id: step index }) and `infinite` on each of `npcs` (a view's, layer L, seed `key`).
export function dressLineage(npcs, L, key) {
  const r = rng(hs(key + 'lr'));
  const rank = LAYER_RANK[L];
  // a setting (a Demon World…) makes its own races far more common
  const favoured = new Set(settingOf(L, key)?.races || []);
  const races = racesAt(rank).map((x) => (favoured.has(x.id) ? { ...x, weight: x.weight * 8 } : x));
  for (const npc of npcs) {
    const raceId = pickWeighted(r, races).id;
    const above = Math.max(0, Math.min(2, (npc.t ?? BASE_TIERS[L]) - BASE_TIERS[L]));
    const marks = {};
    for (const l of laddersFor(npc.ps, raceId, rank)) marks[l.id] = stepOf(r, l.steps.length, above);
    const chance = POWER.find((p) => p.id === npc.ps)?.infinite ?? 0;
    Object.assign(npc, { race: raceId, marks, infinite: r() < chance });
  }
  return npcs;
}

// The words a dossier shows for someone's marks, e.g. ['Bloodline: Rare', 'Ascendancy Halo: Blue'].
export const markLines = (marks = {}) =>
  Object.entries(marks).flatMap(([id, step]) => {
    const l = LADDERS.find((x) => x.id === id);
    return l && l.steps[step] ? [`${l.name}: ${l.steps[step]}`] : [];
  });
