// The narrator: turns story beats into prose, using the chronicle for callbacks, arcs and pacing (game/story.js).
// Pure and deterministic: variants are chosen by a hash of the beat, never Math.random, and recently used variants
// are avoided so the story does not repeat itself. Characters' genders are unknown, so the prose always uses "they".
//
// narrate(chronicle, beat, look) -> blocks: { type: 'chapter', number, title } | { type: 'p', text, tags }
// `look.char(id)` -> { name, trait, goal, faction, motto, tier, hero } (or null if the character is gone)
// `look.place(beat)` -> { name, layer, layerName, factions: [3 names], scale: 'tiny' | 'fits' | 'towers' } (or null)
import { hs, tierLabel, LAYERS } from './world.js';

export const AMBIENT_GAP = 8; // ticks between quiet scenes
const FIGHT_WINDOW = 3; // ticks: at most FIGHTS_PER_WINDOW background fights are told in full within it
const FIGHTS_PER_WINDOW = 2;
export const PAIR_GAP = 16; // ticks: the same two fighters are told in full at most once per gap; repeats are summarised
const RECENT = 32; // variants remembered to avoid repeats

const ROMAN = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
];
export function roman(n) {
  let out = '';
  for (const [v, s] of ROMAN) for (; n >= v; n -= v) out += s;
  return out;
}

const ORDINALS = [
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
  'eleventh',
  'twelfth',
  'thirteenth',
  'fourteenth',
  'fifteenth',
  'sixteenth',
  'seventeenth',
  'eighteenth',
  'nineteenth',
  'twentieth',
];
const ordinal = (n) => ORDINALS[n - 1] || `${n}th`;
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const count = (n) => NUMBERS[n] || String(n);
const times = (n) => (n === 1 ? 'once more' : n === 2 ? 'twice more' : `${count(n)} more times`);
const lowerFirst = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);
const goalOf = (c) => lowerFirst(c.goal) || 'something they would not name';
// "Aren the Wanderer" reads well once; after that a writer says "Aren".
const nm = (c) => (c.hero ? c.name.split(' the ')[0] : c.name);
const of = (c) =>
  c.hero || c.faction === 'Independent' || !c.faction ? nm(c) : `${c.name} of the ${c.faction}`;
// Who a character answers to, after "the": their faction, or just the crowd for someone who has none.
const folk = (c) => (c.hero || c.faction === 'Independent' || !c.faction ? 'crowd' : c.faction);
// Arcs that deserve a chapter: they involve the hero or a player-made character.
const isMain = (id) => id === 'hero' || /#c\d+$/.test(id || '');

function memo(ch) {
  return (ch.narration ||= {
    recent: [],
    lastAmbient: -1000,
    fightTimes: [],
    pending: 0,
    pairs: {},
    opened: false,
  });
}

// Picks a variant not used recently, by a hash of the beat (so the same story always reads the same).
function choose(ch, beat, family, variants) {
  const n = memo(ch);
  const ids = variants.map((_, i) => `${family}:${i}`);
  const fresh = ids.filter((id) => !n.recent.includes(id));
  const pool = fresh.length ? fresh : ids;
  const id = pool[hs(`${family}|${beat.seq}|${beat.t}|${beat.a}|${beat.b}`) % pool.length];
  n.recent.push(id);
  if (n.recent.length > RECENT) n.recent.shift();
  return variants[ids.indexOf(id)];
}

const p = (text, tags = []) => ({ type: 'p', text, tags });

function chapter(ch, title) {
  const n = memo(ch);
  if (n.opened) ch.chapter++;
  n.opened = true;
  return { type: 'chapter', number: ch.chapter, title };
}

