// How the player's own character moves its body (Rex, 2027-01-01): a pose for every move, as joint angles for the
// lifelike body (body.js). ui/three/avatar.js eases from one pose to the next, so a walk turns smoothly into a run,
// a jump into a landing. Plain numbers: tests check them.
//
// A pose: { pitch (the whole body forward, round the hips: flying, swimming), lean (the back forward), twist (the chest
// round), side (a sway), head (a nod down), turn (the head round), lift (up off the ground, a share of the height),
// armL/armR [forward, out, elbow], legL/legR [forward, out, knee, ankle (toes up)], grounded (the feet stay on the
// ground: body.js plantedHip sets the hips' height) }. Angles in radians.

const TAU = 2 * Math.PI;

export const NEUTRAL = Object.freeze({
  pitch: 0,
  lean: 0,
  twist: 0,
  side: 0,
  head: 0,
  turn: 0,
  lift: 0,
  armL: [0, 0.08, 0.12],
  armR: [0, 0.08, 0.12],
  legL: [0, 0.03, 0.04, 0],
  legR: [0, 0.03, 0.04, 0],
  grounded: true,
});
const pose = (o) => ({ ...NEUTRAL, ...o });

// Strides (two steps) in heights, for each gait: the phase moves on by the ground covered, so the feet never slide.
export const STRIDE = { walk: 0.85, run: 1.9, sprint: 2.5 };
// How each gait swings: legs forward and back, the knee of the leg coming through and of the leg on the ground, the
// arms, the elbows, the lean into it and the chest's twist.
const GAITS = {
  walk: { legs: 0.42, swing: 1.05, stance: 0.08, arms: 0.32, elbow: 0.25, lean: 0.04, twist: 0.07 },
  run: { legs: 0.72, swing: 1.75, stance: 0.35, arms: 0.75, elbow: 1.45, lean: 0.17, twist: 0.12 },
  sprint: { legs: 0.95, swing: 2.1, stance: 0.42, arms: 1.0, elbow: 1.55, lean: 0.32, twist: 0.15 },
};

// A gait at `phase` (0…1 a stride).
export function gaitPose(gait, phase) {
  const g = GAITS[gait] ?? GAITS.walk;
  const leg = (p) => {
    const [s, c] = [Math.sin(TAU * p), Math.cos(TAU * p)];
    const knee = g.stance + g.swing * Math.max(0, c) ** 1.5; // bent as it comes through, nearly straight under the body
    return [g.legs * s, 0.03, knee, 0.25 * Math.max(0, c)];
  };
  const s = Math.sin(TAU * phase);
  return pose({
    lean: g.lean,
    twist: g.twist * s,
    head: -g.lean * 0.6, // eyes ahead
    armL: [-g.arms * s, 0.1, g.elbow],
    armR: [g.arms * s, 0.1, g.elbow],
    legL: leg(phase),
    legR: leg(phase + 0.5),
  });
}

// Standing: breathing, the weight shifting from foot to foot.
export function idlePose(t) {
  const breath = Math.sin((TAU * t) / 4);
  const shift = Math.sin(t * 0.6);
  return pose({
    lean: 0.01 * breath,
    side: 0.035 * shift,
    head: -0.02 * breath,
    armL: [0.02 * breath, 0.09, 0.14],
    armR: [0.02 * breath, 0.09, 0.14],
    legL: [0, 0.03 + 0.02 * shift, 0.04 + 0.06 * Math.max(0, shift), 0],
    legR: [0, 0.03 - 0.02 * shift, 0.04 + 0.06 * Math.max(0, -shift), 0],
  });
}

// After a while standing still, now and then: looking round, a stretch, a look at the watch, a tap of the foot.
export const IDLE_AFTER = 7; // seconds standing before the first
const IDLE_EVERY = 9; // seconds from one to the next
const IDLE_LONG = 3.5; // seconds each lasts
export const IDLE_MOVES = ['look', 'stretch', 'watch', 'tap'];
export function idleMove(still) {
  if (still < IDLE_AFTER) return { name: 'idle', t: still };
  const since = still - IDLE_AFTER;
  const n = Math.floor(since / IDLE_EVERY);
  const t = since - n * IDLE_EVERY;
  return t < IDLE_LONG ? { name: IDLE_MOVES[n % IDLE_MOVES.length], t } : { name: 'idle', t: still };
}

const rise = (t, time) => Math.max(0, Math.min(1, t / time)); // 0…1 over `time` seconds
const arc = (t, long, ease = 0.4) => Math.min(rise(t, ease), rise(long - t, ease), 1); // up, hold, down again

