// The wheel zooms through the layers: pushed on past the nearest or furthest view, it enters the thing under the
// pointer or leaves the realm. Passing through is not a visit: the story hears of a realm once the player rests there.
import { state } from '../game/state.js';
import { glideIn, glideOut, arrive } from '../game/actions.js';
import { wheelPush } from '../game/zoom.js';
import { eachNeighbour } from '../game/realms.js';
import { act } from './input.js';
import { report } from './story.js';
import { later } from './dom.js';

const REST_MS = 2000; // in a realm this long without scrolling = arrived
const NOTE_MS = 4000; // a refusal is told at most this often, or a long scroll fills the log
const HAND_PX = 12; // a pointer that moves less than this is still on the same thing
const LINE_PX = 33; // some mice count in lines or pages, not pixels
const PAGE_PX = 300;

export const wheelPixels = (e) => e.deltaY * [1, LINE_PX, PAGE_PX][e.deltaMode];

export function bindWheel(map, scene) {
  const push = wheelPush();
  let passing = null; // the view reached by wheel that the story has not heard of yet
  let resting;
  let toldAt = -Infinity;
  let aim = null; // what an inward scroll is closing in on: { tile, x, y } with the pointer's place

  function note(text) {
    if (!text || performance.now() - toldAt < NOTE_MS) return;
    toldAt = performance.now();
    report(text);
  }

  function rest() {
    clearTimeout(resting);
    if (passing) resting = setTimeout(settle, REST_MS);
  }

  function settle() {
    if (passing !== state.view) return (passing = null); // gone on by key or link, which told its own arrival
    if (!scene.wheelLimits()) return rest(); // still flying in
    passing = null;
    act(arrive)();
  }

  // On the way down to a street, makes the streets round it one by one in spare moments (realms.js keeps them), so
  // there is less left to build on arrival.
  function readyStreets(target) {
    const path = state.path.concat(target.tile);
    const rings = [1, 2].map((ring) => eachNeighbour(state, state.root, path, ring));
    const next = () => {
      if (aim !== target || !rings.length) return;
      if (rings[0].next().done) rings.shift();
      later(next);
    };
    later(next);
  }

  // Held while the pointer stays put, so a planet on its orbit is not lost half way.
  function aimAt(e) {
    if (!aim?.tile || Math.hypot(e.clientX - aim.x, e.clientY - aim.y) > HAND_PX) {
      aim = { tile: scene.thingAt(e), x: e.clientX, y: e.clientY };
      if (aim.tile && state.view.L === 1) readyStreets(aim);
    }
    return aim.tile;
  }

  function cross(way, tile) {
    const before = state.view;
    if (way === 'out') note(glideOut());
    else {
      note(tile ? glideIn(tile) : 'Nothing to enter there. Point at something and scroll on.');
    }
    if (state.view === before) return;
    aim = null;
    state.hover = null; // the pointer is over the next layer now
    passing = state.view;
    act(() => null)(); // redraw the panels
  }

  map.addEventListener(
    'wheel',
    (e) => {
      rest();
      const at = scene.wheelLimits();
      if (!at) return push.reset();
      const travel = wheelPixels(e);
      if (travel >= 0 || state.view.L === 0) aim = null;
      const tile = travel < 0 && state.view.L > 0 ? aimAt(e) : null;
      if (tile) {
        e.preventDefault();
        e.stopImmediatePropagation(); // instead of the controls' own zoom
        scene.zoomOnto(tile, -travel);
      }
      if (travel < 0 && state.view.L === 0) return; // nothing lies below a street
      const way = push.add(travel, at, performance.now());
      if (way) cross(way, tile);
    },
    { capture: true, passive: false }, // before the controls
  );
}
