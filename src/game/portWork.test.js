import { describe, it, expect } from 'vitest';
import { planetPorts, portLayout, portFittings, warehouse, portDepth, CRANE } from './ports.js';
import { windowBase } from './world.js';
import { berthVisit, turnAt, SHIPS, CYCLE, PERIOD } from './berths.js';
import { TIDE_MAX } from './tide.js';
import { portWork, workParts, WORK_KINDS, liftsOf, SEA } from './portWork.js';

// one port of every size and lie
const PORTS = new Map();
for (let i = 0; i < 60; i++)
  for (const p of planetPorts('p' + i))
    if (!PORTS.has(p.size + p.along)) PORTS.set(p.size + p.along, ['p' + i, p]);
const cases = [...PORTS.values()];
// the small port of a lake (real land only), one of each lie
const START = '12,8/25,14/19,9/23,12';
const LAKES = [[3, 7], [22, 10]].map(([x, y]) => windowBase(START, { x, y })).map((base) => [base, planetPorts(base).find((p) => p.size === 'lake')]); // prettier-ignore
const times = (step, until = PERIOD) => Array.from({ length: Math.floor(until / step) }, (_, k) => k * step);
const round = (x) => Math.round(x * 1000) / 1000;

// a thing's footprint [a0, a1, d0, d1] and heights, turned a quarter at most (or its bounds, on a bend)
const roomOf = (g) => {
  const parts = workParts(g.kind);
  const [l, w] = ['l', 'w'].map((k) => Math.max(...parts.map((q) => q[k])));
  const [c, s] = [Math.abs(Math.cos(g.heading)), Math.abs(Math.sin(g.heading))];
  const [ra, rd] = [(c * l + s * w) / 2, (s * l + c * w) / 2];
  const top = Math.max(...parts.map((q) => q.y + q.h / 2)) * (g.stretch ?? 1);
  return { a0: g.a - ra, a1: g.a + ra, d0: g.d - rd, d1: g.d + rd, y0: g.y, y1: g.y + top };
};
const EPS = 0.01;
const meet = (p, q) =>
  p.a0 < q.a1 - EPS && q.a0 < p.a1 - EPS && p.d0 < q.d1 - EPS && q.d0 < p.d1 - EPS && p.y0 < q.y1 - EPS && q.y0 < p.y1 - EPS; // prettier-ignore

