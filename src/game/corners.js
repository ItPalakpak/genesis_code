// Gives the block corners of real junctions the land for a wide curve (Rex, 2026-12-29: buses and trucks turned awkwardly).
// Pure; realms.js runs it over each finished street map.
import {
  NAMES,
  SIDE_WIDTH,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  W,
  cityBase,
  roadFloor,
  roadPos,
  roadStartAt,
  roadWidthAt,
  streetFrame,
} from './world.js';
import { KERB_W, roadKind, stubTest } from './roads.js';
import { BIG_R, WIDE_R } from './cornerShape.js';
import { isRoundaboutSpot, ringOf } from './roundabouts.js';

const OPEN = [NAMES.grass, NAMES.bld, NAMES.sand];
const isPond = (cell) => cell?.n === NAMES.water && !cell.label; // its edge is filled in for a corner; the sea is labelled
const TAKEN = ['private', 'rampArm', 'rampWay', 'tex', 'camp', 'endsRoad'];
// The tiles a corner of radius r and its pavement take, as [a, b] steps away from the junction along either road.
const zoneOf = (r) =>
  Array.from({ length: r * r }, (_, n) => [n % r, Math.floor(n / r)]).filter(
    ([a, b]) => Math.hypot(r - a, r - b) > r - KERB_W - 0.05,
  );
const ZONES = new Map([WIDE_R, BIG_R].map((r) => [r, zoneOf(r)]));