// --- scenery, by layer (0 Street … 5 Multiverse) and mood ---
const SCENERY = [
  {
    quiet: [
      (x) =>
        `Lamplight pooled in the gutters of ${x}, and somewhere a shutter knocked softly against its frame.`,
      (x) =>
        `In ${x} the bread ovens were lit before dawn, and the smell of them reached even the alleys where nobody slept.`,
      (x) => `Rain came to ${x} and went again, leaving the cobbles bright as fish scales.`,
    ],
    uneasy: [
      (x) => `Doors in ${x} were bolted earlier than they used to be. People had begun to walk in pairs.`,
      (x) => `Rumour moved through ${x} the way smoke moves under a door: quietly, and everywhere at once.`,
    ],
    dread: [
      (x) => `No one in ${x} sang anymore. Even the dogs had stopped barking at night.`,
      (x) =>
        `The markets of ${x} stood half empty, and the people who remained watched the street more than their wares.`,
    ],
  },
  {
    quiet: [
      (x) => `Weather turned slowly over ${x}, great white rivers of cloud sliding across its oceans.`,
      (x) => `On the night side of ${x}, cities glittered like coals scattered across a dark cloth.`,
      (x) =>
        `The tides of ${x} came and went as they had for a billion years, indifferent to whoever claimed the shore.`,
    ],
    uneasy: [
      (x) =>
        `Ships rode at anchor all across ${x}, their captains waiting to see which way the banners would fall.`,
      (x) => `Beacons burned on the high ridges of ${x} through the night, answering one another.`,
    ],
    dread: [
      (x) => `Smoke stood in tall columns above ${x}, and the satellites in orbit counted them in silence.`,
      (x) => `Whole coastlines of ${x} had gone dark, and the dark was spreading inland.`,
    ],
  },
  {
    quiet: [
      (x) =>
        `The sun of ${x} burned on, patient and enormous, and its worlds kept their slow appointments around it.`,
      (x) => `Ice drifted at the far edges of ${x}, glittering wherever the starlight found it.`,
    ],
    uneasy: [
      (x) => `Patrols traced long, nervous ellipses between the worlds of ${x}.`,
      (x) => `Signals crossed ${x} in code now, and fewer of them were friendly.`,
    ],
    dread: [
      (x) =>
        `Something had darkened the inner worlds of ${x}; their lights went out one by one, like windows at the end of a long night.`,
      (x) => `The shipping lanes of ${x} were empty. Even the pirates had gone somewhere safer.`,
    ],
  },
  {
    quiet: [
      (x) => `The arms of ${x} turned, far too slowly for any living eye, carrying a hundred billion suns.`,
      (x) =>
        `Light that had left the core of ${x} before any of its peoples were born arrived, at last, at its edges.`,
    ],
    uneasy: [
      (x) => `Along the arms of ${x}, whole star nations had begun to choose sides.`,
      (x) => `Old treaties were being read aloud again in ${x}, which is never a good sign.`,
    ],
    dread: [
      (x) => `In the dust lanes of ${x}, the old wars had begun again, and the nebulae glowed with them.`,
      (x) => `Whole stars had been put out across ${x}, deliberately, as a warning.`,
    ],
  },
  {
    quiet: [
      (x) =>
        `${x} went on expanding into nothing, unhurried, its clusters drifting apart like guests at the end of a long evening.`,
      (x) =>
        `Between the filaments of ${x} lay voids so wide that a thought could cross them and arrive old.`,
    ],
    uneasy: [
      (x) =>
        `Faint tremors ran along the great filaments of ${x}, as if something vast had shifted in its sleep.`,
      (x) =>
        `The constants of ${x} wavered, very slightly, and the patient minds that measured them began to worry.`,
    ],
    dread: [
      (x) => `Whole clusters of ${x} had gone dark, and no one could say what had swallowed them.`,
      (x) => `Somewhere in ${x}, the light had started running backwards.`,
    ],
  },
  {
    quiet: [
      (x) =>
        `The universes of ${x} drifted against one another, their membranes shining faintly where they touched.`,
      (x) =>
        `Somewhere in ${x} a universe was being born, and somewhere else one was quietly ending. No one mourned either.`,
    ],
    uneasy: [
      (x) => `The membranes of ${x} had begun to hum, the way a wire hums before it breaks.`,
      (x) =>
        `In ${x}, two realities had started to remember each other, and neither liked what it remembered.`,
    ],
    dread: [
      (x) =>
        `In ${x} the walls between realities had worn thin, and through them came the sound of other stories ending.`,
      (x) =>
        `Universes were folding in ${x}, one into the next, like pages closed on a book no one would finish.`,
    ],
  },
];
// Past the Multiverse the story speaks of it as of the Multiverse: the lines for the topmost layer that has them.
const upTo = (table, layer) => table[Math.min(layer, table.length - 1)];
const mood = (tension) => (tension < 25 ? 'quiet' : tension < 60 ? 'uneasy' : 'dread');

// What factions are up to, in the past tense, by layer (same order as FLAV in world.js).
const AMBITIONS = [
  [
    'had spilled into the market in a brawl that no one would admit to starting',
    'had shuttered their stalls early, wary of what was coming',
  ],
  ['had raised their banners along the border', 'had sent a fleet across the sea under sealed orders'],
  [
    'had watched a comet shadow the system and argued about what it meant',
    'were repairing outposts scorched by a solar flare, and counting what they had lost',
  ],
  [
    'had signed a fragile pact between stars, already fraying at the edges',
    'were mourning a star that had winked out',
  ],
  [
    'had watched a galactic cluster drift apart and taken it as a sign',
    'had felt dark matter ripple through their archives',
  ],
  ['had felt their universe flicker, just once', 'had noticed other timelines brushing against their own'],
];

const SCALE = {
  tiny: [
    (h, l) => `On the scale of a ${l}, ${h} was very small, and knew it.`,
    (h, l) => `Here, among things the size of a ${l}, ${h} was a mote of dust with opinions.`,
  ],
  fits: [(h) => `${h} was, for once, the right size for the world around them.`],
  towers: [(h, l) => `${h} towered over this ${l}, and had to be careful where they stepped.`],
};

