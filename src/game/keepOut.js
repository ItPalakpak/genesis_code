// Ground that stadiums, arenas, race tracks and roadside stops (venues.js, roadside.js) keep off, which world.js cannot know of:
// airports, sea ports and their port highways. ports.js hands it in (useKeepOut), as it does world.js its routes, so neither of
// those has to ask airports or ports. No imports, so it is ready whatever loads first.
let test = () => false;
let version = 0;
export function useKeepOut(fn) {
  test = fn;
  version++;
}
// Whether rectangle { gx, gy, w, h } (planet-wide tiles of `base`'s window) is kept out.
export const isKeptOut = (base, rect) => test(base, rect);
// Bumped whenever the test changes, so what was planned before it can be planned again.
export const keepOutVersion = () => version;
