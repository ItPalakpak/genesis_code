// Designed buildings: street structure types (structures.js) that are never drawn twice the same. Each one picks its
// genes from the lot's own seeded stream: how its mass steps back on the way up, what its walls are clad in, the bands
// and fins on them, a podium under it, and what crowns it. A dozen genes with a few choices each, on lots of every size
// and in every colour the builder picks, make more designs than any city will ever show. The kinds follow buildings
// people really put up (office towers, hotels, flats, malls, concert halls, casinos, museums, cinemas, convention
// halls), and all of them build through the builder's engineering (`b.storeys`, `b.shaft`, `b.footing`), so they stand
// up by the same rules as every other street structure: structures.test.js checks them on every lot they fit.
// Units: blocks (one 3 m storey), lot { x, y, w, h } with its pavement taken off.

const EPS = 1e-6;
const pick = (r, list) => list[Math.floor(r() * list.length)];
const between = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const halves = (v) => Math.floor(v * 2 + EPS) / 2;

// What a tall building's walls can be clad in (structures.js PARTS); glass and metal curtain walls need a frame round a
// stiff core, the others are cladding on a frame too.
export const FACADES = [
  'glass',
  'glass',
  'tint',
  'tint',
  'wall',
  'stone',
  'plaster',
  'metal',
  'brick',
  'copper',
];
// What can crown a tower, and how many blocks each adds on top (the storeys are worked out with it, so the whole
// building stays within its slenderness).
export const CROWNS = {
  parapet: () => 0.5,
  spire: () => 3,
  helipad: () => 0.5,
  lantern: () => 2.25,
  stepped: (width) => Math.min(1.5, Math.floor(width) / 2),
  dome: (width) => Math.max(0.5, halves(width / 2 - 0.5)) + 0.5,
  fins: () => 1.5,
  pitched: (width, depth) => halves(depth / 2) + 0.5,
};
const CROWN_NAMES = Object.keys(CROWNS);

// A ring of cubes round [x0,x1)×[z0,z1) on level y: a parapet, a balcony rail, a planter.
function rim(b, x0, x1, z0, z1, y, part, s = 0.25) {
  const [nx, nz] = [Math.round((x1 - x0) / s), Math.round((z1 - z0) / s)];
  for (let i = 0; i < nx; i++)
    for (let k = 0; k < nz; k++)
      if (!i || !k || i === nx - 1 || k === nz - 1) b.add(x0 + (i + 0.5) * s, y, z0 + (k + 0.5) * s, s, part);
}

// Strips of cubes proud of a box's faces: `along` faces 'x' (the north and south ones), 'z' or both; every `every`
// storeys from y0 to y1. Balconies and planters stand out a quarter block, inside the lot.
function faceStrips(b, { x0, x1, z0, z1 }, y0, y1, every, part, faces = 'both') {
  for (let y = y0; y < y1 - EPS; y += every) {
    if (faces !== 'z')
      for (let u = x0 + 0.125; u < x1 - EPS; u += 0.25) {
        b.add(u, y, z0 - 0.125, 0.25, part);
        b.add(u, y, z1 + 0.125, 0.25, part);
      }
    if (faces !== 'x')
      for (let v = z0 + 0.125; v < z1 - EPS; v += 0.25) {
        b.add(x0 - 0.125, y, v, 0.25, part);
        b.add(x1 + 0.125, y, v, 0.25, part);
      }
  }
}

