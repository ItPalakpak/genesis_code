// The story chronicle: what has happened, who remembers what, which arcs are building, and how tense things are.
// The game records a structured beat for every event; the narrator (next slice) turns beats into prose using this
// chronicle for callbacks, arcs and pacing. Pure and deterministic: no DOM and no Math.random here.

export const MAX_BEATS = 200;
export const MAX_TENSION = 100;
const DECAY = 0.97; // per world tick
const TENSION = { fight: 8, bigFight: 14, provoke: 5, hunt: 10, talk: -3 };

// Thresholds where an arc reaches its next stage, in order.
const STAGES = {
  rivalry: [
    [1, 'spark'],
    [4, 'feud'],
    [8, 'reckoning'],
  ],
  alliance: [
    [1, 'trust'],
    [2, 'ally'],
    [3, 'oath'],
  ],
  ascent: [
    [1, 'stirring'],
    [3, 'rising'],
    [6, 'apotheosis'],
  ],
  journey: [
    [1, 'setting out'],
    [5, 'far from home'],
    [12, 'lost among worlds'],
  ],
};

export const newChronicle = () => ({
  tick: 0,
  seq: 0, // beats ever recorded; lets the narrator tell only the new ones
  chapter: 1,
  tension: 0,
  beats: [],
  memory: {},
  threads: {},
});

export const threadKey = (kind, a, b = '') => kind + ':' + [a, b].sort().join('|');

const clampTension = (v) => Math.max(0, Math.min(MAX_TENSION, v));

function mind(ch, id) {
  return (ch.memory[id] ||= {
    wins: {},
    losses: {},
    insults: {},
    talks: {},
    empowered: 0,
    arrivals: 0,
    layers: [],
  });
}

const bump = (counts, id) => (counts[id] = (counts[id] || 0) + 1);

// Moves an arc to the highest stage its score has reached; returns the change, or null if the stage is the same.
function advanceThread(ch, kind, a, b, score) {
  const key = threadKey(kind, a, b);
  const thread = (ch.threads[key] ||= { kind, a, b, score: 0, stage: null, since: ch.tick });
  thread.score = score;
  const reached = STAGES[kind].filter(([min]) => score >= min).at(-1)?.[1] ?? null;
  if (!reached || reached === thread.stage) return null;
  thread.stage = reached;
  thread.since = ch.tick;
  return { key, kind, stage: reached };
}

const rivalryScore = (ch, a, b) => {
  const ma = mind(ch, a);
  const mb = mind(ch, b);
  const fights = (ma.wins[b] || 0) + (mb.wins[a] || 0);
  const insults = (ma.insults[b] || 0) + (mb.insults[a] || 0);
  return insults + fights * 2;
};

// Updates memory and tension for one beat; returns the arc changes it caused.
function remember(ch, beat) {
  const { kind, a, b } = beat;
  const arcs = [];
  const arc = (change) => change && arcs.push(change);
  switch (kind) {
    case 'fight':
      bump(mind(ch, beat.winner).wins, beat.loser);
      bump(mind(ch, beat.loser).losses, beat.winner);
      ch.tension += beat.big ? TENSION.bigFight : TENSION.fight;
      arc(advanceThread(ch, 'rivalry', a, b, rivalryScore(ch, a, b)));
      break;
    case 'provoke':
      bump(mind(ch, b).insults, a);
      ch.tension += beat.rel <= -2 ? TENSION.hunt : TENSION.provoke;
      arc(advanceThread(ch, 'rivalry', a, b, rivalryScore(ch, a, b)));
      break;
    case 'talk':
      bump(mind(ch, b).talks, a);
      ch.tension += TENSION.talk;
      arc(advanceThread(ch, 'alliance', a, b, beat.rel));
      break;
    case 'empower':
      mind(ch, b).empowered++;
      arc(advanceThread(ch, 'ascent', b, '', mind(ch, b).empowered));
      break;
    case 'wander': // Aren, on his own
    case 'arrive': {
      const m = mind(ch, a);
      m.arrivals++;
      if (!m.layers.includes(beat.layer)) m.layers.push(beat.layer);
      arc(advanceThread(ch, 'journey', a, '', m.arrivals));
      break;
    }
    default:
      break;
  }
  ch.tension = clampTension(ch.tension);
  return arcs;
}

export function record(ch, beat) {
  const stamped = { ...beat, t: ch.tick, seq: ++ch.seq };
  stamped.arcs = remember(ch, stamped);
  ch.beats.push(stamped);
  if (ch.beats.length > MAX_BEATS) ch.beats.splice(0, ch.beats.length - MAX_BEATS);
  return stamped;
}

// One world tick: time passes and tension eases.
export function advance(ch) {
  ch.tick++;
  ch.tension = ch.tension * DECAY < 0.5 ? 0 : ch.tension * DECAY;
}