const CHAPTER_TITLES = [
  (x) => `The Streets of ${x}`,
  (x) => `Under the Skies of ${x}`,
  (x) => `Among the Worlds of ${x}`,
  (x) => `The Long Arms of ${x}`,
  (x) => `The Wide Dark of ${x}`,
  (x) => `Where Universes Touch: ${x}`,
];

// --- fights: how the winner wins (by trait), how the loser takes it (by trait) ---
const WIN_VOICE = {
  Ruthless: {
    big: [
      (w, l) => `${w} ended it quickly and without mercy; ${l} never found their feet.`,
      (w, l) =>
        `${w} did not hurry and did not hesitate. When it was over, ${l} was on the ground and ${w} was looking for the next thing to break.`,
    ],
    close: [
      (w, l) => `${w} gave nothing and took everything, and when ${l} faltered, ${w} pressed harder.`,
      (w, l) =>
        `It was ugly and long. ${w} won it the way they won everything: by being willing to do one thing more than ${l} was.`,
    ],
  },
  Curious: {
    big: [
      (w, l) =>
        `${w} won almost absently, watching ${l} the way one watches an experiment whose result is already known.`,
      (w, l) => `${w} spent the fight asking questions with their fists, and ${l} had no answers.`,
    ],
    close: [
      (w, l) => `${w} learned ${l}'s rhythm one blow at a time, and then turned it against them.`,
      (w, l) =>
        `${w} was nearly beaten, and seemed delighted by it. They found the gap in ${l}'s guard at the last possible moment.`,
    ],
  },
  Loyal: {
    big: [
      (w, l, fw) =>
        `${w} fought as if the whole ${fw} stood at their back, and it was over before ${l} understood it had begun.`,
      (w, l, fw) =>
        `${w} struck for the ${fw}, not for themselves, and ${l} broke against that like a wave against a seawall.`,
    ],
    close: [
      (w, l, fw) => `${w} held their ground for the sake of the ${fw}, and in the end that ground held.`,
      (w) => `${w} was bleeding, and tired, and would not leave. In the end that was enough.`,
    ],
  },
  Proud: {
    big: [
      (w) => `${w} won with a flourish, as though the outcome had never been in doubt. It had not.`,
      (w, l) => `${w} let ${l} land one blow, so the victory would look like a contest. It did not.`,
    ],
    close: [
      (w) =>
        `${w} refused to be seen losing, and somewhere in the long, ugly middle of the fight that refusal became a victory.`,
      (w, l) => `${w} won, barely, and stood over ${l} afterward as if it had been easy.`,
    ],
  },
  Cunning: {
    big: [
      (w, l) => `${w} let ${l} spend their strength on feints and shadows, then struck once.`,
      (w, l) =>
        `${l} was beaten before the fight began; ${w} had chosen the ground, the hour and the angle of the light.`,
    ],
    close: [
      (w, l) => `${w} gave ground on purpose, drew ${l} out, and struck where ${l} had stopped guarding.`,
      (w) => `${w} lost every exchange but the last one, which was the only one that mattered.`,
    ],
  },
  Gentle: {
    big: [
      (w, l) => `${w} ended it as softly as such a thing can be ended, and caught ${l} before they fell.`,
      (w, l) => `${w} won without anger, and afterwards offered ${l} a hand up, which was somehow worse.`,
    ],
    close: [
      (w) => `${w} fought without hatred, which made them hard to read and harder to beat.`,
      (w, l) =>
        `${w} did not want to win this way, and said so, and won anyway. ${l} would not forget the apology.`,
    ],
  },
};
const PLAIN_WIN = {
  big: [
    (w, l) => `${w} overwhelmed ${l} in a few heartbeats.`,
    (w, l) => `${l} was simply outmatched, and ${w} did not pretend otherwise.`,
  ],
  close: [
    (w, l) =>
      `It was close, and long, and in the end it was ${w} who was still standing and ${l} who was not.`,
    (w, l) => `${w} and ${l} traded blows until one of them could not; it was ${l}.`,
  ],
};
const GAP_LINES = [
  (wt, lt) => `Between ${wt} and ${lt} there was no contest, only distance.`,
  (wt, lt) => `${wt} against ${lt}: some gaps cannot be closed by courage.`,
];

