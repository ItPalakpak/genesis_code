// How a highway gets round a mountain (game/highways.js): from where it meets the foot, a shortest path round and back
// onto its own line on the far side, on one level. The path runs on a lattice laid along the highway's line, so it is
// made of straight pieces and quarter curves only. Planet-wide tiles throughout; gx may run on past the planet's width.
export const TURN_R = 8; // tiles: the radius of a detour's curves
const STEP = 20; // tiles between lattice points: room for a curve at both ends of a side and a straight between
const TURN_COST = 15; // extra per curve, so a detour has few
const FIRST_TURN = [4, 8, 12, 16, 24, 34, 48]; // how far before the foot it may leave its line
const SAMPLE = 0.5; // tiles between a curve's points
const longest = (gap) => 2.5 * gap + 300; // a longer way round is not worth building

const right = ([dx, dy]) => [-dy, dx];
const back = ([dx, dy]) => [-dx, -dy];

// The quarter curve at lattice point `at`, coming in along `u` and leaving along `v`: points from TURN_R before it to
// TURN_R after, each { gx, gy, h, rx, ry } with (rx, ry) pointing to the driver's right.
function curveAt(at, u, v, h) {
  const n = Math.ceil((TURN_R * Math.PI) / 2 / SAMPLE);
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((Math.PI / 2) * i) / n;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const [rx, ry] = right([u[0] * cos + v[0] * sin, u[1] * cos + v[1] * sin]);
    return {
      gx: at.gx + TURN_R * (-u[0] * (1 - sin) + v[0] * (1 - cos)),
      gy: at.gy + TURN_R * (-u[1] * (1 - sin) + v[1] * (1 - cos)),
      h,
      rx,
      ry,
    };
  });
}

// The straight piece from a to b along `u`.
function straight(a, b, u, h) {
  const length = Math.abs(b.gx - a.gx) + Math.abs(b.gy - a.gy);
  const n = Math.max(1, Math.ceil(length));
  const [rx, ry] = right(u);
  return Array.from({ length: n + 1 }, (_, i) => ({
    gx: a.gx + ((b.gx - a.gx) * i) / n,
    gy: a.gy + ((b.gy - a.gy) * i) / n,
    h,
    rx,
    ry,
  }));
}

// Every so many points of a piece, its ends included: enough to check where it runs.
const some = (points, every) => points.filter((_, i) => i % every === 0 || i === points.length - 1);

// The shortest way over the lattice from `start` on the line, leaving it at once, to a point on it where `mayEnd` lets
// the highway carry on, at least `ahead` tiles along (A*): its corner points [{ gx, gy, u, v }] (headings in and out), or null. `cost` is its length.
function search(start, forward, clear, mayEnd, ahead, limit) {
  const side = right(forward);
  const dirs = [forward, side, back(forward), back(side)];
  const place = (i, j) => ({
    gx: start.gx + STEP * (side[0] * i + forward[0] * j),
    gy: start.gy + STEP * (side[1] * i + forward[1] * j),
  });
  const bends = (at, d, out) => some(curveAt(at, dirs[d], dirs[out], 0), 4).every((p) => clear(p, false));
  const runs = (a, b, d) => some(straight(a, b, dirs[d], 0), 2).every((p) => clear(p, true));
  // the least there is still to drive: back to the line, and along it past the mountain
  const toGo = (i, j) => STEP * Math.abs(i) + Math.max(0, ahead - STEP * j);
  const best = new Map([['0,0,0', { i: 0, j: 0, d: 0, cost: 0, reach: 0, from: null }]]);
  const open = [...best.values()];
  while (open.length) {
    let k = 0;
    for (let n = 1; n < open.length; n++) if (open[n].reach < open[k].reach) k = n;
    const s = open.splice(k, 1)[0];
    if (s.done) continue;
    s.done = true;
    const at = place(s.i, s.j);
    if (s.i === 0 && s.d % 2 && mayEnd(at) && bends(at, s.d, 0)) {
      const corners = [{ ...at, u: dirs[s.d], v: forward }];
      for (let n = s; n.from; n = n.from)
        if (n.d !== n.from.d) corners.push({ ...place(n.from.i, n.from.j), u: dirs[n.from.d], v: dirs[n.d] });
      return { corners: corners.reverse(), cost: s.cost };
    }
    for (let out = 0; out < 4; out++) {
      if (out === (s.d + 2) % 4 || (!s.from && out === 0)) continue; // no turning back; the line itself is blocked
      const turn = out !== s.d;
      const cost = s.cost + STEP + (turn ? TURN_COST : 0);
      const [i, j] = [s.i + [0, 1, 0, -1][out], s.j + [1, 0, -1, 0][out]];
      const key = `${i},${j},${out}`;
      const known = best.get(key);
      const reach = cost + toGo(i, j);
      if (reach > limit || (known && known.cost <= cost)) continue;
      if ((turn && !bends(at, s.d, out)) || !runs(at, place(i, j), out)) continue;
      const next = { i, j, d: out, cost, reach, from: s };
      best.set(key, next);
      open.push(next);
    }
  }
  return null;
}

// The way round for a highway on `axis` along `centre`: its line is blocked from `from.edge` to `to.edge`, and it may
// give up at most `room` tiles of its line before and after that. `clear(point, straight)` says whether its
// deck fits at a planet-wide point, on a straight piece or a curve. Returns { pieces, start, end } or null: pieces { kind: 'straight' | 'curve', u, v, samples } in
// driving order, `start` and `end` where the highway's own line stops and begins again.
export function wayRound({ axis, centre, from, to, level, clear }) {
  const ns = axis === 'ns';
  const forward = ns ? [0, 1] : [1, 0];
  const pointAt = (along) => (ns ? { gx: centre, gy: along } : { gx: along, gy: centre });
  const alongOf = (p) => (ns ? p.gy : p.gx);
  const mayEnd = (p) => {
    const past = alongOf(p) - to.edge;
    return past > 0 && past + TURN_R + 2 <= to.room;
  };
  let found = null;
  for (const inset of FIRST_TURN) {
    if (inset + TURN_R + 2 > from.room) break;
    const limit = found ? found.cost - 1 : longest(to.edge - from.edge);
    found =
      search(pointAt(from.edge - inset), forward, clear, mayEnd, to.edge - from.edge + inset, limit) ?? found;
  }
  if (!found) return null;
  const pieces = [];
  let last = null;
  for (const { u, v, ...at } of found.corners) {
    const curve = curveAt(at, u, v, level);
    if (last) pieces.push({ kind: 'straight', u, v: u, samples: straight(last, curve[0], u, level) });
    pieces.push({ kind: 'curve', u, v, samples: curve });
    last = curve.at(-1);
  }
  return { pieces, start: alongOf(pieces[0].samples[0]), end: alongOf(last) };
}
