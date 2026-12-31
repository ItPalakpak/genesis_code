// Moving round the 3D view the way Google Earth does, as plain numbers (the camera itself is ui/three/earthControls.js):
// - mouse: drag pans (grabs the ground, or turns a globe under the pointer); Shift, Ctrl or ⌘ + drag, or the middle
//   button, tilts and turns round the middle of the view; right-drag zooms (up = in), toward where it was pressed
// - fingers: one drags the ground; two pinch to zoom, turn round each other to turn the view, slide up or down to tilt
// - keys: arrows pan (the eye, as before), Shift + arrows turn and tilt, Page Up / Page Down and + / − zoom, N faces
//   north, R faces north and looks straight down, O switches between straight down (2D) and tilted (3D), Space stops
//   the view turning, ? lists all this in the story
// - a drag let go while still moving glides on and slows, as on Google Earth

// What a press of a mouse button does.
export function gestureFor({ button, shiftKey, ctrlKey, metaKey }) {
  if (button === 0) return shiftKey || ctrlKey || metaKey ? 'orbit' : 'pan';
  if (button === 1) return 'orbit';
  if (button === 2) return 'zoom';
  return null;
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); // into −π…π

// Two fingers, from where they were (a0, b0: { x, y } on screen) to where they are (a1, b1): `scale` < 1 when they
// spread (the camera goes nearer), `twist` the turn of the line between them (radians, clockwise on screen
// positive), `rise` how far their middle went down the screen (px, up is negative) and `middle` where it is now.
export function twoFingers(a0, b0, a1, b1) {
  const before = Math.hypot(b0.x - a0.x, b0.y - a0.y);
  const now = Math.hypot(b1.x - a1.x, b1.y - a1.y);
  const turn0 = Math.atan2(b0.y - a0.y, b0.x - a0.x);
  const turn1 = Math.atan2(b1.y - a1.y, b1.x - a1.x);
  return {
    scale: before > 0 && now > 0 ? before / now : 1,
    twist: wrap(turn1 - turn0),
    rise: (a1.y + b1.y - a0.y - b0.y) / 2,
    middle: { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 },
  };
}

// How a drag turns the view: a whole screen height across is one full turn (the old controls' pace).
export const turnFor = (px, height) => (-2 * Math.PI * px) / height;
// …and tilts it: dragging up lowers the camera toward the horizon, down raises it to look straight down.
export const tiltFor = (px, height) => (-2 * Math.PI * px) / height;

const ZOOM_PX = 160; // pixels of right-drag for the camera to come e (2.7) times nearer
// Right-drag: how much nearer the camera comes (< 1 nearer, > 1 further).
export const zoomForDrag = (px) => Math.exp(px / ZOOM_PX);

export const KEY_ZOOM = 0.6; // one press of a zoom key: the camera comes this share of the way
export const CLICK_ZOOM = 0.4; // a double-click: the camera ends this share as far from what it pointed at
export const KEY_TURN = Math.PI / 18; // 10° a press of Shift + ← / →
export const KEY_TILT = Math.PI / 36; // 5° a press of Shift + ↑ / ↓
export const TILTED = Math.PI / 3.2; // the tilt O goes back to when there was none yet (about 56° off straight down)
export const FLAT = 0.02; // radians: this close to straight down counts as the 2D view

// How far the camera may be, given what a zoom by `k` would make of `distance`: kept inside [near, far].
export const clampZoom = (k, distance, [near, far]) => Math.min(far, Math.max(near, distance * k)) / distance;

// O: from tilted to straight down, or back to the last tilt (never past what the layer allows).
export function flatOrTilted(phi, lastTilt, maxPolar) {
  if (phi > FLAT * 2) return { to: 0, keep: phi };
  return { to: Math.min(lastTilt ?? TILTED, maxPolar), keep: lastTilt };
}

// The short way round from one heading to another (radians).
export const shortTurn = (from, to) => from + wrap(to - from);

// The keyboard's part: what a key does to the 3D view, or null when it is not one of these (plain arrows pan the
// eye, as they always did).
export function earthKey({ key, shiftKey, ctrlKey, metaKey, altKey }) {
  if (ctrlKey || metaKey || altKey) return null; // Ctrl + − / + / 0 are the browser's zoom
  const k = key.length === 1 ? key.toLowerCase() : key;
  if (shiftKey) {
    const shifted = {
      ArrowLeft: { turn: -1 },
      ArrowRight: { turn: 1 },
      ArrowUp: { tilt: 1 },
      ArrowDown: { tilt: -1 },
    }[key];
    if (shifted) return shifted;
  }
  const plain = {
    PageUp: { zoom: 1 },
    PageDown: { zoom: -1 },
    '+': { zoom: 1 },
    '=': { zoom: 1 },
    '-': { zoom: -1 },
    _: { zoom: -1 },
    n: { north: true },
    r: { reset: true },
    o: { flat: true },
    ' ': { stop: true },
    '?': { help: true },
  }[k];
  return plain ?? null;
}

// The keys' and buttons' moves arrive whole but play out smoothly: this share of what is left each frame.
export const easeShare = (dt, time = 0.09) => 1 - Math.exp(-dt / time);

const HALF_LIFE = 0.28; // seconds for a glide to lose half its speed
const STILL_MS = 60; // a pointer held still this long before letting go does not glide
const SAMPLE_MS = 90; // the speed at letting go: from the moves in this last stretch
// Speed at the end of a drag from its last moves `samples` ([{ t (ms), v: number[] }], v = what each move did), in
// what the moves are per second; null when there is nothing to glide.
export function releaseSpeed(samples, now) {
  const last = samples.at(-1);
  if (!last || now - last.t > STILL_MS) return null;
  const recent = samples.filter((s) => now - s.t <= SAMPLE_MS);
  const span = Math.max(16, now - recent[0].t + 16) / 1000; // the first move took about a frame itself
  const sum = recent.reduce(
    (a, s) => a.map((x, i) => x + s.v[i]),
    recent[0].v.map(() => 0),
  );
  return sum.map((x) => x / span);
}
// A glide slowing down over `dt` seconds.
export const slowDown = (speed, dt) => speed.map((x) => x * 0.5 ** (dt / HALF_LIFE));
export const isStopped = (speed, least) => speed.every((x) => Math.abs(x) < least);

export const CONTROLS_HELP =
  'Moving round the view (as on Google Earth): drag to pan, Shift or Ctrl + drag (or the middle button) to tilt ' +
  'and turn, right-drag or the wheel to zoom; with fingers drag, pinch, turn two round each other or slide two up and ' +
  'down. Keys: arrows pan, Shift + arrows turn and tilt, Page Up / Page Down or + / − zoom, N faces north, R north ' +
  'and straight down, O 2D / 3D, Space stops it turning. Double-click zooms in on a place and, close up, goes in; ' +
  'right double-click zooms out. Z / X still go a layer in or out at once.';