// One stage of a tower: a braced shaft for curtain walls, plain walls with floor bands for the others, and fins.
function stage(b, box, y0, y1, facade, genes) {
  const { x0, x1, z0, z1 } = box;
  if (['glass', 'tint', 'metal'].includes(facade)) b.shaft(x0, x1, y0, y1, z0, z1, facade);
  else b.box(x0, x1, y0, y1, z0, z1, facade);
  if (genes.bands)
    for (let y = y0 + genes.bands; y < y1 - 0.5; y += genes.bands)
      b.box(x0, x1, y, y + 0.25, z0, z1, genes.trim, 0.25);
  if (genes.fins)
    for (const [fx, fz] of [
      [(x0 + x1) / 2, z0 + 0.125],
      [(x0 + x1) / 2, z1 - 0.125],
      [x0 + 0.125, (z0 + z1) / 2],
      [x1 - 0.125, (z0 + z1) / 2],
    ])
      b.column(fx, fz, y0, y1, genes.trim, 0.25);
}

// The crown on a roof [x0,x1)×[z0,z1) at level `top`.
function crown(b, kind, { x0, x1, z0, z1 }, top, genes) {
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const [wide, deep] = [x1 - x0, z1 - z0];
  const width = Math.min(wide, deep);
  switch (kind) {
    case 'parapet':
      rim(b, x0, x1, z0, z1, top, 'stone', 0.5);
      break;
    case 'spire':
      rim(b, x0, x1, z0, z1, top, genes.trim, 0.25);
      b.column(cx, cz, top, top + 2.75, 'metal', 0.25);
      b.add(cx, top + 2.75, cz, 0.25, 'lamp');
      break;
    case 'helipad':
      b.box(x0, x1, top, top + 0.25, z0, z1, 'dark', 0.25);
      if (width >= 2) b.ring(cx, cz, width / 2 - 0.5, top + 0.25, top + 0.5, 'white', 0.25);
      break;
    case 'lantern': {
      const inset = width >= 2.5 ? 0.5 : 0.25;
      b.box(x0 + inset, x1 - inset, top, top + 1.5, z0 + inset, z1 - inset, 'glass', 0.25);
      b.box(x0 + inset, x1 - inset, top + 1.5, top + 1.75, z0 + inset, z1 - inset, 'glow', 0.25);
      b.column(cx, cz, top + 1.75, top + 2.25, 'dark', 0.25);
      break;
    }
    case 'stepped': {
      let k = 0;
      for (; k < CROWNS.stepped(width) - EPS && x0 + k < x1 - k - 0.5 && z0 + k < z1 - k - 0.5; k += 0.5)
        b.box(
          x0 + k,
          x1 - k,
          top + k,
          top + k + 0.5,
          z0 + k,
          z1 - k,
          genes.trim === 'gold' ? 'gold' : 'stone',
          0.5,
        );
      break;
    }
    case 'dome': {
      const rad = Math.max(0.5, halves(width / 2 - 0.5));
      b.box(cx - rad, cx + rad, top, top + 0.5, cz - rad, cz + rad, 'stone', 0.5);
      b.dome(cx, cz, rad, top + 0.5, pick(genes.r, ['gold', 'copper', 'glass', 'metal']), 0.5);
      break;
    }
    case 'fins':
      for (const fx of [x0 + 0.125, x1 - 0.125])
        for (const fz of [z0 + 0.125, z1 - 0.125]) b.column(fx, fz, top, top + 1.5, genes.trim, 0.25);
      rim(b, x0, x1, z0, z1, top, 'glow', 0.25);
      break;
    case 'pitched':
      b.pitched(x0, x1, z0, z1, top, 'roof', 0.5);
      break;
  }
}

// How a tower's mass steps in on its way up: share of the height each stage takes and how far each steps in.
function setbacksOf(r, width) {
  const most = Math.max(0, Math.floor((width - 1.5) / 1 + EPS)); // each stage at least 1.5 wide
  const count = Math.min(most, pick(r, [0, 0, 1, 1, 2, 3]));
  const shares = pick(r, [
    [0.55, 0.25, 0.12, 0.08],
    [0.4, 0.3, 0.2, 0.1],
    [0.7, 0.15, 0.1, 0.05],
  ]);
  return { count, shares: shares.slice(0, count + 1), step: 0.5 };
}