describe('portWork', { timeout: 60_000 }, () => {
  it('tests all four kinds of port', () => expect(cases).toHaveLength(4));

  it('unloads and loads a container ship: every box taken off is brought back as another', () => {
    for (const [base, p] of cases.filter(([, q]) => q.size === 'full')) {
      const v = berthVisit(p, 0, 0);
      const { n, starts } = liftsOf(v);
      expect(n).toBeGreaterThanOrEqual(6);
      const aboard = (t) => portWork(p, base, t).filter((g) => g.kind === 'crate' && g.d > 0);
      expect(aboard(v.start + v.mooredAt)).toHaveLength(24);
      expect(aboard(v.start + starts(n) - 1)).toHaveLength(24 - 3 * n); // all off, nothing on the hook
      const after = aboard(v.start + v.castsOff + 5);
      expect(after).toHaveLength(24);
      const colours = (list) => list.map((g) => g.c).join();
      expect(colours(after)).not.toBe(colours(aboard(v.start + v.mooredAt)));
    }
  });

  it('empties a barge', () => {
    for (const [base, p] of cases) {
      const turn = portLayout(p).berths[0].visitors.lastIndexOf('barge');
      const v = berthVisit(p, 0, turn);
      const heap = (since) =>
        portWork(p, base, v.start + since).find((g) => g.kind === 'heap' && g.a < p.length / 2).stretch;
      expect(heap(v.mooredAt)).toBe(1);
      expect(heap(v.castsOff)).toBeLessThan(0.2);
    }
  });

  it('works only while the ship lies there, and is done before it casts off', () => {
    for (const [, p] of cases)
      for (let turn = 0; turn < 3; turn++) {
        const v = berthVisit(p, 0, turn);
        const { total, starts } = liftsOf(v);
        if (!total) continue; // a ferry: nothing for the cranes
        expect(starts(0)).toBeGreaterThan(v.mooredAt);
        expect(starts(total - 1) + 30).toBeLessThanOrEqual(v.castsOff);
      }
  });

  it('never lets two trucks, or a truck and anything standing, touch', () => {
    for (const [base, p] of cases) {
      const [w0, w1] = warehouse(p);
      const shed = -portDepth(p) + 6.5;
      const standing = portFittings(p, base).map((b) => ({
        a0: b.a - b.la / 2, a1: b.a + b.la / 2, d0: b.d - b.ld / 2, d1: b.d + b.ld / 2, y0: b.y, y1: b.y + b.h,
      })).filter((b) => b.y1 > 0.1 && !(b.d1 <= shed && b.a0 >= w0 - 0.5 && b.a1 <= w1 + 0.5)); // prettier-ignore
      let seen = 0;
      for (const t of times(0.5)) {
        const trucks = portWork(p, base, t).filter((g) => g.kind === 'truck').map(roomOf); // prettier-ignore
        seen += trucks.length;
        trucks.forEach((a, i) => {
          for (const b of trucks.slice(i + 1)) expect(meet(a, b), `t=${t}: two trucks`).toBe(false);
          for (const b of standing) if (meet(a, b)) expect.unreachable(`t=${t}: ${JSON.stringify([a, b])}`);
        });
      }
      expect(seen).toBeGreaterThan(100);
    }
  });

  it.each([
    ['middle', 0, 0.5],
    ['highest', TIDE_MAX, 1.5],
    ['lowest', -TIDE_MAX, 1.5],
  ])(
    'swings no load, hook or trolley through a crane, a stack or the cargo aboard: %s tide',
    (_, tide, step) => {
      // prettier-ignore
      for (const [base, p] of cases) {
      const standing = portFittings(p, base).map((b) => ({
        a0: b.a - b.la / 2, a1: b.a + b.la / 2, d0: b.d - b.ld / 2, d1: b.d + b.ld / 2, y0: b.y, y1: b.y + b.h,
      })); // prettier-ignore
      for (const t of times(step)) {
        const all = portWork(p, base, t, tide);
        const crates = all
          .filter((g) => g.kind === 'crate' && Math.abs(Math.sin(2 * g.heading)) < 1e-6)
          .map(roomOf); // not on a bend: its room is only its bounds there
        crates.forEach((a, i) => {
          for (const b of crates.slice(i + 1))
            if (meet(a, b)) expect.unreachable(`t=${t}: two boxes ${JSON.stringify([a, b])}`);
        });
        for (const g of all) {
          if (!['crate', 'ore', 'trolley', 'spreader', 'ropes'].includes(g.kind) || g.d < -11) continue;
          const room = roomOf(g);
          for (const b of standing)
            if (meet(room, b)) expect.unreachable(`t=${t}: ${g.kind} ${JSON.stringify([room, b])}`);
        }
      }
    }
    },
  );

  it('keeps each box moving smoothly: the hook never jumps', () => {
    for (const [base, p] of cases) {
      let before = null;
      for (const t of times(0.25)) {
        const hooks = portWork(p, base, t).filter((g) => g.kind === 'trolley');
        hooks.forEach((h, i) => before && expect(Math.abs(h.d - before[i].d), `t=${t}`).toBeLessThan(1.2));
        before = hooks;
      }
    }
  });

  it('lets people walk off a ferry, then on, only while its gangway is down', () => {
    for (const [base, p] of [...cases, ...LAKES]) {
      const i = portLayout(p).berths.length - 1;
      const headings = new Set();
      for (const t of times(1)) {
        const all = portWork(p, base, t);
        const people = all.filter((g) => g.kind === 'passenger');
        for (const g of people) headings.add(round(g.heading));
        if (people.length) expect(all.find((g) => g.kind === 'bridge').pitch).toBe(0);
        const v = berthVisit(p, i, turnAt(p, i, t));
        if (!SHIPS[v.kind].decks) expect(people).toEqual([]);
      }
      expect(headings.size).toBe(2);
    }
  });

  it('follows a ship up and down with the tide: its load, the hook that takes it, the arms and the gangway', () => {
    for (const [base, p] of cases) {
      const v = berthVisit(p, 0, 0);
      const { starts } = liftsOf(v);
      const pick = v.start + starts(0) + 4.5; // the hook has hold of the first load
      const at = (tide, kind, t = pick) => portWork(p, base, t, tide).filter((g) => g.kind === kind);
      const [low, high] = [-TIDE_MAX, TIDE_MAX];
      for (const kind of ['crate', 'heap'])
        at(low, kind).forEach((g, k) => {
          if (g.berth === 0) expect(at(high, kind)[k].y - g.y).toBeCloseTo(high - low, 8);
        });
      const hook = v.kind === 'barge' ? 'grab' : 'spreader';
      expect(at(high, hook)[0].y - at(low, hook)[0].y).toBeCloseTo(high - low, 8);
      expect(at(high, 'truck').map((g) => g.y)).toEqual(at(low, 'truck').map((g) => g.y));

      const last = portLayout(p).berths.length - 1;
      const visit = [0, 1, 2].map((turn) => berthVisit(p, last, turn)).find((q) => SHIPS[q.kind].decks);
      const busy = visit.start + visit.mooredAt + 60;
      for (const tide of [low, high]) {
        const [bridge] = at(tide, 'bridge', busy);
        expect(bridge.y + Math.sin(bridge.pitch) * 1.44).toBeCloseTo(at(0, 'bridge', busy)[0].y + tide, 8);
        for (const g of at(tide, 'passenger', busy)) if (g.d < -1) expect(g.y).toBe(bridge.y);
        if (last === 2)
          for (const arm of at(tide, 'arm', berthVisit(p, 1, 0).start + berthVisit(p, 1, 0).mooredAt + 60))
            expect(Math.sin(arm.pitch) * 3.9).toBeCloseTo(tide, 8);
      }
    }
  });

  it('has only the gangway and its people at work on a lake', () => {
    for (const [base, p] of LAKES) {
      const kinds = new Set(times(20).flatMap((t) => portWork(p, base, t).map((g) => g.kind)));
      expect([...kinds].sort()).toEqual(['bridge', 'passenger']);
    }
  });

  it('gives every thing at work a model, and reaches over the ship from under the boom', () => {
    const kinds = new Set(
      cases.flatMap(([base, p]) => times(20).flatMap((t) => portWork(p, base, t).map((g) => g.kind))),
    );
    expect([...kinds].sort()).toEqual([...WORK_KINDS].sort());
    for (const { hull, decks = 0 } of Object.values(SHIPS))
      expect(SEA + TIDE_MAX + hull + decks + 1.6).toBeLessThan(CRANE.boom);
    expect(PERIOD % CYCLE).toBe(0);
  });
});
