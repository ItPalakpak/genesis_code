// Everything afloat at the ports: the ships on the berths' timetable (game/berths.js) and the tugs that serve them
// (game/tugs.js), in the port's frame or the planet's, and what each vessel looks like. Berths take turns between
// kinds: container ships and barges at the container berth, tankers and tank barges at the tanker berth, cruise ships
// and ferries at the terminal. Units: tiles along the quay (a) and out from it (d), blocks up; 1 tile = 3 m. No DOM.
import { hs } from './world.js';
import { planetPorts, portLayout, fromPort } from './ports.js';
import { SHIPS, vesselAt } from './berths.js';
import { tugsAt } from './tugs.js';

export const HULLS = ['#1a2a4a', '#8a2a24', '#2a5a3a', '#3a3f48', '#c9a030'];
const TUG_HULL = '#d23a2a';

// The ships of port p at time t, without the tugs: [{ ...vesselAt, hull }].
export const portShips = (p, base, t) =>
  portLayout(p).berths.flatMap((_, i) => {
    const v = vesselAt(p, i, t);
    return v ? [{ ...v, hull: HULLS[hs(`${base}#port${p.id}:${i}:${v.turn}`) % HULLS.length] }] : [];
  });
// Every vessel at port p at time t: [{ kind, a, d, heading, hull, phase, berth? }] in the port's frame. Phases of a
// ship: berths.js vesselAt; of a tug: tugs.js tugsAt.
export const portTraffic = (p, base, t) => [
  ...portShips(p, base, t),
  ...tugsAt(p, t).map((v) => ({ kind: 'tug', hull: TUG_HULL, ...v })),
];

// A thing in port p's frame ({ a, d, heading }) placed on the planet: { ...it, gx, gy, mapHeading, port }.
export function onPlanet(p, v) {
  const at = fromPort(p, v.a, v.d);
  const ahead = fromPort(p, v.a + Math.cos(v.heading), v.d + Math.sin(v.heading));
  return { ...v, gx: at.gx, gy: at.gy, mapHeading: Math.atan2(ahead.gy - at.gy, ahead.gx - at.gx), port: p };
}
// Vessels of every port of a planet, in planet-wide tiles.
export const planetShips = (base, t, ports = planetPorts(base)) =>
  ports.flatMap((p) => portTraffic(p, base, t).map((v) => onPlanet(p, v)));

// A vessel as boxes in its own frame: x toward the bow, y up from the waterline, z to starboard, each
// { x, y, z, l, h, w, c } (centre; c a colour, or 'hull' for the vessel's own hull colour; `shape`: its rounded form, three/smoothVehicles.js).
const WHITE = '#f2f2ee',
  DECK = '#8a8a90',
  DARK = '#2a3644',
  RED = '#c0392b',
  PIPE = '#9aa3ab';
