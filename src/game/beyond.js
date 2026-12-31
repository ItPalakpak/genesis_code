// The universe stack past the top layer: every multiverse G_Code builds is a Cosmos in the novel's stack (lore.js),
// and sits inside a Reality, a Dimension, a Haven … up to THE Mountain and the Megaverses, layers of their own that
// you zoom out into (beyondMap.js). Each multiverse's stack has a name: the default world's is the setting's own
// (Osmontian), any other's is rolled from its key.
import { BEYOND, STACK, LAYER_RANK } from './lore.js';
import { planetSize } from './world.js';
import { settingOf } from './settings.js';
import { stackName, beyondRoot } from './beyondMap.js';
import { frameOf, realmName } from './realms.js';

// Each multiverse's stack is named by beyondMap.js (stackName, homeLevelName): one place for the names.
export { stackName };

// The levels round multiverse `root`, smallest first: { id, kind, name, about, places, powers }, named as their
// own layers are (realmName: the player's names too). `world` = state.
export function beyondFrame(world, root) {
  const { stack, steps } = frameOf(world, root);
  return BEYOND.map((level, k) => ({
    id: level.id,
    kind: level.name,
    name: realmName(world, beyondRoot(stack), steps.slice(0, BEYOND.length - 1 - k)),
    about: level.about,
    places: level.places || [],
    powers: level.powers || [],
  }));
}

// What the novel calls the realm of layer L (a Planet is a World, a Multiverse a Cosmos), and the levels of the
// stack between it and the layer above (shown in the lore, not built): e.g. a Galaxy's Galactic Filaments.
export const novelLevel = (L) => STACK[LAYER_RANK[L]];
export const levelsAbove = (L) =>
  L + 1 < LAYER_RANK.length ? STACK.slice(LAYER_RANK[L] + 1, LAYER_RANK[L + 1]) : [];

// What the novel calls the realm with seed `key` on layer L, in a few words: "a Middle World, a Demon World".
export function novelKind(L, key) {
  const level = novelLevel(L);
  const size = L === 1 ? level.sizes?.[planetSize(key)] : null;
  const setting = settingOf(L, key);
  return [`a ${size || level.name}`, ...(setting ? [`a ${setting.name}`] : [])].join(', ');
}