// A tower on [x0,x1)×[z0,z1) from level `base` up: genes from r, `want` storeys at most, crown kind; `flat` keeps
// its walls straight up (no setbacks). Returns the top (where the crown sits) and the top stage's box.
function tower(
  b,
  box,
  base,
  r,
  { want, facade, system = 'tube', crownKind = pick(r, CROWN_NAMES), flat = false },
) {
  const [wide, deep] = [box.x1 - box.x0, box.z1 - box.z0];
  const width = Math.min(wide, deep);
  const genes = {
    r,
    trim: pick(r, ['metal', 'stone', 'dark', 'white', 'gold', 'copper']),
    bands: pick(r, [0, 0, 2, 3, 4]),
    fins: width >= 2 && r() < 0.35,
  };
  const back = setbacksOf(r, width);
  // fewer setbacks where the storeys are too few for them: each stage three storeys at least
  let count = flat ? 0 : back.count;
  let storeys;
  for (; ; count--) {
    const inset = 2 * back.step * count;
    const crownH = CROWNS[crownKind](width - inset, Math.max(wide, deep) - inset);
    storeys = b.storeys(system, want, width, base + crownH);
    if (count <= 0 || storeys >= 3 * (count + 1)) break;
  }
  const shares = back.shares.slice(0, count + 1);
  const total = shares.reduce((a, s) => a + s, 0);
  let level = base;
  let now = { ...box };
  for (const [k, share] of shares.entries()) {
    const isLast = k === shares.length - 1;
    const left = shares.length - 1 - k; // stages still to come, three storeys each at least
    const tall = isLast
      ? base + storeys - level
      : Math.max(1, Math.min(Math.round((storeys * share) / total), base + storeys - level - 3 * left));
    stage(b, now, level, level + tall, facade, genes);
    level += tall;
    if (isLast) break;
    const s = back.step;
    now = { x0: now.x0 + s, x1: now.x1 - s, z0: now.z0 + s, z1: now.z1 - s };
  }
  crown(b, crownKind, now, level, genes);
  return { top: level, box: now };
}

const lotBox = ({ x, y, w, h }, inset = 0) => ({
  x0: x + inset,
  x1: x + w - inset,
  z0: y + inset,
  z1: y + h - inset,
});
// A canopy a quarter block proud over the front door, just above head height: a hotel's, a casino's marquee.
function canopy(b, { x0, x1, z0, z1 }, front, part, y = 1) {
  const along = front === 'n' || front === 's';
  const [a0, a1] = along ? [x0, x1] : [z0, z1];
  const middle = (a0 + a1) / 2;
  const half = Math.min(1, (a1 - a0) / 2);
  const out = { n: z0 - 0.125, s: z1 + 0.125, w: x0 - 0.125, e: x1 + 0.125 }[front];
  for (let u = middle - half + 0.125; u < middle + half - EPS; u += 0.25)
    along ? b.add(u, y, out, 0.25, part) : b.add(out, y, u, 0.25, part);
}

