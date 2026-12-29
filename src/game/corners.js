// Gives the block corners of real junctions the land for a wide curve (Rex, 2026-12-29: buses and trucks turned awkwardly).
// Pure; realms.js runs it over each finished street map.
import {
  NAMES,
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
import { KERB_W, roadKind } from './roads.js';
import { BIG_R, WIDE_R } from './cornerShape.js';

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
// { x, y, dx, dy, r, isMiddle, isRoad }: the point where the roads' edges meet, the way to it, the radius, whether this is the tile right
// at the junction, and whether its middle is on the road now. Where all corners of a junction have the room they are BIG_R, and the
// tiles of its roads carry `big`, their distance from it (0 … BIG_R − 1); else each is WIDE_R that can. `flat` { x, y, isVertical }: opposite a big
// corner, across the road, where there is no road to turn into: people cross there too.
export function widenCorners(g, seed, look, cellAt) {
  const frame = streetFrame(seed);
  const city = cityBase(frame);
  if (!city || g.some((cell) => cell.isWild || cell.label === 'trail')) return g;
  const kindAt = (x, y) =>
    cellAt(x, y)?.n === NAMES.road ? roadKind(frame.gx0 + x, frame.gy0 + y, city) : null;
  const isFree = (x, y) => {
    const cell = cellAt(x, y);
    return (OPEN.includes(cell?.n) || isPond(cell)) && !TAKEN.some((key) => cell[key]);
  };
  const out = g.slice();
  const rows = g.length / W;
  const put = (x, y, fields) => {
    if (x < 0 || y < 0 || x >= W || y >= rows) return;
    out[y * W + x] = { ...out[y * W + x], ...fields };
  };

  const shape = (i, j) => {
    const [mx, my] = [roadPos(i, ROAD_EVERY_X) + 1, roadPos(j, ROAD_EVERY_Y) + 1];
    const x0 = roadStartAt(i, ROAD_EVERY_X, my, city) - frame.gx0;
    const y0 = roadStartAt(j, ROAD_EVERY_Y, mx, city) - frame.gy0;
    const x1 = x0 + roadWidthAt(i, ROAD_EVERY_X, my, city);
    const y1 = y0 + roadWidthAt(j, ROAD_EVERY_Y, mx, city);
    const kind = kindAt(x0, y0);
    if (kind?.dir !== 'junction' || kind.bend) return;
    // tile [a, b] of the quarter on the side sx, sy
    const place = (sx, sy, a, b) => [sx > 0 ? x1 + a : x0 - 1 - a, sy > 0 ? y1 + b : y0 - 1 - b];
    const isArm = (sx, sy, long) =>
      Array.from({ length: long }, (_, k) =>
        sx ? [sx > 0 ? x1 + k : x0 - 1 - k, y0] : [x0, sy > 0 ? y1 + k : y0 - 1 - k],
      ) // prettier-ignore
        .map(([x, y]) => kindAt(x, y))
        .every((k) => k && k.dir !== 'junction');
    const quarters = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => [sx, sy]));
    const has = ([sx, sy], long) => isArm(sx, 0, long) && isArm(0, sy, long);
    const fits = ([sx, sy], r) => ZONES.get(r).every(([a, b]) => isFree(...place(sx, sy, a, b)));
    const corners = quarters.filter((q) => has(q, 1));
    const isBig = corners.length > 1 && corners.every((q) => has(q, BIG_R) && fits(q, BIG_R));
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
            x: sx > 0 ? x1 : x0,
            y: sy > 0 ? y1 : y0,
            dx: -sx,
            dy: -sy,
            r,
            isMiddle: !a && !b,
            isRoad: Math.hypot(r - a - 0.5, r - b - 0.5) > r - 0.25,
          },
        });
      }
    if (!isBig) return;
    for (const [sx, sy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      if (!isArm(sx, sy, 1)) continue;
      for (let k = 0; k < BIG_R; k++)
        for (let across = 0; across < (sx ? y1 - y0 : x1 - x0); across++)
          if (sx) put(sx > 0 ? x1 + k : x0 - 1 - k, y0 + across, { big: k });
          else put(x0 + across, sy > 0 ? y1 + k : y0 - 1 - k, { big: k });
      // either side of this arm: where no corner is, the plain pavement opposite one
      for (const side of [-1, 1]) {
        const quarter = sx ? [sx, side] : [side, sy];
        if (corners.some(([qx, qy]) => qx === quarter[0] && qy === quarter[1])) continue;
        const [x, y] = [quarter[0] > 0 ? x1 : x0, quarter[1] > 0 ? y1 : y0];
        for (let k = 0; k < BIG_R + 2; k++)
          put(...(sx ? place(...quarter, k, 0) : place(...quarter, 0, k)), {
            flat: { x, y, isVertical: !sx },
          });
      }
    }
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
