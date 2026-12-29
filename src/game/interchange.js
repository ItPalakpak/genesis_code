// A four-level stack interchange, after a multi-level interchange engineering sheet. Where a north-south highway
// (level 1) crosses an east-west one (level 2), every way in has one exit on the right: a trunk off the merging lane
// that splits in two. Right turns curve out over the corner park onto the crossing highway's merging lane, and
// part of the way round a branch peels off into the corner and spirals down a helix to the ground road under the highway.
// Left turns swing out to the right, climb onto a flyover (levels 3 and 4) that crosses the middle in an X, and come
// down onto the far side's merging lane. Merging lanes run beside the main lanes inside the interchange, so ramps
// leave and join tangentially at the main deck's level, never deck on deck.
// Geometry is built in each way in's own frame: u along the way in (0 = the crossing's centre), w to its right.
// Units: tiles across, blocks (3 m) up above the street's ground. Nothing here is saved.

// Levels 3 and 4: 31 m and 37 m, a loaded deck clear of the level below. Left turns off the north-south highway
// fly on level 3, off the east-west one on level 4, so no two flyovers meet.
export const FLYOVER = { ns: 11.5, ew: 10 };
// Lane centres from the highway's centre line; `merge` = the lane beside the plain two inside an interchange.
export const LANE = { inner: 0.5, outer: 1.5, merge: 2.5, third: 2.5, fourth: 3.5, fifth: 4.5, sixth: 5.5 };
export const LANES = ['inner', 'outer', 'third', 'fourth', 'fifth', 'sixth']; // out from the middle
export const MAIN_HALF = { plain: 2.2, zone: 3.1 }; // half the main deck: 4 lanes, or 6 inside the interchange
export const RAMP_W = 1.2; // a ramp deck: one 3 m lane and shoulders
export const REACH = 30; // the merging lanes and the land kept clear reach this far from the crossing
export const LOW_REACH = 25; // anything that comes down near the ground stays this close (elevated lines run further out)
const OFF_DECK = MAIN_HALF.zone + RAMP_W / 2 + 0.1; // a ramp this far from a highway's centre line is clear of its deck
const STEP = 0.5; // tiles between sampled path points
// Ramps climb at 160° and come down at 200°: 20° off level at their steepest.
export const RAMP_ANGLE = (20 * Math.PI) / 180;
const EASE = 0.1; // share of a height change spent easing in, and again easing out (ease below)

// Tiles a ramp needs to change height by dh with withHeights' easing, so its steepest point is exactly RAMP_ANGLE.
export const rampRun = (dh) => Math.abs(dh) / (1 - EASE) / Math.tan(RAMP_ANGLE);

// --- path building: segments that keep the heading smooth -------------------------------------------------------

// A pen in the (u, w) frame: heading th (0 = +u, turning right towards +w is positive).
export function pen(u, w, th = 0) {
  const pts = [{ u, w, th }];
  const at = () => pts.at(-1);
  const api = {
    pts,
    line(len) {
      const p = at();
      const n = Math.max(1, Math.round(len / STEP));
      for (let i = 1; i <= n && len > 0; i++) {
        const s = (len * i) / n;
        pts.push({ u: p.u + s * Math.cos(p.th), w: p.w + s * Math.sin(p.th), th: p.th });
      }
      return api;
    },
    // turn by `angle` (radians, + right) on a circle of radius R
    arc(R, angle) {
      const p = at();
      const side = Math.sign(angle); // centre on the right (+) or left (−) of the heading
      const cu = p.u - side * R * Math.sin(p.th),
        cw = p.w + side * R * Math.cos(p.th);
      const n = Math.max(2, Math.ceil((R * Math.abs(angle)) / STEP));
      for (let i = 1; i <= n; i++) {
        const th = p.th + (angle * i) / n;
        pts.push({ u: cu + side * R * Math.sin(th), w: cw - side * R * Math.cos(th), th });
      }
      return api;
    },
    // move sideways by dw (to the right) over len, heading the same at both ends: an S-curve lane change
    shift(len, dw) {
      const p = at();
      const n = Math.max(2, Math.ceil(len / STEP));
      const [cu, su] = [Math.cos(p.th), Math.sin(p.th)];
      for (let i = 1; i <= n; i++) {
        const k = i / n;
        const side = (dw * (1 - Math.cos(Math.PI * k))) / 2;
        pts.push({ u: p.u + len * k * cu - side * su, w: p.w + len * k * su + side * cu, th: p.th });
      }
      return api;
    },
  };
  return api;
}