const LOSE_VOICE = {
  Ruthless: [
    (l) => `${l} withdrew with blood in their mouth and murder in their eyes.`,
    (l) => `${l} said nothing as they left. They were already planning the next time.`,
  ],
  Curious: [
    (l) => `${l} retreated, already turning the defeat over in their mind, looking for the flaw.`,
    (l) => `${l} went away thoughtful, which in ${l} was more dangerous than anger.`,
  ],
  Loyal: [
    (l, fl) => `${l} limped back toward the ${fl}, more ashamed of failing them than of the wound.`,
    (l, fl) => `${l} reported the defeat to the ${fl} themselves, and did not soften it.`,
  ],
  Proud: [
    (l) => `${l} would remember the humiliation long after the bruises faded.`,
    (l) => `${l} told everyone it had been a draw. No one believed them, and no one said so.`,
  ],
  Cunning: [
    (l) => `${l} slipped away and let the defeat look worse than it was. It was a habit of theirs.`,
    (l) => `${l} lost, and smiled about it in a way that worried the people who saw it.`,
  ],
  Gentle: [
    (l) => `${l} did not curse their victor. They only sat down in the dust and breathed.`,
    (l) =>
      `${l} took the defeat quietly, the way they took most things, and went to tend someone else's wounds.`,
  ],
};
const HERO_LOSS = [
  (l) => `${l} got up slowly. Every layer of existence, it seemed, had something to teach about falling.`,
  (l) => `${l} lay where they had fallen for a while, looking at the sky, which did not care.`,
  (l) => `${l} picked themselves up and kept walking. It was the only thing they had ever been good at.`,
  (l) => `${l} tasted dust and iron, and decided, not for the first time, that they were not finished.`,
  (l) => `${l} limped away under a sky full of strangers' stars, and did not let anyone see their face.`,
  (l) => `${l} counted their bruises the way a traveller counts milestones.`,
];
const PLAIN_LOSS = [
  (l) => `${l} withdrew to lick their wounds.`,
  (l) => `${l} left the field and did not look back.`,
];
// Lines for the hero after the 3rd, 6th and 10th defeat by the same opponent: dread, then resolve.
const HERO_DREAD_LINES = {
  3: (h, foe) =>
    `${h} had begun to dread the sound of footsteps behind them. Too often, lately, they had been ${foe}'s.`,
  6: (h, foe) =>
    `Something in ${h} had changed. They no longer flinched when ${foe} came; they only waited, and watched, and learned.`,
  10: (h, foe) =>
    `${h} had lost to ${foe} so many times that the losing had become a kind of education. One day, they promised themselves, it would be a kind of graduation.`,
};

function fightOpening(ch, beat, ctx) {
  const { w, l, a, b, place, winsNow, lossesBefore } = ctx;
  if (beat.cause === 'hunt') {
    const hunter = a.hero ? b : a;
    const prey = a.hero ? a : b;
    return [
      choose(ch, beat, 'hunt', [
        () =>
          `${nm(hunter)} had followed ${nm(prey)} across ${place.name} for a long time, and at last the distance between them closed.`,
        () => `The insult had not faded. ${nm(hunter)} found ${nm(prey)} and remembered every word of it.`,
        () => `${nm(prey)} heard ${nm(hunter)} before they saw them, and by then it was too late to run.`,
        () => `${nm(hunter)} came for ${nm(prey)} in the open, without warning and without a word.`,
      ])(),
      'hunt',
    ];
  }
  if (lossesBefore > 0 && winsNow === 1)
    return [
      choose(ch, beat, 'revenge', [
        () => `${nm(w)} had not forgotten the last time they met ${nm(l)}.`,
        () => `Once, ${nm(l)} had beaten ${nm(w)}. Today the debt came due.`,
        () =>
          `${nm(w)} had carried the memory of losing to ${nm(l)} like a stone in their shoe. Now they set it down.`,
      ])(),
      'revenge',
    ];
  if (winsNow >= 2)
    return [
      choose(
        ch,
        beat,
        winsNow >= 4 ? 'ritual' : 'again',
        winsNow >= 4
          ? [
              () =>
                `By now it was almost a ritual: ${nm(w)}, ${nm(l)}, and the same ending, for the ${ordinal(winsNow)} time.`,
              () =>
                `${nm(l)} came at ${nm(w)} again, the ${ordinal(winsNow)} time, as if this time might be different.`,
            ]
          : [
              () =>
                `It was the ${ordinal(winsNow)} time ${nm(l)} had fallen to ${nm(w)}. It did not get easier.`,
              () =>
                `${nm(w)} and ${nm(l)} met again, and for the ${ordinal(winsNow)} time it ended the same way.`,
            ],
      )(),
      'again',
    ];
  if (beat.cause === 'challenge')
    return [
      choose(ch, beat, 'challenge', [
        () => `${nm(a)} sought out ${nm(b)} and named the challenge plainly.`,
        () =>
          `There was no quarrel to settle, only a question ${nm(a)} wanted answered: which of them was stronger.`,
        () => `${nm(a)} stepped into ${nm(b)}'s path in ${place.name} and did not step aside.`,
      ])(),
      'challenge',
    ];
  const rivals =
    !a.hero &&
    !b.hero &&
    a.faction !== b.faction &&
    a.faction !== 'Independent' &&
    b.faction !== 'Independent';
  return [
    choose(ch, beat, 'meet', [
      () => `${of(a)} and ${of(b)} crossed paths in ${place.name}, and neither would give way.`,
      () => `It began, as these things do, with a look held a moment too long between ${nm(a)} and ${nm(b)}.`,
      ...(rivals
        ? [
            () =>
              `The old grudge between the ${a.faction} and the ${b.faction} found a pair of hands each: ${a.name}'s, and ${b.name}'s.`,
          ]
        : []),
    ])(),
    'meet',
  ];
}

