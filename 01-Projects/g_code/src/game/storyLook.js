// Builds the narrator's view of the game: characters by id and places by realm key (see narrator.js `look`).
import { tierLabel, LAYERS, BASE } from './world.js';
import { parseKey, TOP } from './realms.js';

export function makeLook(world, hero) {
  const findChar = (id) => {
    if (id === 'hero') return { c: hero, view: world.view };
    const view = world.views[id.slice(0, id.lastIndexOf('#'))];
    const c = view?.npcs.find((n) => n.id === id);
    return c ? { c, view } : null;
  };
  return {
    char(id) {
      const found = id && findChar(id);
      if (!found) return null;
      const { c, view } = found;
      const faction = c.hero ? 'Wanderer' : c.f < 0 ? 'Independent' : view.fac[c.f].n;
      const motto = c.f >= 0 && !c.hero ? view.fac[c.f].m : '';
      return {
        name: c.name,
        trait: c.trait,
        goal: c.goal,
        faction,
        motto,
        tier: tierLabel(c.t),
        hero: Boolean(c.hero),
      };
    },
    place(beat) {
      const view = world.views[beat.place];
      if (!view) return null;
      const layer = TOP - parseKey(beat.place).path.length;
      const d = hero.t - BASE[layer];
      return {
        name: view.name,
        layer,
        layerName: LAYERS[layer],
        factions: view.fac.map((f) => f.n),
        scale: d < -1 ? 'tiny' : d > 3 ? 'towers' : 'fits',
      };
    },
  };
}
