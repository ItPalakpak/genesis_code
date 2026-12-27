// The animals of natural streets as data: how each kind is built (boxes both art styles draw), how it moves, and which
// live where. Units: blocks and tiles (3 m); an animal faces +z, its feet on y = 0, the middle of its length on z = 0.
const NOSE_DOWN = 2.6; // radians from upright: as far as any neck bends to graze

// A four-legged body. `legs`: how high the back's underside is; `neck`: [length, lean forward in radians, thickness];
// `head`: [wide, high, long]; `tail`: [thick, long, droop in radians]; `more(at)`: what else it has, from the top of its
// head (`at.head`) or back (`at.back`). Each part is { role, size, at, pivot?, joint? }: a joint ('leg' or 'neck') turns it
// round `pivot`; without one it moves with the body.
function fourLegged({ long, high, wide, legs, thick, neck, head, tail, more = () => [] }) {
  const top = legs + high;
  const front = long / 2;
  const base = [0, top - high * 0.3, front - 0.02]; // where the neck starts
  const [neckLong, lean, neckThick] = neck;
  const reachUp = [Math.cos(lean) * neckLong, Math.sin(lean) * neckLong]; // up, forward
  const crown = [0, base[1] + reachUp[0], base[2] + reachUp[1]];
  const onNeck = { joint: 'neck', pivot: base };
  const parts = [
    { role: 'coat', size: [wide, high, long], at: [0, legs + high / 2, 0] },
    {
      role: 'coat',
      size: [neckThick, neckLong + neckThick, neckThick * 1.2],
      at: [0, base[1] + reachUp[0] / 2, base[2] + reachUp[1] / 2],
      tilt: lean,
      ...onNeck,
    },
    { role: 'coat', size: head, at: [0, crown[1], crown[2] + head[2] * 0.25], ...onNeck },
    { role: 'dark', size: [head[0] * 0.6, head[1] * 0.5, 0.02], at: [0, crown[1] - head[1] * 0.15, crown[2] + head[2] * 0.76], ...onNeck }, // prettier-ignore
    {
      role: 'tail',
      size: [tail[0], tail[0], tail[1]],
      at: [
        0,
        top - tail[0] / 2 - (Math.sin(tail[2]) * tail[1]) / 2,
        -front - (Math.cos(tail[2]) * tail[1]) / 2,
      ],
      tilt: -tail[2],
    },
    ...more({ head: [0, crown[1] + head[1] / 2, crown[2]], back: [0, top, 0] }).map((p) =>
      p.onBack ? p : { ...p, ...onNeck },
    ),
  ];
  for (const side of [-1, 1])
    for (const end of [-1, 1]) {
      const hip = [side * (wide / 2 - thick / 2), legs + high * 0.25, end * (front - thick * 0.8)];
      parts.push({
        role: 'legs',
        size: [thick, hip[1], thick],
        at: [hip[0], hip[1] / 2, hip[2]],
        joint: 'leg',
        pivot: hip,
        side: side * end, // legs across from each other step together
      });
    }
  return parts;
}
const pair = (make) => [make(-1), make(1)];
const ears =
  (size, out, back = 0) =>
  (at) =>
    pair((s) => ({ role: 'coat', size, at: [s * out, at.head[1] + size[1] * 0.35, at.head[2] - back] }));

const BODIES = {
  deer: {
    long: 0.34, high: 0.13, wide: 0.11, legs: 0.2, thick: 0.03, neck: [0.17, 0.5, 0.055], head: [0.06, 0.065, 0.13], tail: [0.03, 0.05, 0.9],
    more: (at) => [
      ...ears([0.02, 0.04, 0.02], 0.04)(at),
      ...pair((s) => ({ role: 'horn', size: [0.014, 0.12, 0.014], at: [s * 0.035, at.head[1] + 0.05, at.head[2] - 0.01] })),
      ...pair((s) => ({ role: 'horn', size: [0.05, 0.014, 0.014], at: [s * 0.06, at.head[1] + 0.07, at.head[2]] })),
    ],
  },
  rabbit: {
    long: 0.12, high: 0.075, wide: 0.065, legs: 0.025, thick: 0.024, neck: [0.03, 0.6, 0.045], head: [0.05, 0.05, 0.065], tail: [0.035, 0.03, 0],
    more: ears([0.014, 0.075, 0.02], 0.013, 0.012),
  },
  camel: {
    long: 0.42, high: 0.17, wide: 0.15, legs: 0.29, thick: 0.04, neck: [0.17, 0.75, 0.06], head: [0.065, 0.06, 0.13], tail: [0.02, 0.12, 1.3],
    more: (at) => [{ role: 'coat', size: [0.1, 0.12, 0.16], at: [0, at.back[1] + 0.03, 0], onBack: true }],
  },
  wolf: {
    long: 0.27, high: 0.1, wide: 0.085, legs: 0.13, thick: 0.03, neck: [0.08, 0.9, 0.06], head: [0.07, 0.065, 0.12], tail: [0.035, 0.12, 0.7],
    more: ears([0.022, 0.035, 0.015], 0.024),
  },
  boar: {
    long: 0.3, high: 0.15, wide: 0.13, legs: 0.09, thick: 0.035, neck: [0.05, 1.2, 0.1], head: [0.085, 0.09, 0.15], tail: [0.014, 0.06, 1],
    more: (at) => [
      ...ears([0.025, 0.035, 0.015], 0.035)(at),
      ...pair((s) => ({ role: 'horn', size: [0.012, 0.035, 0.012], at: [s * 0.04, at.head[1] - 0.075, at.head[2] + 0.09] })),
    ],
  },
  goat: {
    long: 0.26, high: 0.12, wide: 0.1, legs: 0.14, thick: 0.03, neck: [0.1, 0.6, 0.055], head: [0.055, 0.06, 0.11], tail: [0.025, 0.04, -0.6],
    more: (at) => [
      ...ears([0.03, 0.014, 0.018], 0.04)(at),
      ...pair((s) => ({ role: 'horn', size: [0.018, 0.09, 0.018], at: [s * 0.018, at.head[1] + 0.035, at.head[2] - 0.03] })),
    ],
  },
  lizard: {
    long: 0.2, high: 0.045, wide: 0.08, legs: 0.03, thick: 0.022, neck: [0.02, 1.3, 0.045], head: [0.055, 0.04, 0.085], tail: [0.03, 0.17, 0.12],
  },
}; // prettier-ignore

