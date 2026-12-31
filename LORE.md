# The novel G_Code follows

G_Code's power tiers, power systems, universe stack, races, smaller ladders and civilization names come from the
webnovel *Infinite Mana In The Apocalypse* (followed up to chapter 6189, where the book stops mid-arc). All of it is in
one file: `src/game/lore/infiniteMana.js`. The rest of the game reads it through `src/game/lore.js`.

## When the novel adds something

1. Open `src/game/lore/infiniteMana.js`.
2. Add or change the entry (each section of the file says what its fields mean):
   - a new tier: add it to its stage's `tiers`, in order, with a new `id`
   - a new realm above the others: add it to `stack`, in order
   - a new power system, race or smaller ladder: add it to `systems`, `races` or `ladders`
3. Set `upTo` to the last chapter you followed.
4. Run the checks:

```powershell
cd $HOME\dev\g_code; npm test -- lore
```

`lore.test.js` names every mistake (an id used twice, a link to a tier or level that isn't there, bases that don't
rise). When it passes, run `npm test` once more for the whole game.

## The levels past the Multiverse

Each of the 19 levels above the Cosmos in `stack` has a `look`: `motif` (how it is drawn, one of the list in
`lore.js`), two `hue`s for its realms, a `sky` and a `medium` colour; `medium` is also the name of what lies between
its realms, `secret` the name of its hidden realm, `anomalies` what can't be entered. A new level above the others
only needs these; give it a motif that is already drawn.

## Rules that keep saves working

- Never rename an `id`; change `name` and `about` freely.
- To take a tier out, delete it and add `'its-id': 'the-id-that-replaces-it'` to `renamed`.
- Saves keep tiers by id, so adding tiers anywhere on the ladder never changes anyone's level.

## Where it shows

- Dossier: tier with its stage, race, bloodline grade, Halo, Edict and the other ladders a character's system carries.
- Realm tab: what the novel calls the realm (a Planet is a World, a Multiverse a Cosmos) and "Beyond this
  multiverse", the levels round it up to the Megaverses.
- World tab: the whole setting as lists.
- Zooming out of a multiverse (X): the levels of the stack, each a map of its own, up to the Megaverses.