const distances = (pts) => {
  const s = [0];
  for (let i = 1; i < pts.length; i++)
    s.push(s[i - 1] + Math.hypot(pts[i].u - pts[i - 1].u, pts[i].w - pts[i - 1].w));
  return s;
};
// Ease in and out over the first and last tenth, a steady grade in between (gentler than a cosine at its middle).
const ease = (k) => {
  if (k <= 0) return 0;
  if (k >= 1) return 1;
  const e = EASE,
    v = 1 / (1 - e); // top speed, so the curve reaches 1
  if (k < e) return (v * k * k) / (2 * e);
  if (k > 1 - e) return 1 - (v * (1 - k) ** 2) / (2 * e);
  return v * (k - e / 2);
};

// Heights along a path from keyframes [[s, h], …], eased between them. Returns points { u, w, th, h, s }.
export function withHeights(pts, keys) {
  const s = distances(pts);
  return pts.map((p, i) => {
    let h = keys[0][1];
    for (let k = 1; k < keys.length; k++) {
      const [s0, h0] = keys[k - 1],
        [s1, h1] = keys[k];
      if (s[i] > s1) h = h1;
      else if (s[i] >= s0) {
        h = h0 + (h1 - h0) * ease((s[i] - s0) / (s1 - s0 || 1));
        break;
      }
    }
    return { ...p, h, s: s[i] };
  });
}

// The first distance along `pts` where test(point) holds (after `from`), else the path's length.
function firstWhere(pts, test, from = 0) {
  const s = distances(pts);
  const i = pts.findIndex((p, j) => s[j] >= from && test(p));
  return i < 0 ? s.at(-1) : s[i];
}
function lastWhere(pts, test) {
  const s = distances(pts);
  for (let i = pts.length - 1; i >= 0; i--) if (test(pts[i])) return s[i];
  return 0;
}
const offOwn = (p) => Math.abs(p.w) > OFF_DECK;
const offCross = (p) => Math.abs(p.u) > OFF_DECK;

// --- the stack, for one way in ------------------------------------------------------------------------------------

export const LAYOUT = {
  exitAt: -REACH, // the trunk starts leaving the outer lane here
  exitLen: 4,
  trunk: 0, // then runs this far in the merging lane before it splits
  // the right turn's radius follows: it must end on the crossing highway's merging lane
  right: { straight: 0, after: 0, joinLen: 4, branchAt: (35 * Math.PI) / 180, apart: 5 },
  left: { outLen: 11, out: 3.5, end: 4.2, after: 0, joinLen: 7 },
  down: { R: 8, straight: 2, helixR: 5, turns: 2.5, leave: (50 * Math.PI) / 180, footR: 8 },
};
// How far down its ramp the helix begins: after the curve into the corner and the short straight.
export const HELIX_FROM = LAYOUT.down.R * (Math.PI - LAYOUT.right.branchAt) + LAYOUT.down.straight;