// The player's emotes, keys 1 to 6. `long`: seconds (none: until the player moves).
export const EMOTES = [
  { name: 'wave', label: 'Wave', long: 2.6 },
  { name: 'dance', label: 'Dance' },
  { name: 'cheer', label: 'Cheer', long: 2.2 },
  { name: 'bow', label: 'Bow', long: 2.4 },
  { name: 'sit', label: 'Sit' },
  { name: 'clap', label: 'Clap', long: 3 },
];
export const emoteOf = (name) => EMOTES.find((e) => e.name === name) ?? null;
export const emoteDone = (name, t) => {
  const e = emoteOf(name);
  return !e || (e.long !== undefined && t >= e.long);
};

const SHORT = {
  look: (t) => ({ ...idlePose(t), turn: 0.75 * Math.sin((TAU * t) / IDLE_LONG) }),
  stretch: (t) => {
    const k = arc(t, IDLE_LONG, 0.7);
    return pose({ lean: -0.12 * k, head: -0.3 * k, armL: [0.3 * k, 0.08 + 2.6 * k, 0.2], armR: [0.3 * k, 0.08 + 2.6 * k, 0.2] }); // prettier-ignore
  },
  watch: (t) => {
    const k = arc(t, IDLE_LONG, 0.5);
    return pose({ head: 0.45 * k, armL: [1.0 * k, 0.08 - 0.25 * k, 0.12 + 1.75 * k], armR: [0, 0.09, 0.14] });
  },
  tap: (t) => pose({ legR: [0.15, 0.06, 0.2, 0.35 * Math.max(0, Math.sin(t * 12))], head: 0.1 }),
  wave: (t) => {
    const k = arc(t, 2.6, 0.35);
    return pose({ turn: 0.1, armR: [0.3 * k, 0.09 + 2.45 * k, 0.14 + k * (0.55 + 0.38 * Math.sin(t * 9))] }); // prettier-ignore
  },
  dance: (t) => {
    const beat = t / 0.5;
    const s = Math.sin(Math.PI * beat);
    const up = (shift) => Math.max(0, Math.sin(Math.PI * (beat + shift)));
    return pose({
      side: 0.12 * s,
      twist: 0.25 * s,
      head: 0.1 * Math.sin(TAU * beat),
      armL: [0.6, 0.3 + 1.6 * up(0), 1.0],
      armR: [0.6, 0.3 + 1.6 * up(1), 1.0],
      legL: [0.1, 0.08, 0.15 + 0.45 * (1 - Math.cos(TAU * beat)) * 0.5, 0],
      legR: [0.1, 0.08, 0.15 + 0.45 * (1 - Math.cos(TAU * beat)) * 0.5, 0],
    });
  },
  cheer: (t) => {
    const k = arc(t, 2.2, 0.25);
    const hop = Math.max(0, Math.sin(t * 8)) * k;
    return pose({
      head: -0.35 * k,
      lift: 0.04 * hop,
      grounded: hop < 0.01,
      armL: [0.35 * k, 0.08 + 2.7 * k, 0.2],
      armR: [0.35 * k, 0.08 + 2.7 * k, 0.2],
    });
  },
  bow: (t) => {
    const k = arc(t, 2.4, 0.5);
    return pose({ lean: 1.0 * k, head: 0.25 * k, armL: [0.05, 0.06, 0.1], armR: [0.9 * k, 0.08 - 0.3 * k, 0.14 + 1.5 * k] }); // prettier-ignore
  },
  sit: (t) => {
    const k = rise(t, 0.8);
    const knees = (side) => [2.0 * k, 0.08 + 0.05 * side, 0.04 + 2.25 * k, 0.2 * k];
    return pose({ lean: -0.15 * k, armL: [-0.55 * k, 0.25, 0.1], armR: [-0.55 * k, 0.25, 0.1], legL: knees(1), legR: knees(-1) }); // prettier-ignore
  },
  clap: (t) => {
    const k = arc(t, 3, 0.3);
    const meet = 0.32 * Math.abs(Math.sin(t * 7)) * k;
    return pose({ armL: [1.1 * k, 0.08 + meet - 0.1 * k, 0.12 + 1.2 * k], armR: [1.1 * k, 0.08 + meet - 0.1 * k, 0.12 + 1.2 * k] }); // prettier-ignore
  },
};

// In the air, landing and bumping into things.
const rising = () =>
  pose({ grounded: false, lean: 0.08, armL: [0.9, 0.2, 0.5], armR: [0.9, 0.2, 0.5], legL: [0.35, 0.05, 0.7, 0.2], legR: [-0.1, 0.05, 0.35, 0] }); // prettier-ignore