export const DESIGNED = {
  // A skyscraper on its lot: setbacks, cladding, bands, fins and a crown all picked afresh.
  officeTower: {
    fits: (w, h) => Math.min(w, h) >= 1.5,
    build(b, lot, r) {
      const width = Math.min(lot.w, lot.h);
      const podium = width >= 2.5 && r() < 0.5 ? between(r, 1, 2) : 0;
      const box = lotBox(lot, podium ? 0.5 : 0);
      if (podium) {
        b.box(lot.x, lot.x + lot.w, 0, podium, lot.y, lot.y + lot.h, pick(r, ['stone', 'glass', 'plaster']));
        b.footing(lot.x, lot.x + lot.w, lot.y, lot.y + lot.h);
      } else b.footing(box.x0, box.x1, box.z0, box.z1);
      tower(b, box, podium, r, { want: between(r, 10, 40), facade: pick(r, FACADES) });
    },
  },
  // A hotel: a podium of lobby and ballrooms, a slab of rooms with balconies, a pool and the hotel's name on the roof.
  hotel: {
    fits: (w, h) => Math.min(w, h) >= 2,
    build(b, lot, r) {
      const { x, y, w, h } = lot;
      const podium = between(r, 2, 3); // the canopy over the door hangs on its wall
      b.box(x, x + w, 0, podium, y, y + h, pick(r, ['stone', 'plaster', 'glass']));
      b.footing(x, x + w, y, y + h);
      canopy(b, lotBox(lot), b.front, pick(r, ['gold', 'accent', 'metal']));
      const along = w >= h;
      const across = along ? h : w;
      const deep = Math.max(1.5, halves(across * 0.6));
      const mid = (along ? y + h / 2 : x + w / 2) - deep / 2;
      const slab = along
        ? { x0: x + 0.5 * (w >= 3), x1: x + w - 0.5 * (w >= 3), z0: mid, z1: mid + deep }
        : { x0: mid, x1: mid + deep, z0: y + 0.5 * (h >= 3), z1: y + h - 0.5 * (h >= 3) };
      const rooms = b.storeys('frame', between(r, 6, 24), deep, podium + 1);
      const body = pick(r, ['plaster', 'white', 'glass', 'tint', 'wall', 'brick']);
      if (['glass', 'tint'].includes(body))
        b.shaft(slab.x0, slab.x1, podium, podium + rooms, slab.z0, slab.z1, body);
      else b.box(slab.x0, slab.x1, podium, podium + rooms, slab.z0, slab.z1, body);
      if (r() < 0.7) faceStrips(b, slab, podium + 1, podium + rooms, 1, pick(r, ['white', 'metal', 'glass']), along ? 'x' : 'z'); // prettier-ignore
      const top = podium + rooms;
      rim(b, slab.x0, slab.x1, slab.z0, slab.z1, top, 'glass', 0.25); // a glass rail round the roof deck
      if (Math.min(slab.x1 - slab.x0, slab.z1 - slab.z0) >= 1.5)
        b.box(slab.x0 + 0.5, slab.x1 - 0.5, top, top + 0.25, slab.z0 + 0.5, slab.z1 - 0.5, 'water', 0.25); // the pool
      // the hotel's name, lit, on a frame along the roof's edge
      const sign = along ? [slab.x0 + 0.25, slab.x1 - 0.25, slab.z0, slab.z0 + 0.25] : [slab.x0, slab.x0 + 0.25, slab.z0 + 0.25, slab.z1 - 0.25]; // prettier-ignore
      b.box(sign[0], sign[1], top + 0.25, top + 0.75, sign[2], sign[3], 'glow', 0.25);
      // the podium's roof: a garden or a terrace
      if (r() < 0.5) {
        const inner = lotBox(lot, 0.25);
        rim(b, inner.x0, inner.x1, inner.z0, inner.z1, podium, 'grass', 0.25);
      }
    },
  },
  // Flats: storeys of homes with balconies on the street side, a pitched roof or a flat one with water tanks.
  apartments: {
    fits: (w, h) => Math.min(w, h) >= 1.5 && Math.max(w, h) >= 2,
    build(b, lot, r) {
      const box = lotBox(lot, 0.25);
      const width = Math.min(lot.w, lot.h) - 0.5;
      const pitchedRoof = r() < 0.4;
      const roofH = pitchedRoof ? halves((box.z1 - box.z0) / 2) + 0.5 : 1;
      const floors = b.storeys(pick(r, ['frame', 'masonry']), between(r, 3, 14), width, roofH);
      const body = pick(r, ['plaster', 'plaster', 'brick', 'wall', 'stone', 'white']);
      b.box(box.x0, box.x1, 0, floors, box.z0, box.z1, body);
      b.footing(box.x0, box.x1, box.z0, box.z1);
      const faces = b.front === 'n' || b.front === 's' ? 'x' : 'z';
      faceStrips(b, box, 1, floors, pick(r, [1, 1, 2]), pick(r, ['white', 'metal', 'wood', 'accent']), faces);
      if (pitchedRoof) b.pitched(box.x0, box.x1, box.z0, box.z1, floors, 'roof', 0.5);
      else {
        rim(b, box.x0, box.x1, box.z0, box.z1, floors, 'stone', 0.25);
        const [cx, cz] = [(box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2];
        b.box(cx - 0.25, cx + 0.25, floors, floors + 0.75, cz - 0.25, cz + 0.25, 'metal', 0.25); // water tank
        b.box(
          box.x0 + 0.25,
          box.x0 + 0.75,
          floors,
          floors + 0.75,
          box.z0 + 0.25,
          box.z0 + 0.75,
          'dark',
          0.25,
        ); // the stairs' way out
      }
    },
  },
  // A shopping mall: a few tall storeys round a glass atrium, its name lit along the top.
  mall: {
    fits: (w, h) => Math.min(w, h) >= 3,
    build(b, lot, r) {
      const { x, y, w, h } = lot;
      const floors = between(r, 2, 3);
      const body = pick(r, ['plaster', 'stone', 'tint', 'white']);
      b.box(x, x + w, 0, floors, y, y + h, body);
      b.footing(x, x + w, y, y + h);
      canopy(b, lotBox(lot), b.front, 'accent');
      rim(b, x, x + w, y, y + h, floors - 0.5, 'glow', 0.25); // the band of lit signs
      const [cx, cz] = [x + w / 2, y + h / 2];
      const rad = Math.max(1, halves(Math.min(w, h) / 2 - 0.5));
      if (r() < 0.5) b.dome(cx, cz, rad, floors, 'glass', 0.5);
      else b.pitched(cx - rad, cx + rad, cz - rad, cz + rad, floors, 'glass', 0.5); // a glass barrel roof
      for (const [ux, uz] of [
        [x + 0.5, y + 0.5],
        [x + w - 1, y + h - 1],
      ])
        b.box(ux, ux + 0.5, floors, floors + 0.5, uz, uz + 0.5, 'metal', 0.25); // the air plant on the roof
    },
  },
  // A concert hall: a stone podium under overlapping white shells, each a vault rising from the one before.
  concertHall: {
    fits: (w, h) => Math.min(w, h) >= 3 && Math.max(w, h) >= 3.5,
    build(b, lot, r) {
      const { x, y, w, h } = lot;
      b.box(x, x + w, 0, 1, y, y + h, pick(r, ['stone', 'plaster', 'glass']));
      b.footing(x, x + w, y, y + h);
      const along = w >= h;
      const [len, across] = along ? [w, h] : [h, w];
      const shells = between(r, 2, 3);
      const part = pick(r, ['white', 'white', 'glass', 'copper']);
      for (let k = 0; k < shells; k++) {
        const rad = Math.max(1, halves(across / 2 - 0.5 - k * 0.5));
        const s = 0.5 + rad + (k * (len - 2 * rad - 1)) / Math.max(1, shells - 1);
        const [cx, cz] = along ? [x + s, y + h / 2] : [x + w / 2, y + s];
        b.dome(cx, cz, rad, 1, part, 0.5);
      }
    },
  },
  // A casino or entertainment palace: a tinted or golden tower ringed with neon, a marquee, a lit crown.
  casino: {
    fits: (w, h) => Math.min(w, h) >= 2,
    build(b, lot, r) {
      const { x, y, w, h } = lot;
      const box = lotBox(lot, Math.min(w, h) >= 3 ? 0.5 : 0);
      b.box(x, x + w, 0, 2, y, y + h, pick(r, ['gold', 'accent', 'stone'])); // the gaming floors, the marquee on their wall
      b.footing(x, x + w, y, y + h);
      canopy(b, lotBox(lot), b.front, 'glow');
      const width = Math.min(box.x1 - box.x0, box.z1 - box.z0);
      const crownKind = pick(r, ['dome', 'lantern', 'fins', 'spire']);
      const floors = b.storeys('tube', between(r, 5, 18), width, 2 + CROWNS[crownKind](width, width));
      const facade = pick(r, ['tint', 'gold', 'glass', 'metal']);
      if (facade === 'gold') b.box(box.x0, box.x1, 2, 2 + floors, box.z0, box.z1, 'gold');
      else b.shaft(box.x0, box.x1, 2, 2 + floors, box.z0, box.z1, facade);
      for (let level = 4; level < 2 + floors; level += pick(r, [2, 3])) b.box(box.x0, box.x1, level, level + 0.25, box.z0, box.z1, 'glow', 0.25); // prettier-ignore
      crown(b, crownKind, box, 2 + floors, { r, trim: 'gold' });
    },
  },
  // A museum: a classical temple front (steps, a row of columns, a pediment) or a modern stack of offset boxes.
  museum: {
    fits: (w, h) => Math.min(w, h) >= 2,
    build(b, lot, r) {
      const { x, y, w, h } = lot;
      if (r() < 0.5) {
        const floors = between(r, 2, 3);
        b.box(x, x + w, 0, 0.5, y, y + h, 'stone', 0.5); // the steps' platform
        b.box(x + 0.5, x + w - 0.5, 0.5, floors, y + 0.5, y + h - 0.5, 'stone');
        for (let u = x + 0.25; u < x + w - EPS; u += 1) {
          b.column(u, y + 0.25, 0.5, floors, 'white', 0.25); // the colonnade all round the hall
          b.column(u, y + h - 0.25, 0.5, floors, 'white', 0.25);
        }
        b.box(x, x + w, floors, floors + 0.5, y, y + h, 'stone', 0.5); // the entablature on the columns
        b.pitched(x, x + w, y, y + h, floors + 0.5, 'stone', 0.5);
        return;
      }
      // modern: each box sits across the one below, overhanging by one block at most
      let level = 0;
      let box = lotBox(lot, Math.min(w, h) >= 3 ? 0.5 : 0);
      const parts = ['white', 'metal', 'glass', 'stone', 'copper'];
      for (let k = 0; k < between(r, 2, 3); k++) {
        const tall = between(r, 1, 2);
        b.box(box.x0, box.x1, level, level + tall, box.z0, box.z1, pick(r, parts));
        if (!k) b.footing(box.x0, box.x1, box.z0, box.z1);
        level += tall;
        const onX = r() < 0.5;
        const room = Math.min(1, halves((onX ? box.x1 - box.x0 : box.z1 - box.z0) / 2)); // half on the one below
        const shift = pick(r, [-1, 1]) * pick(r, [0.5, room]);
        const moved = onX ? { ...box, x0: box.x0 + shift, x1: box.x1 + shift } : { ...box, z0: box.z0 + shift, z1: box.z1 + shift }; // prettier-ignore
        const inLot = moved.x0 >= x - EPS && moved.x1 <= x + w + EPS && moved.z0 >= y - EPS && moved.z1 <= y + h + EPS; // prettier-ignore
        if (inLot) box = moved;
      }
      rim(b, box.x0, box.x1, box.z0, box.z1, level, 'glass', 0.25);
    },
  },
  // A cinema: a plain hall with a tall lit sign on its front and a marquee over the doors.
  cinema: {
    fits: (w, h) => Math.min(w, h) >= 2,
    build(b, lot, r) {
      const { x, y, w, h } = lot;
      const floors = between(r, 2, 4);
      b.box(x, x + w, 0, floors, y, y + h, pick(r, ['plaster', 'wall', 'brick', 'dark']));
      b.footing(x, x + w, y, y + h);
      canopy(b, lotBox(lot), b.front, 'glow');
      const front = b.front ?? 's';
      const [cx, cz] = [x + w / 2, y + h / 2];
      const at = { n: [cx, y + 0.125], s: [cx, y + h - 0.125], w: [x + 0.125, cz], e: [x + w - 0.125, cz] }[
        front
      ];
      b.column(at[0], at[1], 1.5, floors + 1.5, 'glow', 0.25); // the lit upright sign
      rim(b, x, x + w, y, y + h, floors, 'accent', 0.25);
    },
  },
  // A convention hall: long and low, under a roof that rises and falls in waves along its length.
  conventionHall: {
    fits: (w, h) => Math.min(w, h) >= 3 && Math.max(w, h) >= 4,
    build(b, lot, r) {
      const { x, y, w, h } = lot;
      const along = w >= h;
      const hall = between(r, 2, 3);
      b.box(x, x + w, 0, hall, y, y + h, pick(r, ['glass', 'tint', 'stone']));
      b.footing(x, x + w, y, y + h);
      const len = along ? w : h;
      const waves = between(r, 1, 2);
      const lift = pick(r, [1, 1.5, 2]);
      const part = pick(r, ['metal', 'white', 'copper']);
      for (let s = 0; s < len - EPS; s += 0.5) {
        const rise = halves(lift * (0.5 + 0.5 * Math.sin((s / len) * waves * 2 * Math.PI))) + 0.5;
        if (along) b.box(x + s, x + s + 0.5, hall, hall + rise, y, y + h, part, 0.5);
        else b.box(x, x + w, hall, hall + rise, y + s, y + s + 0.5, part, 0.5);
      }
    },
  },
  // Stacked blocks of flats, each turned or shifted on the one below, terraces where they step.
  stackedFlats: {
    fits: (w, h) => Math.min(w, h) >= 2,
    build(b, lot, r) {
      const { x, y, w, h } = lot;
      let level = 0;
      const stacks = Math.floor(b.storeys('frame', between(r, 3, 6) * 2, Math.min(w, h) - 1, 0.25) / 2);
      const parts = ['white', 'plaster', 'wood', 'metal', 'brick', 'glass'];
      for (let k = 0; k < stacks; k++) {
        const turned = k % 2 === 1;
        // every other block runs the other way: as long as the lot, a little less deep
        const box =
          turned === w >= h
            ? { x0: x + 0.5, x1: x + w - 0.5, z0: y, z1: y + h }
            : { x0: x, x1: x + w, z0: y + 0.5, z1: y + h - 0.5 };
        b.box(box.x0, box.x1, level, level + 2, box.z0, box.z1, pick(r, parts));
        if (!k) b.footing(box.x0, box.x1, box.z0, box.z1);
        level += 2;
      }
      const [cx, cz] = [x + w / 2, y + h / 2];
      b.box(cx - 0.5, cx + 0.5, 0, level, cz - 0.5, cz + 0.5, 'stone'); // the stair core carries the floors' middles
      rim(b, x + 0.5, x + w - 0.5, y + 0.5, y + h - 0.5, level, 'grass', 0.25);
    },
  },
  // A green tower: planters round every other storey, so it is wrapped in plants up to the roof.
  gardenTower: {
    fits: (w, h) => Math.min(w, h) >= 2,
    build(b, lot, r) {
      const box = lotBox(lot, 0.25);
      b.footing(box.x0, box.x1, box.z0, box.z1);
      const { top, box: last } = tower(b, box, 0, r, {
        want: between(r, 8, 26),
        facade: pick(r, ['white', 'plaster', 'stone', 'glass']),
        system: 'frame',
        crownKind: pick(r, ['parapet', 'lantern', 'fins']),
        flat: true,
      });
      faceStrips(b, last, 2, top, 2, 'grass', 'both');
    },
  },
};
export const DESIGNED_TYPES = Object.keys(DESIGNED);
