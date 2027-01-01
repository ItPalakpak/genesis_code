import { describe, it, expect } from 'vitest';
import {
  TIERS,
  tierLabel,
  duel,
  BASE,
  LAYERS,
  W,
  H,
  hs,
  rng,
  noise,
  gen,
  placeName,
  mk,
  roadAt,
  roadWidth,
  roadWidthAt,
  roadFloor,
  roadPos,
  cityStreetAt,
  CITY_EXTRA,
} from './world.js';
import { roadKind } from './roads.js';

// road/planet/18,12 lies in a city area of road/planet; road/planet/0,13 out in the country
const CITY_STREET = 'road/planet/18,12';
const CITY_PRINT = 2587093187;
const take = (r, n) => Array.from({ length: n }, r);

describe('hs and rng', () => {
  it('hs is standard 32-bit FNV-1a', () => {
    expect(hs('')).toBe(2166136261);
    expect(hs('a')).toBe(3826002220);
  });

  it('rng gives the same sequence for the same seed, inside [0, 1)', () => {
    const a = take(rng(42), 50);
    expect(take(rng(42), 50)).toEqual(a);
    expect(take(rng(43), 50)).not.toEqual(a);
    for (const v of a) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('noise changes as much from row to row as from column to column (no stripes)', () => {
    // At whole-number points noise returns its random lattice values; neighbours should differ like random pairs (~1/3).
    let down = 0;
    let across = 0;
    for (let y = 0; y < 20; y++)
      for (let x = 0; x < 20; x++) {
        down += Math.abs(noise('seed', x, y + 1, 1) - noise('seed', x, y, 1));
        across += Math.abs(noise('seed', x + 1, y, 1) - noise('seed', x, y, 1));
      }
    expect(down / 400).toBeGreaterThan(0.2);
    expect(across / 400).toBeGreaterThan(0.2);
  });

  it('gives planets land and sea that vary north to south, not only east to west', () => {
    const g = gen(1, '12,8/25,14/19,9/2,7'); // a planet that came out as vertical stripes
    let same = 0;
    for (let y = 2; y < H - 3; y++)
      for (let x = 0; x < W; x++) same += g[y * W + x].n === g[(y + 1) * W + x].n;
    expect(same / ((H - 5) * W)).toBeLessThan(0.9);
  });

  it('noise stays inside [0, 1]', () => {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const v = noise('seed', x, y, 6);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
  });
});

describe('gen', () => {
  it('builds a full grid of coloured, named tiles for every layer', () => {
    LAYERS.forEach((_, L) => {
      const g = gen(L, 'root');
      expect(g).toHaveLength(W * H);
      for (const tile of g) {
        expect(tile.c).toBeTruthy();
        expect(tile.n).toBeTruthy();
      }
    });
  });

  it('keeps the maps of every layer exactly as they are (if this fails on purpose, bump SAVE_VERSION)', () => {
    const prints = LAYERS.slice(0, 6).map((_, L) =>
      ['root', '12,8', 'a/b'].map((k) => hs(JSON.stringify(gen(L, k)))),
    );
    expect(prints).toEqual([
      [2247391925, 2357160044, 1756924025], // streets: random 16/32/64-tile blocks, main road every 8th (save v14)
      [2430361419, 1011884198, 3503533619],
      [3992983003, 1436707552, 814167260], // star systems: up to 100 bodies round the sun (save v55)
      [1988250278, 1785118434, 1620481296], // from here up: with hidden realms, anomalies and megastructures (save v52)
      [181892383, 1337721661, 4001393730],
      [3125350158, 4224494772, 789216583],
    ]);
  });

  it('keeps a city street exactly as it is (if this fails on purpose, bump SAVE_VERSION)', () => {
    // road/planet/18,12 is in one of the planet's city areas: its roads are a lane wider each side (save v18)
    expect(hs(JSON.stringify(gen(0, CITY_STREET)))).toBe(CITY_PRINT);
  });

  it('same seed gives the same map, a different seed a different one', () => {
    expect(gen(1, '12,8')).toEqual(gen(1, '12,8'));
    expect(gen(1, '12,8')).not.toEqual(gen(1, '25,14'));
  });
});

describe('names (golden values: these match the starting breadcrumb)', () => {
  it('keeps the starting place names stable', () => {
    expect(placeName(5, 'root')).toBe('Osmontian'); // the setting's name for the default world
    expect(placeName(5, 'mv2:root')).not.toBe('Osmontian');
    expect(placeName(4, '12,8')).toBe('Mardra Universe');
  });
});

describe('mk', () => {
  it('makes 3 different factions and 6 NPCs (10 on streets) within the layer tier band', () => {
    LAYERS.forEach((_, L) => {
      const v = mk(L, 'key' + L);
      expect(new Set(v.fac.map((f) => f.n)).size).toBe(3);
      expect(v.npcs).toHaveLength(L === 0 ? 10 : 6);
      for (const n of v.npcs) {
        expect(n.t).toBeGreaterThanOrEqual(BASE[L]);
        expect(n.t).toBeLessThanOrEqual(BASE[L] + 2);
      }
    });
  });

  it('gives streets ten people, the first six exactly as before streets had ten', () => {
    const v = mk(0, 'road/planet/3,5');
    expect(v.npcs).toHaveLength(10);
    expect(v.npcs.slice(0, 6).map((n) => [n.name, n.x, n.y, n.t, n.f, n.ps, n.st.pow])).toEqual([
      ['Lunthu', 9, 16, 3, 0, 'cultivation', 32],
      ['Exvivi', 9, 19, 3, 1, 'bloodline', 69],
      ['Vedra', 37, 24, 3, 2, 'system', 31],
      ['Kari', 29, 17, 2, 0, 'cultivation', 47],
      ['Viri', 21, 18, 2, 1, 'bloodline', 71],
      ['Orexri', 30, 23, 1, -1, 'system', 77],
    ]);
  });

  it('is deterministic for the same key', () => {
    expect(mk(2, 'a/b')).toEqual(mk(2, 'a/b'));
  });
});

describe('tiers', () => {
  it('follow the novel: 72 unique ids from Unawakened to Megaversal', () => {
    expect(TIERS).toHaveLength(72);
    expect(new Set(TIERS.map((t) => t.id)).size).toBe(TIERS.length);
    expect(tierLabel(0)).toBe('Unawakened level');
    expect(tierLabel(1)).toBe('F-Rank level');
    expect(tierLabel(TIERS.length - 1)).toBe('Megaversal level');
  });

  it('starts each layer at its tier from the novel', () => {
    expect(BASE.slice(0, 6).map(tierLabel)).toEqual([
      'F-Rank level',
      'Epic level',
      'World level',
      'Black Hole level',
      'Galaxy level',
      'Universal Filament level',
    ]);
  });

  it('gives every layer a rising base tier that leaves room for +2', () => {
    expect(BASE).toHaveLength(LAYERS.length);
    BASE.forEach((b, i) => {
      if (i) expect(b).toBeGreaterThan(BASE[i - 1]);
      expect(b + 2).toBeLessThan(TIERS.length);
    });
  });
});

describe('duel', () => {
  const rolls = [0, 0.1, 0.25, 0.5, 0.75, 0.99];

  it('a gap of 2+ tiers always wins, whatever the roll', () => {
    for (const r of rolls) {
      expect(duel(12, 10, r).aWins).toBe(true);
      expect(duel(10, 12, r).aWins).toBe(false);
    }
  });

  it('equal tiers: the roll decides (above 0.5 wins)', () => {
    expect(duel(10, 10, 0.49).aWins).toBe(false);
    expect(duel(10, 10, 0.5).aWins).toBe(false);
    expect(duel(10, 10, 0.51).aWins).toBe(true);
  });

  it('one tier up loses only on a low roll', () => {
    expect(duel(11, 10, 0.1).aWins).toBe(false);
    expect(duel(11, 10, 0.2).aWins).toBe(true);
  });

  it('marks gaps of 3+ as big, either way round', () => {
    expect(duel(13, 10, 0.5).big).toBe(true);
    expect(duel(10, 13, 0.5).big).toBe(true);
    expect(duel(12, 10, 0.5).big).toBe(false);
  });
});

describe('city roads', () => {
  const BASE_KEY = 'road/planet';
  const at = (key) =>
    key
      .slice(key.lastIndexOf('/') + 1)
      .split(',')
      .map(Number);

  it('gives city streets roads a lane wider each side: four-lane side streets, six-lane main roads', () => {
    const [px, py] = at(CITY_STREET);
    const [gx0, gy0] = [px * W, py * H];
    expect(cityStreetAt(BASE_KEY, gx0 + 5, gy0 + 5)).toBe(true);
    const widths = new Map(); // road index -> widths seen across the street
    for (let x = 0; x < W; x++) {
      const road = roadAt(gx0 + x, 'x', gy0 + H / 2, BASE_KEY);
      if (road) widths.set(road.index, road.width);
    }
    expect(widths.size).toBeGreaterThan(0);
    for (const [index, width] of widths) expect(width).toBe(roadWidth(index) + CITY_EXTRA);
    // the centre line stays where the plain road's is
    for (const index of widths.keys()) {
      const plain = roadAt(gx0 + 1, 'x');
      if (plain?.index !== index) continue;
      const city = roadAt(gx0 + 1, 'x', gy0 + H / 2, BASE_KEY);
      expect(city.start + city.width / 2).toBe(plain.start + plain.width / 2);
    }
  });

  it('keeps plain roads out in the country', () => {
    const [px, py] = at('road/planet/0,13');
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const [gx, gy] = [px * W + x, py * H + y];
        expect(roadAt(gx, 'x', gy, BASE_KEY)).toEqual(roadAt(gx, 'x'));
        expect(roadAt(gy, 'y', gx, BASE_KEY)).toEqual(roadAt(gy, 'y'));
      }
  });

  it('changes a road width only inside a junction box', () => {
    let changes = 0;
    for (let index = roadFloor(0, 'x'); index < roadFloor(W * W - 1, 'x'); index += 3)
      for (let u = 0; u < H * H - 1; u++) {
        const [a, b] = [roadWidthAt(index, 'x', u, BASE_KEY), roadWidthAt(index, 'x', u + 1, BASE_KEY)];
        if (a === b) continue;
        changes++;
        // the wider side of the change is a junction tile, on the road's outer column
        const [wide, widerAt] = a > b ? [a, u] : [b, u + 1];
        const start = roadPos(index, 'x') - (wide - 2) / 2;
        expect(roadKind(start, widerAt, BASE_KEY)?.dir).toBe('junction');
      }
    expect(changes).toBeGreaterThan(0);
  });
});