const RIVALRY = {
  spark: (a, b) =>
    `Something began between ${a} and ${b} that day. Neither of them would have called it a rivalry yet.`,
  feud: (a, b, x) =>
    `What lay between ${a} and ${b} had hardened into a feud, and ${x} had begun to take sides.`,
  reckoning: (a, b, x) =>
    `It was no longer a quarrel between ${a} and ${b}; it was a reckoning, and all of ${x} knew it. One day it would have to end, and everyone wondered how.`,
};

const pairKey = (a, b) => [a, b].sort().join('|');

// Repeat fights between the same two are summarised: "X caught Y three more times; Y lost every one."
// The longer it goes on (pair.summaries), the more the wording admits it has become a pattern.
function foldedLine(ch, beat, look, pair) {
  const [x, y] = pair.ids.map((id) => look.char(id));
  const [wx, wy] = pair.ids.map((id) => pair.wins[id] || 0);
  const total = wx + wy;
  const [top, under] = wx >= wy ? [x, y] : [y, x];
  const oneSided = wx === 0 || wy === 0;
  const Count = count(total)[0].toUpperCase() + count(total).slice(1);
  pair.summaries = (pair.summaries || 0) + 1;
  if (total === 1)
    return choose(ch, beat, 'fold-one', [
      () => `${nm(x)} and ${nm(y)} met once more in between, and ${nm(under)} lost that one too.`,
      () => `There was one more fight between ${nm(x)} and ${nm(y)} in the meantime. ${nm(top)} won it.`,
    ])();
  if (!oneSided)
    return `${nm(x)} and ${nm(y)} clashed ${times(total)} in between, and ${nm(top)} took most of them.`;
  if (pair.summaries >= 3)
    return choose(ch, beat, 'fold-long', [
      () =>
        `It had stopped being news. ${nm(top)} found ${nm(under)} ${times(total)}, and each time ${nm(under)} went down.`,
      () => `The pattern held: ${count(total)} more meetings, ${count(total)} more defeats for ${nm(under)}.`,
      () =>
        `${nm(under)} had lost count by now, but ${nm(top)} had not: ${count(total)} more, all of them the same.`,
    ])();
  return choose(ch, beat, 'fold', [
    () => `${nm(x)} and ${nm(y)} clashed ${times(total)} after that; ${nm(under)} lost every one.`,
    () =>
      `${Count} more times ${nm(top)} caught up with ${nm(under)}, and ${count(total)} more times it ended the same way.`,
  ])();
}

function narrateFight(ch, beat, look) {
  const n = memo(ch);
  const key = pairKey(beat.a, beat.b);
  const pair = (n.pairs[key] ||= { ids: [beat.a, beat.b], lastT: -1000, folded: 0, wins: {} });
  const involvesMain = isMain(beat.a) || isMain(beat.b);

  // Same two fighters again soon after, nothing new between them: summarise later instead of repeating.
  if (!beat.arcs.length && beat.cause !== 'challenge' && beat.t - pair.lastT < PAIR_GAP) {
    pair.folded++;
    pair.wins[beat.winner] = (pair.wins[beat.winner] || 0) + 1;
    return [];
  }
  // A flurry of unrelated background fights: tell two, count the rest.
  n.fightTimes = n.fightTimes.filter((t) => beat.t - t < FIGHT_WINDOW);
  if (
    !involvesMain &&
    beat.cause === 'brawl' &&
    !beat.arcs.length &&
    n.fightTimes.length >= FIGHTS_PER_WINDOW
  ) {
    n.pending++;
    return [];
  }
  n.fightTimes.push(beat.t);

  const a = look.char(beat.a);
  const b = look.char(beat.b);
  const w = look.char(beat.winner);
  const l = look.char(beat.loser);
  const place = look.place(beat);
  const winsNow = ch.memory[beat.winner]?.wins[beat.loser] || 0;
  const lossesBefore = ch.memory[beat.loser]?.wins[beat.winner] || 0;
  const parts = [];
  let summary = null;
  if (pair.folded) {
    summary = foldedLine(ch, beat, look, pair);
    pair.folded = 0;
    pair.wins = {};
  }
  pair.lastT = beat.t;

  const [opening, openTag] = fightOpening(ch, beat, { a, b, w, l, place, winsNow, lossesBefore });
  parts.push(opening);
  const voice = WIN_VOICE[w.trait] || PLAIN_WIN;
  parts.push(
    choose(ch, beat, `win-${w.trait}-${beat.big}`, beat.big ? voice.big : voice.close)(nm(w), nm(l), folk(w)),
  );
  if (beat.big && winsNow <= 1) parts.push(choose(ch, beat, 'gap', GAP_LINES)(w.tier, l.tier));
  parts.push(
    l.hero
      ? choose(ch, beat, 'hero-loss', HERO_LOSS)(nm(l))
      : choose(ch, beat, `lose-${l.trait}`, LOSE_VOICE[l.trait] || PLAIN_LOSS)(nm(l), folk(l)),
  );
  const tags = [openTag, `voice:${w.trait}`];
  if (l.hero && HERO_DREAD_LINES[winsNow]) {
    parts.push(HERO_DREAD_LINES[winsNow](nm(l), nm(w)));
    tags.push(`dread:${winsNow}`);
  }
  let heading = null;
  for (const arc of beat.arcs) {
    if (arc.kind !== 'rivalry') continue;
    tags.push(`arc:rivalry:${arc.stage}`);
    if (arc.stage === 'reckoning' && involvesMain)
      heading = chapter(ch, `The Reckoning of ${nm(a)} and ${nm(b)}`);
    parts.push(RIVALRY[arc.stage](nm(a), nm(b), place.name));
  }
  // A summary of earlier repeats belongs to the old chapter; the new one opens on the fight itself.
  if (heading) return [...(summary ? [p(summary, ['summary'])] : []), heading, p(parts.join(' '), tags)];
  return [p([summary, ...parts].filter(Boolean).join(' '), summary ? [...tags, 'summary'] : tags)];
}