// Turns [y, z] round a pivot, tipping what stands up forward.
export const tipped = ([y, z], [py, pz], a) => [
  py + (y - py) * Math.cos(a) - (z - pz) * Math.sin(a),
  pz + (z - pz) * Math.cos(a) + (y - py) * Math.sin(a),
];
// The corners of a part seen from the side, [up, forward] each, its neck bent down by `bend`.
function cornersOf(part, bend) {
  const [, h, l] = part.size.map((v) => v / 2);
  return [-1, 1].flatMap((v) =>
    [-1, 1].map((u) => {
      const own = tipped([part.at[1] + v * h, part.at[2] + u * l], part.at.slice(1), part.tilt ?? 0);
      return part.joint === 'neck' ? tipped(own, part.pivot.slice(1), bend) : own;
    }),
  );
}
// How far this body's neck bends until its mouth is in the grass.
function grazingBend(parts, lean) {
  const onNeck = parts.filter((p) => p.joint === 'neck');
  const isAboveGround = (bend) => onNeck.every((p) => cornersOf(p, bend).every(([up]) => up > 0));
  let bend = 0;
  while (bend < NOSE_DOWN - lean && isAboveGround(bend + 0.05)) bend += 0.05;
  return bend;
}

// How they live: herd [fewest, most], paces in tiles a second, `shy`: tiles they let a person come near, `coats`.
const WAYS = {
  deer: {
    herd: [3, 5],
    walk: 0.45,
    run: 3.2,
    shy: 5,
    coats: ['#a8703f', '#94602f', '#b98250'],
    horn: '#d9c7a0',
  },
  rabbit: { herd: [2, 4], walk: 0.5, run: 3, shy: 3.5, coats: ['#a89478', '#8c7a62', '#cfc3b0'], hops: true },
  camel: { herd: [2, 4], walk: 0.4, run: 2.4, shy: 2.5, coats: ['#c79a5c', '#b8884a', '#d3ab72'] },
  wolf: { herd: [2, 4], walk: 0.6, run: 3.2, shy: 4, coats: ['#8b8f96', '#6f747c', '#a5a8ac'] },
  boar: {
    herd: [2, 5],
    walk: 0.45,
    run: 2.8,
    shy: 3,
    coats: ['#5b4636', '#6b5444', '#4a3a2e'],
    horn: '#efe6cf',
  },
  goat: {
    herd: [3, 5],
    walk: 0.45,
    run: 2.6,
    shy: 3.5,
    coats: ['#e6e0d2', '#cbbfa8', '#8d7a63'],
    horn: '#6a5f52',
  },
  lizard: { herd: [2, 3], walk: 0.5, run: 2.6, shy: 2.5, coats: ['#7a5a48', '#8f4a38', '#5c5048'] },
};
export const ANIMALS = Object.fromEntries(
  Object.entries(BODIES).map(([kind, body]) => {
    const parts = fourLegged(body);
    const bend = grazingBend(parts, body.neck[1]);
    const along = parts.flatMap((p) => [...cornersOf(p, 0), ...cornersOf(p, bend)]).map(([, z]) => z);
    const [back, front] = [Math.min(...along), Math.max(...along)];
    const middle = (back + front) / 2;
    for (const p of parts) {
      p.at = [p.at[0], p.at[1], p.at[2] - middle];
      if (p.pivot) p.pivot = [p.pivot[0], p.pivot[1], p.pivot[2] - middle];
    }
    const tall = Math.max(...parts.map((p) => p.at[1] + p.size[1] / 2));
    return [kind, { ...WAYS[kind], parts, reach: (front - back) / 2, half: body.wide / 2, tall, bend }];
  }),
);

// Who lives where: the kinds of a biome and its herds [fewest, most]. Hard lands have few, and odd ones.
const FAUNA = {
  temperate: { kinds: ['deer', 'rabbit', 'boar'], herds: [1, 3] },
  desert: { kinds: ['camel', 'lizard'], herds: [1, 2] },
  snowy: { kinds: ['wolf', 'rabbit', 'deer'], herds: [1, 2], coats: { rabbit: ['#f2f4f6', '#e4e8ec'] } },
  tropical: { kinds: ['boar', 'deer', 'lizard'], herds: [1, 3], coats: { lizard: ['#4f9a4a', '#3f8a6a'] } },
  alpine: { kinds: ['goat', 'rabbit', 'wolf'], herds: [1, 3] },
  beach: { kinds: ['goat', 'rabbit', 'lizard'], herds: [1, 2] },
  volcanic: { kinds: ['lizard'], herds: [0, 1] },
  toxic: {
    kinds: ['boar', 'lizard'],
    herds: [0, 1],
    coats: { boar: ['#7f6aa0', '#6a8a4a'], lizard: ['#a8c040'] },
  },
  crystal: { kinds: ['deer'], herds: [0, 2], coats: { deer: ['#c9b6ea', '#a9d4e6'] }, horn: '#7fe0e8' },
};
export const faunaOf = (biome) => FAUNA[biome] ?? FAUNA.temperate;