const falling = (t) => {
  const flail = 0.12 * Math.sin(t * 9);
  return pose({ grounded: false, lean: 0.05, armL: [0.3 + flail, 0.75, 0.4], armR: [0.3 - flail, 0.75, 0.4], legL: [0.2, 0.08, 0.4, 0.1], legR: [-0.05, 0.08, 0.3, 0] }); // prettier-ignore
};
const landing = (t, hard) => {
  const k = 1 - rise(t, hard ? 0.7 : 0.3); // down at once, up again
  const knee = (hard ? 2.0 : 1.2) * k;
  const legs = [(hard ? 1.0 : 0.6) * k, 0.08, 0.04 + knee, -0.4 * k];
  return pose({
    lean: (hard ? 0.8 : 0.4) * k,
    head: -0.3 * k,
    armL: [0.5 * k, 0.25, 0.6 * k],
    armR: hard ? [1.05 * k, 0.1, 0.2] : [0.5 * k, 0.25, 0.6 * k], // a hand down to the ground
    legL: legs,
    legR: legs,
  });
};
const bumped = (t) => {
  const k = 1 - rise(t, 0.6);
  return pose({ lean: -0.3 * k, head: -0.25 * k, armL: [1.1 * k, 0.3, 1.8 * k], armR: [1.1 * k, 0.3, 1.8 * k], legL: [-0.3 * k, 0.05, 0.2, 0] }); // prettier-ignore
};

// In water: breaststroke, or treading water in place.
const swimming = (t) => {
  const p = (t / 1.6) % 1;
  const sweep = Math.sin(Math.PI * p); // arms out and round
  const kick = Math.max(0, Math.sin(TAU * p - 1));
  return pose({
    grounded: false,
    pitch: 1.35,
    head: -0.95,
    armL: [2.9 - 1.4 * sweep, 0.2 + 1.1 * sweep, 0.3 + 0.8 * sweep],
    armR: [2.9 - 1.4 * sweep, 0.2 + 1.1 * sweep, 0.3 + 0.8 * sweep],
    legL: [-0.1 + 0.6 * kick, 0.2 + 0.4 * kick, 0.2 + 1.6 * kick, -0.6],
    legR: [-0.1 + 0.6 * kick, 0.2 + 0.4 * kick, 0.2 + 1.6 * kick, -0.6],
  });
};
const treading = (t) => {
  const s = Math.sin(t * 3);
  return pose({
    grounded: false,
    pitch: 0.1,
    armL: [0.5, 0.8 + 0.4 * s, 0.6],
    armR: [0.5, 0.8 - 0.4 * s, 0.6],
    legL: [0.4 * s, 0.1, 0.7 + 0.4 * s, 0],
    legR: [-0.4 * s, 0.1, 0.7 - 0.4 * s, 0],
  });
};

// Flying: hovering, legs dangling; going, stretched out with one fist ahead.
const hovering = (t) => {
  const s = Math.sin(t * 1.7);
  return pose({ grounded: false, pitch: 0.05, armL: [0.15 * s, 0.35, 0.4], armR: [-0.15 * s, 0.35, 0.4], legL: [0.1 * s, 0.06, 0.35 + 0.1 * s, -0.3], legR: [-0.1 * s, 0.06, 0.35 - 0.1 * s, -0.3] }); // prettier-ignore
};
const flying = (speed) =>
  pose({
    grounded: false,
    pitch: 1.3 * speed,
    head: -1.0 * speed,
    armL: [3.0 * speed, 0.15, 0.1],
    armR: [-0.1 * speed, 0.12, 0.25],
    legL: [-0.05, 0.04, 0.15, -0.5 * speed],
    legR: [0.02, 0.04, 0.25, -0.5 * speed],
  });

export const MOVES = ['idle', ...IDLE_MOVES, 'walk', 'run', 'sprint', 'rise', 'fall', 'land', 'landHard', 'bump', 'swim', 'tread', 'hover', 'fly', ...EMOTES.map((e) => e.name)]; // prettier-ignore

// The pose for a move: `t` seconds into it, `phase` along the stride, `speed` 0…1 of full flight.
export function poseOf(move, { t = 0, phase = 0, speed = 0 } = {}) {
  if (move in GAITS) return gaitPose(move, phase);
  if (SHORT[move]) return SHORT[move](t);
  switch (move) {
    case 'rise':
      return rising();
    case 'fall':
      return falling(t);
    case 'land':
      return landing(t, false);
    case 'landHard':
      return landing(t, true);
    case 'bump':
      return bumped(t);
    case 'swim':
      return swimming(t);
    case 'tread':
      return treading(t);
    case 'hover':
      return hovering(t);
    case 'fly':
      return flying(Math.min(1, speed));
    default:
      return idlePose(t);
  }
}

// `k` of the way from pose `a` to pose `b`.
export function blend(a, b, k) {
  const mix = (x, y) => x + (y - x) * k;
  const out = {};
  for (const key of Object.keys(NEUTRAL)) {
    if (key === 'grounded') out.grounded = k < 0.5 ? a.grounded : b.grounded;
    else if (Array.isArray(NEUTRAL[key])) out[key] = a[key].map((v, i) => mix(v, b[key][i]));
    else out[key] = mix(a[key], b[key]);
  }
  return out;
}