// --- talk, insults, power ---
const TALK_PLACES = [
  'as the light went out of the sky',
  'over a fire neither of them bothered to feed',
  'on the steps of a hall that had been a ruin for a hundred years',
  'while the world went about its business around them',
  'in the long hour before dawn',
];

function narrateTalk(ch, beat, look) {
  const a = look.char(beat.a);
  const b = look.char(beat.b);
  const stage = beat.arcs.find((x) => x.kind === 'alliance')?.stage;
  const where = choose(
    ch,
    beat,
    'talk-where',
    TALK_PLACES.map((s) => () => s),
  )();
  if (stage === 'trust')
    return [
      p(
        `${nm(a)} sat with ${nm(b)} ${where}. ${nm(b)} said little at first, but toward the end they spoke of what they wanted most: ${goalOf(b)}.`,
        ['arc:alliance:trust'],
      ),
    ];
  if (stage === 'ally')
    return [
      p(
        `${nm(a)} and ${nm(b)} talked long into the night. When they parted, ${nm(b)} took ${nm(a)}'s hand and called them an ally, and the ${folk(b)} would hear of it.`,
        ['arc:alliance:ally'],
      ),
    ];
  if (stage === 'oath') {
    const oath = `${nm(b)} swore it plainly, without ceremony: wherever ${nm(a)} went, ${nm(b)} would follow. Oaths like that are rare in any world, and rarer still in ${look.place(beat).name}.`;
    return isMain(beat.a) || isMain(beat.b)
      ? [chapter(ch, 'The Oath'), p(oath, ['arc:alliance:oath'])]
      : [p(oath, ['arc:alliance:oath'])];
  }
  if (beat.rel <= 0)
    return [
      p(
        `${nm(a)} tried to talk with ${nm(b)} ${where}. It went badly, but it went somewhere: ${nm(b)} was a little less cold when they parted.`,
        ['thaw'],
      ),
    ];
  return [
    p(
      `There was nothing left to prove between ${nm(a)} and ${nm(b)}. They talked anyway, ${where}, the way old friends do.`,
      ['old-friends'],
    ),
  ];
}

function narrateProvoke(ch, beat, look) {
  const a = look.char(beat.a);
  const b = look.char(beat.b);
  const tags = beat.arcs.map((x) => `arc:${x.kind}:${x.stage}`);
  const arcLine = beat.arcs
    .filter((x) => x.kind === 'rivalry')
    .map((x) => ' ' + RIVALRY[x.stage](nm(a), nm(b), look.place(beat).name))
    .join('');
  if (beat.rel <= -3)
    return [
      p(`There was nothing left between ${nm(a)} and ${nm(b)} now but hatred, clean and simple.` + arcLine, [
        'hatred',
        ...tags,
      ]),
    ];
  if (beat.rel === -2 && !b.hero)
    return [
      p(
        `${nm(b)} did not answer the insult. They simply stood and looked at ${nm(a)}, and from that moment on ${nm(b)} was hunting them.` +
          arcLine,
        ['hunt-begins', ...tags],
      ),
    ];
  const line = choose(ch, beat, 'provoke', [
    () =>
      `${nm(a)} mocked ${nm(b)} in front of the whole ${folk(b)}. ${nm(b)} said nothing, which was worse.`,
    () => `${nm(a)}'s words found the soft place in ${nm(b)}'s pride and stayed there.`,
    () => `${nm(a)} laughed at ${nm(b)}, loudly and on purpose, and ${look.place(beat).name} heard it.`,
  ])();
  return [p(line + arcLine, ['insult', ...tags])];
}

