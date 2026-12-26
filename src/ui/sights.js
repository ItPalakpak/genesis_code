// The sky island viewer (I next, Shift+I previous, Esc or the Islands button back to the street): the 3D camera
// flies to each floating island in turn. Keys only leave a request here; the 3D scene (loaded later) takes it on its
// next frame and reports what it shows, so this file never pulls in Three.js.
let request = null;
let showing = false;
let names = []; // the islands in the current street's sky
const listeners = [];

export const sightShown = () => showing;
export const askSight = (step) => (request = step); // +1 next, -1 previous, 0 back to the street
export const askSightAt = (index) => (request = { index }); // one island, picked in search
export const sightNames = () => names;
export const setSights = (sights) => (names = sights.map((s) => s.label)); // called by the scene for each layer
export function takeSightRequest() {
  const step = request;
  request = null;
  return step;
}
// Called by the scene: `label` is the island on screen (null = back on the street); `note` goes to the log.
export function showSight(label, note) {
  showing = Boolean(label);
  for (const fn of listeners) fn(label, note);
}
export const onSight = (fn) => listeners.push(fn);