// Every ramp for one way in, in its own frame: { trunk, right, branch, left, down }, each a list of points
// { u, w, th, h, s }. `levels`: from (this highway's deck), right / left (the decks the turns join), flyover.
// The trunk ends where right and left begin; branch is the right turn's first part, where down peels off.
export function stackRamps(levels) {
  const L = LAYOUT;
  const trunkPen = pen(L.exitAt, LANE.outer)
    .shift(L.exitLen, LANE.merge - LANE.outer)
    .line(L.trunk);
  const split = trunkPen.pts.at(-1);
  const trunk = withHeights(trunkPen.pts, [[0, levels.from]]);

  // right turn: a quarter turn right onto the crossing highway's merging lane (at u = −merge), then its outer lane.
  // Level while still on its own deck and through the branch split, then 20° (160°/200°) to the other deck's level.
  const r = L.right;
  const R = -LANE.merge - (split.u + r.straight);
  const rightPts = pen(split.u, split.w)
    .line(r.straight)
    .arc(R, Math.PI / 2)
    .line(r.after)
    .shift(r.joinLen, LANE.outer - LANE.merge).pts;
  const rLeave = firstWhere(rightPts, offOwn);
  const rJoin = lastWhere(rightPts, offCross);
  const branchS = r.straight + R * r.branchAt;
  const rStart = Math.max(rLeave, branchS + r.apart); // the two decks overlap until then: both stay level
  const rEnd = Math.min(rJoin, rStart + rampRun(levels.right - levels.from));
  const rightAll = withHeights(rightPts, [
    [0, levels.from],
    [rStart, levels.from],
    [rEnd, levels.right],
  ]);
  // split the right turn where the branch down leaves it (part of the way round its curve)
  const cut = rightAll.findIndex((p) => p.s >= branchS);
  const branch = rightAll.slice(0, cut + 1);
  const right = rightAll.slice(cut).map((p) => ({ ...p, s: p.s - rightAll[cut].s }));

  // down: off the right turn into the corner, a helix down (turning right, so it comes out heading towards the
  // crossing) that it leaves `leave` early, pointing at the road: a straight ground-level slip road, then one curve
  // into the outer lane, so the whole way down turns right and never tightens
  const d = L.down;
  const start = rightAll[cut];
  const downPen = pen(start.u, start.w, start.th).arc(d.R, Math.PI - start.th); // heading −u, into the corner
  downPen.line(d.straight).arc(d.helixR, d.turns * 2 * Math.PI - d.leave); // round and down
  const helixEnd = distances(downPen.pts).at(-1);
  const bottom = downPen.pts.at(-1);
  const curveIn = d.footR * (1 - Math.cos(d.leave)); // how far across the last curve carries it
  downPen.line((bottom.w - LANE.outer - curveIn) / Math.sin(d.leave)).arc(d.footR, d.leave);
  const down = withHeights(downPen.pts, [
    [0, start.h],
    [r.apart, start.h],
    [helixEnd, 0],
  ]);

  // left turn: out to the right, then a left quarter turn ending outside the crossing deck at u = end, heading −w,
  // then across the merging lane into the outer lane. Up on the flyover at 160° before passing over either deck,
  // and down at 200° after clearing the middle.
  const l = L.left;
  const leftPen = pen(split.u, split.w).shift(l.outLen, l.out);
  const p1 = leftPen.pts.at(-1);
  leftPen
    .arc(l.end - p1.u, -Math.PI / 2)
    .line(l.after)
    .shift(l.joinLen, -(l.end - LANE.outer));
  const leftPts = leftPen.pts;
  const lLeave = firstWhere(leftPts, offOwn);
  const overFrom = firstWhere(leftPts, (p) => !offOwn(p) || !offCross(p), l.outLen); // first over a deck
  const overTo = lastWhere(leftPts, (p) => !offOwn(p) && Math.abs(p.u) < LANE.merge - 0.6); // last over the middle
  const joinAt = lastWhere(leftPts, (p) => offCross(p) || p.u > OFF_DECK); // still off the far deck
  const overEnd = Math.max(overFrom, overTo);
  const upRun = rampRun(levels.flyover - levels.from);
  const downRun = rampRun(levels.flyover - levels.left);
  const upStart = lLeave;
  const upEnd = Math.min(overFrom, upStart + upRun);
  const downEnd = Math.max(overTo + 1, joinAt);
  const downStart = Math.max(overEnd, downEnd - downRun);
  const left = withHeights(leftPts, [
    [0, levels.from],
    [upStart, levels.from],
    [upEnd, levels.flyover],
    [downStart, levels.flyover],
    [downEnd, levels.left],
  ]);

  return { trunk, branch, right, down, left };
}