function narrateEmpower(ch, beat, look) {
  const b = look.char(beat.b);
  const place = look.place(beat).name;
  const tier = Number.isInteger(beat.tier) ? tierLabel(beat.tier) : b.tier; // the tier reached at this beat, not now
  const stage = beat.arcs.find((x) => x.kind === 'ascent')?.stage;
  const surge = choose(ch, beat, 'empower', [
    () =>
      `Power poured into ${nm(b)} until the air around them shook. When it was over, ${nm(b)} stood at ${tier}, and ${place} felt a little smaller.`,
    () =>
      `Light gathered in ${nm(b)} like water behind a dam, and then the dam was gone. ${nm(b)} rose to ${tier}.`,
    () =>
      `Something old and patient woke in ${nm(b)} and stretched. By the time it settled, ${nm(b)} was ${tier}.`,
  ])();
  const wish = /surpass/.test(b.goal || '')
    ? ` For ${nm(b)}, who had wanted nothing else, it was like being given back their own name.`
    : '';
  if (stage === 'apotheosis') {
    const text = `${surge} ${nm(b)} had become something the old stories have words for and the new ones are afraid of.${wish}`;
    return isMain(beat.b) || isMain(beat.a)
      ? [chapter(ch, `${nm(b)} Ascendant`), p(text, ['arc:ascent:apotheosis'])]
      : [p(text, ['arc:ascent:apotheosis'])];
  }
  const arc = {
    stirring: ` It was the first time anyone had lifted ${nm(b)} beyond what they were born to.`,
    rising: ` ${nm(b)} was rising, and everyone in ${place} could feel it, the way you feel weather changing.`,
  };
  return [p(surge + (arc[stage] || '') + wish, stage ? [`arc:ascent:${stage}`] : ['empower'])];
}

// --- journeys and the world ---
function narrateArrival(ch, beat, look, opening) {
  const hero = look.char('hero');
  const place = look.place(beat);
  const scale = SCALE[place.scale] ? place.scale : 'fits';
  const returning =
    !opening &&
    ch.beats.some(
      (x) => x.seq < beat.seq && (x.kind === 'arrive' || x.kind === 'begin') && x.place === beat.place,
    );
  const title = opening
    ? 'The Wanderer'
    : returning
      ? `Return to ${place.name}`
      : upTo(CHAPTER_TITLES, place.layer)(place.name);
  const parts = [];
  if (opening)
    parts.push(
      `It began, as such stories do, with a traveller. ${hero.name} came to ${place.name} with no map and one ambition: ${goalOf(hero)}.`,
    );
  else if (returning) parts.push(`${nm(hero)} had been to ${place.name} before. It had not waited for them.`);
  else
    parts.push(
      choose(ch, beat, 'arrive', [
        () => `${nm(hero)} arrived in ${place.name}.`,
        () => `The way down was long, and then it was over, and ${nm(hero)} stood in ${place.name}.`,
        () => `${place.name} opened around ${nm(hero)} like a door they had not known was there.`,
      ])(),
    );
  parts.push(choose(ch, beat, `scale-${scale}`, SCALE[scale])(nm(hero), place.layerName.toLowerCase()));
  const [f1, f2, f3] = place.factions;
  parts.push(
    choose(ch, beat, 'claims', [
      () => `The ${f1}, the ${f2} and the ${f3} all held claims here, and none of them trusted the others.`,
      () =>
        `Three powers divided the place between them: the ${f1}, the ${f2} and the ${f3}. The borders moved every year.`,
      () =>
        `Here the ${f1} kept the old roads, the ${f2} kept the old grudges, and the ${f3} kept watch on both.`,
    ])(),
  );
  const stage = beat.arcs.find((x) => x.kind === 'journey')?.stage;
  const journey = {
    'far from home': `${nm(hero)} had been travelling long enough now that home was a word, not a place.`,
    'lost among worlds': `Somewhere along the way, ${nm(hero)} had stopped counting the worlds. The worlds, it seemed, had started counting them.`,
  };
  if (journey[stage]) parts.push(journey[stage]);
  return [
    chapter(ch, title),
    p(parts.join(' '), [
      'arrival',
      ...(stage ? [`arc:journey:${stage}`] : []),
      ...(returning ? ['return'] : []),
    ]),
  ];
}

// Aren moved on by himself. The place may never have been visited, so only its name and layer are known.
function wandered(ch, beat, name) {
  const [place, layer] = [beat.placeName, LAYERS[beat.layer].toLowerCase()];
  return choose(ch, beat, 'wander', [
    () => `${name} had moved on. The road led to ${place}, a ${layer} like no other, or so travellers say.`,
    () => `Word came that ${name} had been seen in ${place}, asking what lay beyond it.`,
    () => `Nobody saw ${name} leave. By the time anyone asked, ${place} was the answer.`,
    () => `One more ${layer} for ${name} to see: ${place} this time, and no telling for how long.`,
  ])();
}