// `cellAt(x, y)`: the ground there, past the street's edge too. Returns the map with, on the tiles of each wide corner, open ground and `corner`
// { x, y, dx, dy, r, lag, isMiddle, isRoad }: the point where the roads' edges meet, the way to it, the radius, whether this is the tile right
// at the junction, and whether its middle is on the road now. Where all corners of a junction have the room they are BIG_R, and the
// tiles of its roads carry `big`, their distance from it (0 … BIG_R − 1); else each is WIDE_R that can. `flat` { x, y, isVertical }: opposite a big
// corner, across the road, where there is no road to turn into: people cross there too.
export function widenCorners(g, seed, look, cellAt) {
  const frame = streetFrame(seed);
  const city = cityBase(frame);
  if (!city || g.some((cell) => cell.isWild || cell.label === 'trail')) return g;
  // a road that trimRoadStubs takes back to its last junction is no arm (Rex, 2026-12-31: corners stood round a road that was gone),
  // here or in the street next door, and its tiles are as free as the verge they become
  const isStub = stubTest(frame, cellAt);
  const kindAt = (x, y) =>
    cellAt(x, y)?.n === NAMES.road && !isStub(x, y) ? roadKind(frame.gx0 + x, frame.gy0 + y, city) : null;
  const isFree = (x, y) => {
    const cell = cellAt(x, y);
    if (cell?.n === NAMES.road && isStub(x, y)) return !TAKEN.some((key) => cell[key]);
    return (OPEN.includes(cell?.n) || isPond(cell)) && !TAKEN.some((key) => cell[key]);
  };
  const rows = g.length / W;
  // the islands down the middle of wide roads, where people can stand and nobody drives
  const out = g.map((cell, i) => {
    const kind =
      cell.n === NAMES.road ? roadKind(frame.gx0 + (i % W), frame.gy0 + Math.floor(i / W), city) : null;
    return kind?.isMedian ? { ...cell, isMedian: true } : cell;
  });
  const put = (x, y, fields) => {
    if (x < 0 || y < 0 || x >= W || y >= rows) return;
    out[y * W + x] = { ...out[y * W + x], ...fields };
  };

  const shape = (i, j) => {
    const [mx, my] = [roadPos(i, ROAD_EVERY_X) + 1, roadPos(j, ROAD_EVERY_Y) + 1];
    // the arms may differ in width: the sides [low, high] of the north-south road north (-1) and south (1) of the middle, and of the
    // east-west road west and east of it
    const sidesOf = (index, axis, u, first) => {
      const low = roadStartAt(index, axis, u, city) - first;
      return [low, low + roadWidthAt(index, axis, u, city)];
    };
    // in the box, each half as wide as the junction there…
    const boxAcross = {
      [-1]: sidesOf(i, ROAD_EVERY_X, my - 1, frame.gx0),
      1: sidesOf(i, ROAD_EVERY_X, my, frame.gx0),
    };
    const boxDown = {
      [-1]: sidesOf(j, ROAD_EVERY_Y, mx - 1, frame.gy0),
      1: sidesOf(j, ROAD_EVERY_Y, mx, frame.gy0),
    };
    // …and on each arm just past the box, where the corners meet the road: a road may be narrower there than in the box (Rex,
    // 2026-12-31: a corner placed by the box's width left a strip of land between its curve and the narrower arm)
    const [bx0, bx1] = [
      Math.min(boxAcross[-1][0], boxAcross[1][0]),
      Math.max(boxAcross[-1][1], boxAcross[1][1]),
    ];
    const [by0, by1] = [Math.min(boxDown[-1][0], boxDown[1][0]), Math.max(boxDown[-1][1], boxDown[1][1])];
    // (where there is no arm, the box's own sides)
    const isOut = (x, y) => {
      const k = kindAt(x, y);
      return Boolean(k) && k.dir !== 'junction';
    };
    const [cx, cy] = [mx - frame.gx0, my - frame.gy0];
    const across = {
      [-1]: isOut(cx, by0 - 1) ? sidesOf(i, ROAD_EVERY_X, frame.gy0 + by0 - 1, frame.gx0) : boxAcross[-1],
      1: isOut(cx, by1) ? sidesOf(i, ROAD_EVERY_X, frame.gy0 + by1, frame.gx0) : boxAcross[1],
    };
    const down = {
      [-1]: isOut(bx0 - 1, cy) ? sidesOf(j, ROAD_EVERY_Y, frame.gx0 + bx0 - 1, frame.gy0) : boxDown[-1],
      1: isOut(bx1, cy) ? sidesOf(j, ROAD_EVERY_Y, frame.gx0 + bx1, frame.gy0) : boxDown[1],
    };
    const kind = kindAt(mx - frame.gx0, my - frame.gy0);
    if (kind?.dir !== 'junction') return;
    // an L, where a road only turns (Rex, 2026-12-29): its one inner corner has the 12 m curve too, where it has the room
    const isBend = Boolean(kind.bend);
    // tile [a, b] of the quarter on the side sx, sy
    const edgeOf = (sx, sy) => [across[sy][sx > 0 ? 1 : 0], down[sx][sy > 0 ? 1 : 0]];
    const place = (sx, sy, a, b) => {
      const [x, y] = edgeOf(sx, sy);
      return [sx > 0 ? x + a : x - 1 - a, sy > 0 ? y + b : y - 1 - b];
    };
    // How much further back than from this quarter's own corner the crossings lie, over the arm north or south (`v`) and over the one
    // east or west (`h`): straight over from the outer of the two corners, where the arms across differ in width.
    const lagOf = (sx, sy) => {
      const [x, y] = edgeOf(sx, sy);
      return { v: Math.max(0, (edgeOf(-sx, sy)[1] - y) * sy), h: Math.max(0, (edgeOf(sx, -sy)[0] - x) * sx) };
    };
    // tile k of the arm on side sx (or sy), in its road's middle, counted from the box
    const armTile = (sx, sy, k) => {
      const [low, high] = sx ? boxAcross[1] : boxDown[1];
      if (sx) return [sx > 0 ? high + k : low - 1 - k, my - frame.gy0];
      return [mx - frame.gx0, sy > 0 ? high + k : low - 1 - k];
    };
    const isArm = (sx, sy, long) =>
      Array.from({ length: long }, (_, k) => armTile(sx, sy, k))
        .map(([x, y]) => kindAt(x, y))
        .every((k) => k && k.dir !== 'junction');
    const quarters = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => [sx, sy]));
    const has = ([sx, sy], long) => isArm(sx, 0, long) && isArm(0, sy, long);
    const fits = ([sx, sy], r) => ZONES.get(r).every(([a, b]) => isFree(...place(sx, sy, a, b)));
    globalThis.__why?.(
      quarters
        .filter((q) => has(q, 1))
        .map((q) => ({
          arms: has(q, BIG_R),
          bad: ZONES.get(BIG_R)
            .map(([a, b]) => cellAt(...place(...q, a, b)))
            .filter((c) => !((OPEN.includes(c?.n) || isPond(c)) && !TAKEN.some((key) => c[key])))
            .map((c) =>
              c ? (TAKEN.find((k) => c[k]) ?? 'n:' + c.n + (c.label ? '/' + c.label : '')) : 'none',
            ),
        })),
    );
    const corners = quarters.filter((q) => has(q, 1));
    // an L with crossings (where the sea, a ramp or a road that ends takes two arms away) has one corner, and gets the 12 m curve too
    const isBig = corners.length > 0 && corners.every((q) => has(q, BIG_R) && fits(q, BIG_R));
    if (isBend && !isBig) return; // a bend has no crossings for a 6 m corner's stripes: it keeps its small one
    const r = isBig ? BIG_R : WIDE_R;
    for (const [sx, sy] of corners.filter((q) => isBig || fits(q, r)))
      for (const [a, b] of ZONES.get(r)) {
        const [x, y] = place(sx, sy, a, b);
        if (x < 0 || y < 0 || x >= W || y >= rows) continue;
        const cell = out[y * W + x];
        if (!OPEN.includes(cell.n) && !isPond(cell)) continue;
        put(x, y, {
          ...((cell.n === NAMES.bld || isPond(cell)) && {
            n: NAMES.grass,
            c: look.park[(y * W + x) % look.park.length],
            label: 'street corner',
            liquid: undefined,
          }),
          crop: undefined,
          noTree: true,
          noPlant: true,
          noFeature: true,
          corner: {
            x: edgeOf(sx, sy)[0],
            y: edgeOf(sx, sy)[1],
            dx: -sx,
            dy: -sy,
            r,
            lag: isBend ? { v: 0, h: 0 } : lagOf(sx, sy),
            ...(isBend && { isBend: true }),
            isMiddle: !a && !b,
            isRoad: Math.hypot(r - a - 0.5, r - b - 0.5) > r - 0.25,
          },
        });
      }
    if (isBend) {
      // the bend's own tiles know its inner curve, so its outer kerb and its lanes can run round the same middle
      for (let x = bx0; x < bx1; x++) for (let y = by0; y < by1; y++) put(x, y, { bendR: BIG_R });
      return;
    }
    if (!isBig) return;
    // a crossing of four arms with room in its middle may be a roundabout (roundabouts.js): its tiles know the ring
    // (only where both roads have one lane each way: two lanes side by side round a ring would have buses and trucks cut across)
    const isNarrow = bx1 - bx0 <= SIDE_WIDTH && by1 - by0 <= SIDE_WIDTH;
    const round =
      corners.length === 4 && isNarrow && ringAt(i, j, [(bx0 + bx1) / 2, (by0 + by1) / 2], edgeOf);
    if (round) {
      const [x0, y0] = [round.gx - frame.gx0, round.gy - frame.gy0];
      const reach = Math.ceil(round.outer);
      for (let y = Math.floor(y0) - reach; y <= y0 + reach; y++)
        for (let x = Math.floor(x0) - reach; x <= x0 + reach; x++)
          if (Math.hypot(x + 0.5 - x0, y + 0.5 - y0) <= round.outer + 0.5) put(x, y, { round });
    }
    for (const [sx, sy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      if (!isArm(sx, sy, 1)) continue;
      // every lane of the arm, counted from the outer end of the box, so the crossing runs straight over
      const [low, high] = sx ? down[sx] : across[sy];
      for (let v = low; v < high; v++) {
        const half = v < (sx ? my - frame.gy0 : mx - frame.gx0) ? -1 : 1;
        const { v: lagV, h: lagH } = sx ? lagOf(sx, half) : lagOf(half, sy);
        const [from, to] = sx ? boxAcross[half] : boxDown[half];
        const lag = sx ? lagH : lagV;
        for (let k = 0; k < BIG_R + lag; k++) {
          const u = (sx || sy) > 0 ? to + k : from - 1 - k;
          if (sx) put(u, v, { big: k - lag });
          else put(v, u, { big: k - lag });
        }
      }
      // either side of this arm: where no corner is, the plain pavement opposite one
      for (const side of [-1, 1]) {
        const quarter = sx ? [sx, side] : [side, sy];
        if (corners.some(([qx, qy]) => qx === quarter[0] && qy === quarter[1])) continue;
        const [x, y] = edgeOf(...quarter);
        for (let k = 0; k < BIG_R + 2; k++)
          put(...(sx ? place(...quarter, k, 0) : place(...quarter, 0, k)), {
            flat: { x, y, isVertical: !sx },
          });
      }
    }
  };
  // The ring of the roundabout at the crossing of roads i and j with its middle at (cx, cy) of the street's tiles, where there is one:
  // { gx, gy (its middle, planet-wide), outer, island, middle, width } (roundabouts.js ringOf), or null.
  const ringAt = (i, j, [cx, cy], edgeOf) => {
    let built = 0;
    for (let dy = -8; dy <= 8; dy += 2)
      for (let dx = -8; dx <= 8; dx += 2)
        if (cellAt(Math.floor(cx + dx), Math.floor(cy + dy))?.n === NAMES.bld) built++;
    if (!isRoundaboutSpot(city, i, j, built >= 12)) return null;
    // the open middle reaches as far as the nearest corner's curve
    const room = Math.min(
      ...[-1, 1].flatMap((sx) =>
        [-1, 1].map((sy) => {
          const [ex, ey] = edgeOf(sx, sy);
          return Math.hypot(ex + sx * BIG_R - cx, ey + sy * BIG_R - cy) - BIG_R;
        }),
      ),
    );
    const ring = ringOf(room);
    return ring && { gx: frame.gx0 + cx, gy: frame.gy0 + cy, ...ring };
  };
  // every junction whose corners may reach this street
  const near = BIG_R + 4;
  for (
    let i = roadFloor(frame.gx0 - near, ROAD_EVERY_X);
    roadPos(i, ROAD_EVERY_X) <= frame.gx0 + W + near;
    i++
  )
    for (
      let j = roadFloor(frame.gy0 - near, ROAD_EVERY_Y);
      roadPos(j, ROAD_EVERY_Y) <= frame.gy0 + rows + near;
      j++
    )
      if (
        roadWidthAt(i, ROAD_EVERY_X, roadPos(j, ROAD_EVERY_Y) + 1, city) &&
        roadWidthAt(j, ROAD_EVERY_Y, roadPos(i, ROAD_EVERY_X) + 1, city)
      )
        shape(i, j);
  return out;
}