export const BOXES = ['#c0392b', '#2e6fb5', '#2f8a4c', '#e8b030', '#7a4a9a', '#d9822b', '#8a8a90', '#1a2a4a'];
export const TIER = 0.87; // a container's height with its fittings, blocks
// A container ship's bays from stern to bow: where along it, and how many tiers stay aboard. On the `worked` ones a
// further tier is loaded and unloaded box by box (portWork.js).
export const BAYS = [1, 2, 1, 3, 1, 1, 1, 3, 1].map((tiers, i) => ({
  x: -14.4 + i * 3.6,
  tiers,
  worked: i === 2 || i === 4 || i === 6,
}));
const PUSHER = 6; // tiles of a pushed barge's length that are its pusher
export const HOLD = { x: 0.25, l: 19.5, w: 3.6 }; // a barge's hold: its middle and size
// A deck's pipe run (its middle x, length l) and, amidships, the manifold the loading arms couple to (w across).
const pipework = (Hh, x, l, w) => [
  { x, y: Hh + 0.3, z: 0, l, h: 0.25, w: 0.3, c: PIPE },
  { x: 0, y: Hh + 0.6, z: 0, l: 5, h: 0.9, w, c: PIPE },
];
export function shipParts(kind) {
  const { len: L, beam: B, hull: Hh, draft: Dr, decks = 0 } = SHIPS[kind];
  const hullH = Hh + Dr;
  const isPushed = kind === 'barge' || kind === 'tankbarge';
  const aft = isPushed ? PUSHER : 0; // a barge's own hull ends where its pusher begins
  const mid = -L * 0.06 + aft / 2;
  const parts = [
    { x: mid, y: (Hh - Dr) / 2, z: 0, l: L * 0.88 - aft, h: hullH, w: B, c: 'hull', shape: 'hull' }, // the hull
    {
      x: L * 0.44,
      y: (Hh - Dr) / 2 + 0.1,
      z: 0,
      l: L * 0.12,
      h: hullH - 0.2,
      w: B * 0.62,
      c: 'hull',
      shape: 'none',
    }, // the bow
    { x: mid, y: Hh, z: 0, l: L * 0.86 - aft, h: 0.08, w: B * 0.96, c: DECK, shape: 'deck' }, // the deck
    { x: mid, y: 0.05, z: 0, l: L * 0.88 - aft, h: 0.12, w: B * 1.01, c: RED, shape: 'belt' }, // boot-top at the waterline
  ];
  const bridge = (x, l, h, w = B * 0.9) => {
    parts.push({ x, y: Hh + h / 2, z: 0, l, h, w, c: WHITE });
    parts.push({ x: x + l * 0.3, y: Hh + h - 0.4, z: 0, l: l * 0.4, h: 0.25, w: w * 1.02, c: DARK }); // its windows
  };
  if (kind === 'container') {
    bridge(-L * 0.4, L * 0.1, 4);
    parts.push({ x: -L * 0.46, y: Hh + 2.6, z: 0, l: L * 0.04, h: 1.6, w: B * 0.3, c: RED }); // funnel
    BAYS.forEach(({ x, tiers }, bay) => {
      parts.push({
        x,
        y: Hh + (tiers * TIER) / 2 + 0.05,
        z: 0,
        l: L * 0.07,
        h: tiers * TIER,
        w: B * 0.85,
        c: BOXES[(bay * 3) % BOXES.length],
        shape: 'containers',
      });
    });
  } else if (kind === 'tanker') {
    parts.push(...pipework(Hh, L * 0.05, L * 0.7, B * 0.7));
    bridge(-L * 0.4, L * 0.1, 3.4);
    parts.push({ x: -L * 0.46, y: Hh + 2.2, z: 0, l: L * 0.04, h: 1.4, w: B * 0.3, c: DARK }); // funnel
  } else if (kind === 'cruise' || kind === 'ferry') {
    for (let i = 0; i < decks; i++) {
      const l = L * (0.78 - i * 0.07),
        w = B * (0.95 - i * 0.05);
      parts.push({ x: -L * 0.06 - i * L * 0.02, y: Hh + i + 0.5, z: 0, l, h: 1, w, c: WHITE });
      parts.push({
        x: -L * 0.06 - i * L * 0.02,
        y: Hh + i + 0.55,
        z: 0,
        l: l * 1.002,
        h: 0.3,
        w: w * 1.01,
        c: DARK,
      }); // windows
    }
    parts.push({
      x: -L * 0.25,
      y: Hh + decks + 0.8,
      z: 0,
      l: L * 0.06,
      h: 1.6,
      w: B * 0.35,
      c: kind === 'cruise' ? RED : '#2e6fb5',
    });
    if (kind === 'cruise')
      for (const side of [-1, 1])
        parts.push({
          x: L * 0.0,
          y: Hh + 1.6,
          z: side * (B * 0.5 + 0.1),
          l: L * 0.5,
          h: 0.5,
          w: 0.2,
          c: '#e8b030',
        }); // lifeboats
  } else if (isPushed) {
    // an open hold's coaming (its cargo is portWork.js's, as it is worked), or a tank barge's pipes
    if (kind === 'barge')
      parts.push({ x: HOLD.x, y: Hh + 0.12, z: 0, l: HOLD.l + 0.4, h: 0.24, w: HOLD.w + 0.4, c: DARK });
    else parts.push(...pipework(Hh, HOLD.x, HOLD.l, HOLD.w));
    // the pusher, nosed up to the barge's stern, with a tall wheelhouse to see over the load
    parts.push({
      x: -L / 2 + PUSHER / 2,
      y: (Hh - Dr) / 2 + 0.15,
      z: 0,
      l: PUSHER,
      h: hullH,
      w: B * 0.85,
      c: '#2a2d33',
    });
    parts.push({ x: -L / 2 + 2.4, y: Hh + 1.35, z: 0, l: 2, h: 2.4, w: B * 0.5, c: WHITE });
    parts.push({ x: -L / 2 + 2.8, y: Hh + 2.25, z: 0, l: 0.8, h: 0.3, w: B * 0.52, c: DARK });
  } else if (kind === 'tug') {
    bridge(L * 0.05, L * 0.3, 1.3, B * 0.6);
    parts.push({ x: 0, y: Hh * 0.6, z: 0, l: L, h: 0.4, w: B * 1.06, c: '#16181c', shape: 'fender' }); // the rubber fender
  }
  return parts;
}
export const SHIP_KINDS = Object.keys(SHIPS);