function narrateAmbient(ch, beat, look) {
  const n = memo(ch);
  if (beat.t - n.lastAmbient < AMBIENT_GAP) return [];
  n.lastAmbient = beat.t;
  const place = look.place(beat);
  const m = mood(ch.tension);
  const parts = [choose(ch, beat, `scene-${place.layer}-${m}`, upTo(SCENERY, place.layer)[m])(place.name)];
  const doing = upTo(AMBITIONS, place.layer)?.[beat.flavour];
  if (doing)
    parts.push(
      choose(ch, beat, 'faction', [
        () => `The ${place.factions[beat.faction]}, meanwhile, ${doing}.`,
        () => `Word came that the ${place.factions[beat.faction]} ${doing}.`,
      ])(),
    );
  const tags = ['ambient', `mood:${m}`];
  const folded = Object.values(n.pairs).filter((pr) => pr.folded);
  for (const pair of folded.slice(0, 2)) {
    parts.push(foldedLine(ch, beat, look, pair));
    pair.folded = 0;
    pair.wins = {};
    tags.push('summary');
  }
  if (n.pending) {
    parts.push(
      `Elsewhere the fighting went on: ${count(n.pending)} more ${n.pending === 1 ? 'clash' : 'clashes'} before the dust settled, none of them decisive.`,
    );
    tags.push('summary');
    n.pending = 0;
  }
  return [p(parts.join(' '), tags)];
}

const WORLD = {
  'add-realm': (x) =>
    `Somewhere, a new place was written into the world: ${x.name}. A moment ago it had not existed, and already it had a history.`,
  'rename-realm': (x) =>
    `${x.before} was given a new name, ${x.name}, and by morning the maps had been redrawn.`,
  'erase-realm': (x) =>
    `${x.name} was unmade. Everything in it went too: every street and grudge and unfinished conversation.`,
  'new-multiverse': (x) =>
    `A whole new multiverse unfolded, ${x.name}, and every star in it was waiting for a story.`,
  'erase-multiverse': (x) => `${x.name} ended. Not with fire, but the way a held breath ends.`,
};

// A character or place may be gone (erased realm); fall back to the names recorded on the beat.
function withFallbacks(beat, look) {
  return {
    char: (id) =>
      look.char(id) || {
        name: (id === beat.a ? beat.aName : id === beat.b ? beat.bName : null) || 'someone',
        trait: '',
        goal: '',
        faction: 'Independent',
        tier: 'an unknown level',
      },
    place: () =>
      look.place(beat) || {
        name: beat.placeName || 'a place now gone',
        layer: 0,
        layerName: 'Street',
        factions: ['first', 'second', 'third'],
        scale: 'fits',
      },
  };
}

export function narrate(ch, beat, rawLook) {
  const look = withFallbacks(beat, rawLook);
  const char = (id) => look.char(id);
  switch (beat.kind) {
    case 'begin':
      return narrateArrival(ch, beat, look, true);
    case 'arrive':
      return narrateArrival(ch, beat, look, false);
    case 'fight':
      return narrateFight(ch, beat, look);
    case 'talk':
      return narrateTalk(ch, beat, look);
    case 'provoke':
      return narrateProvoke(ch, beat, look);
    case 'empower':
      return narrateEmpower(ch, beat, look);
    case 'possess':
      return [
        p(
          `The story turned its gaze to ${nm(char(beat.b))}. For a while, the world would move by their will.`,
          ['possess'],
        ),
      ];
    case 'release':
      return [
        p(`The gaze lifted from ${nm(char(beat.a))}, and the road ahead was their own to choose again.`, [
          'release',
        ]),
      ];
    case 'wander':
      return [p(wandered(ch, beat, nm(char(beat.a))), ['wander'])];
    case 'order':
      return [
        beat.obeyed
          ? p(
              `${nm(char(beat.b))} nodded once and went where ${nm(char(beat.a))} sent them. Trust, once earned, is a kind of map.`,
              ['obeyed'],
            )
          : p(
              `${nm(char(beat.b))} heard ${nm(char(beat.a))} out and did not move. Trust is not given; it is paid for.`,
              ['refused'],
            ),
      ];
    case 'newcomer': {
      const c = char(beat.a);
      const allegiance = c.faction === 'Independent' ? 'belonging to no one' : `sworn to the ${c.faction}`;
      return [
        p(
          `A stranger came into ${look.place(beat).name}: ${c.name}, ${allegiance}, at ${c.tier}. No one could say where they had come from, and ${nm(c)} did not offer to explain.`,
          ['newcomer'],
        ),
      ];
    }
    case 'ambient':
      return narrateAmbient(ch, beat, look);
    case 'world':
      return WORLD[beat.action] ? [p(WORLD[beat.action](beat), ['world'])] : [];
    default:
      return [];
  }
}
