// Life on a street's sky islands (skyIslands.js): cars on the roads, people on the pavements, flying cars over the city and
// herds on natural land. Everyone keeps a timetable, as the planes and ships do, so where they are follows from the clock
// alone and nobody has to look out for anybody:
// - Every road is a whole number of cells long and a car takes one BEAT a cell, so all junctions keep the same beat:
//   east-west traffic passes on the beat, north-south traffic half a beat later, and they never meet. A car that
//   turns loses that half beat on the street after. At each junction every lane leads on into a lane of its own, so the lanes join up into closed rounds.
// - People walk round their own block on its pavement and never step on a road.
// Places are blocks from the island's middle; `t` is in seconds. No DOM; nothing here is saved.
import { hs, rng } from './world.js';
import { VEHICLES } from './traffic.js';
import { SKY_FROM, SKY_VEHICLES, FREE_FROM } from './skyTraffic.js';
import { SHIRTS } from './crowd.js';
import { ANIMALS, faunaOf } from './animals.js';
import { CELL, DIRS, armsOf, isUrban, nodeAt } from './islandLand.js';

const PACE = 4; // tiles a second, about 45 km/h: a town's traffic
export const BEAT = CELL / PACE;
const REACH = 5; // tiles from the middle of a junction at which a turning car starts, and ends, its curve, at most
const CORNER_PACE = 0.75; // they slow down for it, but are out of the junction before the other direction's beat...
const READY = 0.5; // ...and back to the full pace this many seconds before the next junction
const AXLE = 0.38; // of a vehicle's length, from its middle to either axle
const SWAY = 5; // tiles a car takes to change to the lane of a wider or narrower road
const MAX_CARS = 260;
const FULL = 0.4; // share of the places on the roads that hold a car, at most
const FLEET = ['car', 'taxi', 'van', 'bus', 'truck', 'motorbike']; // a bicycle could not keep the beat
const LONG = new Set(['bus', 'truck']); // they turn only between wide roads: in a narrow one they would mount the pavement
const STRAIGHT_ON = 0.7; // share of the crossroads where everyone drives straight on; at the others they turn right

const WALK_IN = 0.2; // tiles from the road's edge to the middle of the pavement's walkers
const ARC = 6; // straight pieces a walker's way round a corner is made of
const KEEP = 0.07; // walkers keep this far to their right, so two going opposite ways pass
const STEP_SIDE = 0.1;
const WALK = [0.42, 0.5]; // tiles a second, clockwise and the other way: one pace each way, so nobody catches up
const APART = { town: 7, country: 60 }; // tiles of pavement for each walker

const SKY_LOOPS = [0, 0, 2, 4, 5, 6]; // by civilization
const SKY_STEP = 1.4; // blocks between two loops' heights: more than the tallest flying car
const SKY_PACE = 8;
const SKY_BEND = 7; // the radius of a loop's corners

const mod = (v, n) => ((v % n) + n) % n;
const smooth = (u) => u * u * (3 - 2 * u);
const swayed = (far) => smooth(Math.min(1, far / SWAY));
const right = ([dx, dz]) => [-dz, dx]; // of someone going that way
const laneOf = (road) => (road.width > 2 ? 1.5 : 0.5); // from the middle of the road: the second lane where there is one
const pickWeighted = (list, of, roll) => {
  let left = roll * list.reduce((sum, k) => sum + of[k].weight, 0);
  return list.find((k) => (left -= of[k].weight) <= 0) ?? list[0];
};

// The first arm to the right of the one someone comes in on.
const firstRight = (node, from) => [3, 2, 1].map((by) => (from + by) % 4).find((dir) => node.arms[dir]);

// Which arm a car coming in on arm `from` leaves by. No two take the same, and nobody turns back. Nobody turns left across
// the oncoming lane either: left is only where the road itself bends.
function wayOn(seed, node, from) {
  const isThrough = (hs(`${seed}:way:${node.a},${node.b}`) % 1000) / 1000 < STRAIGHT_ON;
  if (armsOf(node).length === 4 && isThrough) return (from + 2) % 4;
  return firstRight(node, from);
}

// Walks the roads from every arm of every node, `next(node, from)` choosing the arm to go on by, until each lane has been
// used once: closed rounds of legs { node, dir, road }, one cell each.
function rounds(nodes, next) {
  const used = new Set();
  const out = [];
  for (const start of nodes.values())
    for (const first of armsOf(start)) {
      const legs = [];
      for (let node = start, dir = first; ;) {
        const lane = `${node.a},${node.b},${dir}`;
        if (used.has(lane)) break;
        used.add(lane);
        legs.push({ node, dir, road: node.arms[dir] });
        node = nodes.get(node.a + DIRS[dir][0] + ',' + (node.b + DIRS[dir][1]));
        dir = next(node, (dir + 2) % 4);
      }
      if (legs.length) out.push(legs);
    }
  return out;
}

// The kerb's radius at the corner someone turns round who goes from way `from` on by way `to` (DIRS) at a node.
const cornerOf = (node, from, to) => node.corners[to === (from + 1) % 4 ? to : (from + 2) % 4];

// The curve from leg `a` into leg `b` at their junction { x, z }: corners of a bend from lane to lane, as wide as the kerb's, and how it is timed:
// `before` the junction's beat it starts (seconds), and how `long` it takes.
function curveOf({ x, z }, a, b) {
  const [laneA, laneB] = [laneOf(a.road), laneOf(b.road)];
  const half = Math.max(a.road.width, b.road.width) / 2;
  const reach = Math.min(REACH, half + cornerOf(b.node, a.dir, b.dir));
  const [da, db] = [DIRS[a.dir], DIRS[b.dir]];
  const [ra, rb] = [right(da), right(db)];
  const spot = (along, dir) => [x + ra[0] * along[0] + rb[0] * along[1] + dir[0], z + ra[1] * along[0] + rb[1] * along[1] + dir[1]]; // prettier-ignore
  const from = spot([laneA, 0], [-da[0] * reach, -da[1] * reach]);
  const corner = spot([laneA, laneB], [0, 0]);
  const to = spot([0, laneB], [db[0] * reach, db[1] * reach]);
  const apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const sides = [apart(from, corner), apart(corner, to)];
  const long = (sides[0] + sides[1] + apart(from, to)) / 2 / (PACE * CORNER_PACE);
  return { from, corner, to, sides, reach, before: reach / PACE, long };
}

// A round of lanes as a timetable. Each leg starts on its junction's beat, at `at` seconds into the round, and lasts `long`;
// after a turn that is half a beat more, to fall in with the other direction's beat. `turn`: the curve at its start, if any.
function timed(legs) {
  let at = 0;
  const list = legs.map((leg, i) => {
    const last = legs[(i || legs.length) - 1];
    const spot = nodeAt(leg.node.a, leg.node.b);
    const turn = last.dir === leg.dir ? null : curveOf(spot, last, leg);
    const long = BEAT * (turn ? 1.5 : 1);
    at += long;
    return { ...spot, dir: DIRS[leg.dir], lane: laneOf(leg.road), at: at - long, long, turn };
  });
  const isWide = legs.every((leg, i) => !list[i].turn || [leg, legs[(i || legs.length) - 1]].every((l) => l.road.width > 2)); // prettier-ignore
  return { legs: list, total: at, phase: legs.at(-1).dir % 2 ? 0 : BEAT / 2, isWide };
}

// The last entry of `list` whose `at` is not past `s`.
function lastBefore(list, s) {
  let [lo, hi] = [0, list.length - 1];
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (list[mid].at <= s) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

// From 0 to 1 while v goes from 0 to 1, leaving at slope `enter` and coming in at slope `leave`.
const eased = (v, enter, leave) => enter * v * (1 - v) ** 2 + v * v * (3 - 2 * v) - leave * v * v * (1 - v);

// Where a car is on its curve, `s` seconds after it began: in and out at the pace of the road.
function onCurve({ from, corner, to, sides, long }, s) {
  const [enter, leave] = sides.map((side) => (PACE * long) / (2 * side));
  const u = eased(s / long, enter, leave);
  const [x, z] = [0, 1].map((k) => (1 - u) ** 2 * from[k] + 2 * u * (1 - u) * corner[k] + u * u * to[k]);
  return { x, z };
}

// Where a round takes whoever drives at place `place` of it, at time t: { x, z }.
function onRound({ round, place }, t) {
  const { legs, total, phase } = round;
  const s = mod(t - phase + place * BEAT, total);
  const i = lastBefore(legs, s);
  const [before, leg, after] = [legs[(i || legs.length) - 1], legs[i], legs[(i + 1) % legs.length]];
  const gone = s - leg.at;
  const { turn } = leg;
  const [start, far0] = turn ? [turn.long - turn.before, turn.reach] : [0, 0]; // when the straight begins, and where
  if (gone < start) return onCurve(turn, gone + turn.before);
  const end = leg.long - (after.turn?.before ?? 0);
  if (gone > end) return onCurve(after.turn, gone - end);
  const [time, way] = [end - READY - start, CELL - (after.turn?.reach ?? 0) - READY * PACE - far0];
  // past a slope of 3 the ease would roll back: between two 12 m curves a short way may ask for that, so it eases in a little slower
  const slope = Math.min(3, (PACE * time) / way);
  const far = far0 + (gone < start + time ? way * eased((gone - start) / time, slope, slope) : way + (gone - start - time) * PACE); // prettier-ignore
  // where the road gets wider or narrower it changes lane on the wide side
  const [first, last] = [turn ? leg.lane : Math.min(before.lane, leg.lane), after.turn ? leg.lane : Math.min(leg.lane, after.lane)]; // prettier-ignore
  const lane =
    leg.lane - (leg.lane - first) * (1 - swayed(far)) - (leg.lane - last) * (1 - swayed(CELL - far));
  const [rx, rz] = right(leg.dir);
  return { x: leg.x + leg.dir[0] * far + rx * lane, z: leg.z + leg.dir[1] * far + rz * lane };
}

// Where a car is at time t: { x, z, yaw (a map angle: 0 = east, a quarter = south) }. Both its axles follow the lane, or the
// tail of a bus would swing out into the next one in a bend.
export function carAt(car, t) {
  const ahead = (AXLE * VEHICLES[car.type].size[0]) / PACE;
  const [front, back] = [t + ahead, t - ahead].map((at) => {
    const p = onRound(car, at);
    return car.bend(p.x, p.z); // on a winding road it follows the curve
  });
  return {
    x: (front.x + back.x) / 2,
    z: (front.z + back.z) / 2,
    yaw: Math.atan2(front.z - back.z, front.x - back.x),
  };
}

function carsOn(seed, nodes, bend) {
  const all = rounds(nodes, (node, from) => wayOn(seed, node, from)).map(timed);
  const places = all.flatMap((round) =>
    Array.from({ length: Math.round(round.total / BEAT) }, (_, place) => ({ round, place })),
  );
  const share = Math.min(FULL, MAX_CARS / Math.max(1, places.length));
  const r = rng(hs(seed + ':cars'));
  return places
    .filter(() => r() < share)
    .map((car) => {
      const type = pickWeighted(car.round.isWide ? FLEET : FLEET.filter((k) => !LONG.has(k)), VEHICLES, r()); // prettier-ignore
      const { colours } = VEHICLES[type];
      return { ...car, type, colour: colours[Math.floor(r() * colours.length)], bend };
    });
}

// The pavement round one block, as corners { x, z, at (tiles from the first) }: `legs` keep the block on their right.
function pavement(legs) {
  const corners = [];
  legs.forEach((leg, i) => {
    const before = legs[(i || legs.length) - 1];
    const { x, z } = nodeAt(leg.node.a, leg.node.b);
    const [r0, r1] = [before, leg].map((l) => right(DIRS[l.dir]));
    const [o0, o1] = [before, leg].map((l) => l.road.width / 2 + WALK_IN);
    if (before.dir !== leg.dir) {
      const [cx, cz] = [x + r0[0] * o0 + r1[0] * o1, z + r0[1] * o0 + r1[1] * o1];
      // round the block's corner behind the kerb; on the outside of a bend the pavement is square
      const r = leg.dir === (before.dir + 1) % 4 ? cornerOf(leg.node, before.dir, leg.dir) - WALK_IN : 0;
      for (let k = 0; k <= (r ? ARC : 0); k++) {
        const angle = (k / ARC) * (Math.PI / 2);
        const [on, off] = [r * (1 - Math.sin(angle)), r * (1 - Math.cos(angle))]; // back along the way in, and along the way out
        const [d0, d1] = [before, leg].map((l) => DIRS[l.dir]);
        corners.push({ x: cx - d0[0] * on + d1[0] * off, z: cz - d0[1] * on + d1[1] * off });
      }
    } else if (o0 !== o1) {
      // the road gets wider or narrower here: they step across on its narrow side
      const [dx, dz] = DIRS[leg.dir].map((v) => (o1 > o0 ? -v : v) * STEP_SIDE);
      for (const o of [o0, o1]) corners.push({ x: x + dx + r1[0] * o, z: z + dz + r1[1] * o });
    }
  });
  let at = 0;
  corners.forEach((c, i) => {
    const next = corners[(i + 1) % corners.length];
    c.at = at;
    at += Math.hypot(next.x - c.x, next.z - c.z);
  });
  const [xs, zs] = [corners.map((c) => c.x), corners.map((c) => c.z)];
  const box = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return { corners, long: at, box };
}

// The blocks people walk round: { corners, long, box: [x0, x1, z0, z1], people: [{ id, way (1 clockwise, -1), from, shirt }] }.
function walksOn(seed, nodes, bend) {
  // always to the right: that goes round one block, and no road is ever crossed
  return rounds(nodes, firstRight).map((legs, n) => {
    const walk = pavement(legs);
    const r = rng(hs(`${seed}:walk:${n}`));
    const town = legs.filter((leg) => leg.road.cells.some(isUrban)).length / legs.length;
    const apart = town > 0.3 ? APART.town / town : APART.country;
    const count = Math.floor(walk.long / apart);
    const people = Array.from({ length: count }, (_, i) => ({
      id: `${seed}:${n}:${i}`,
      way: i % 2 ? 1 : -1,
      from: ((i + r() * 0.8) / count) * walk.long,
      shirt: SHIRTS[Math.floor(r() * SHIRTS.length)],
    }));
    return { ...walk, people, bend };
  });
}

// Where a walker is at time t: { x, z, face (a map angle) }.
export function walkerAt({ corners, long, bend }, { way, from }, t) {
  const s = mod(from + way * WALK[way > 0 ? 0 : 1] * t, long);
  const i = lastBefore(corners, s);
  const [a, b] = [corners[i], corners[(i + 1) % corners.length]];
  const side = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const dir = [(b.x - a.x) / side, (b.z - a.z) / side];
  const [rx, rz] = right(dir);
  const far = s - a.at;
  const [x, z] = [a.x + dir[0] * far + rx * KEEP * way, a.z + dir[1] * far + rz * KEEP * way];
  if (!bend) return { x, z, face: Math.atan2(dir[1] * way, dir[0] * way) };
  // along a winding road the pavement follows its curve, and so do they
  const [here, on] = [bend(x, z), bend(x + dir[0] * way * 0.1, z + dir[1] * way * 0.1)];
  return { x: here.x, z: here.z, face: Math.atan2(on.z - here.z, on.x - here.x) };
}

// Flying cars go round over the city, each loop at a height of its own above every roof.
function skyOver(seed, towns, civ) {
  if (civ === null || civ < SKY_FROM || !towns.length) return [];
  const { x, z } = nodeAt(towns[0].a, towns[0].b);
  const r = rng(hs(seed + ':sky'));
  const types = Object.keys(SKY_VEHICLES);
  return Array.from({ length: SKY_LOOPS[civ] }, (_, n) => {
    const [w, d] = [0, 1].map(() => CELL * (2 + Math.round(r() * towns[0].reach * 1.6))); // from the middle to a side
    const loop = { x, z, w, d, y: FREE_FROM + n * SKY_STEP, way: n % 2 ? 1 : -1 };
    loop.long = 4 * (w + d) - 8 * SKY_BEND + 2 * Math.PI * SKY_BEND;
    const count = 3 + Math.floor(r() * 4);
    return Array.from({ length: count }, (_, i) => {
      const type = pickWeighted(types, SKY_VEHICLES, r());
      const { colours } = SKY_VEHICLES[type];
      return { loop, from: (i / count) * loop.long, type, colour: colours[Math.floor(r() * colours.length)] };
    });
  }).flat();
}

// Where a flying car is at time t: { x, y, z, yaw }.
export function flyerAt({ loop, from }, t) {
  const { w, d, y, way, long } = loop;
  let s = mod(from + way * SKY_PACE * t, long);
  const sides = [2 * (w - SKY_BEND), 2 * (d - SKY_BEND)];
  const bend = (Math.PI / 2) * SKY_BEND;
  for (let n = 0; ; n = (n + 1) % 4) {
    // side n starts just past a corner: north side going east, then east going south, and so on
    const dir = DIRS[(n + 1) % 4];
    const [out, side] = n % 2 ? [w, sides[1]] : [d, sides[0]];
    const [rx, rz] = right(dir); // toward the loop's middle
    const straight = Math.min(s, side);
    const turn = Math.max(0, Math.min(1, (s - side) / bend)) * (Math.PI / 2);
    if (s > side + bend) {
      s -= side + bend;
      continue;
    }
    const along = straight - side / 2 + Math.sin(turn) * SKY_BEND;
    const inward = out - (1 - Math.cos(turn)) * SKY_BEND;
    return {
      x: loop.x + dir[0] * along - rx * inward,
      y,
      z: loop.z + dir[1] * along - rz * inward,
      yaw: Math.atan2(dir[1], dir[0]) + turn + (way > 0 ? 0 : Math.PI),
    };
  }
}

// The herds: in each some stand grazing in the middle and the others wander round them, each on its own ring.
function herdsOn(spots, biome) {
  const fauna = faunaOf(biome);
  return spots.flatMap(({ x, y, z, seed }) => {
    const r = rng(hs(seed + ':herd'));
    const kind = fauna.kinds[Math.floor(r() * fauna.kinds.length)];
    const { herd, coats, horn, reach } = ANIMALS[kind];
    const coat = fauna.coats?.[kind] ?? coats;
    const count = herd[0] + Math.floor(r() * (herd[1] - herd[0] + 1));
    return Array.from({ length: count }, (_, i) => ({
      kind,
      coat: coat[Math.floor(r() * coat.length)],
      horn: fauna.horn ?? horn,
      middle: { x, y, z },
      ring: i ? 1.2 + i * (2 * reach + 0.35) : 0,
      from: r() * 2 * Math.PI,
      isGrazing: i === 0 || r() < 0.4,
    }));
  });
}

// Where an animal is at time t: { x, y, z, face, pace, gone (tiles walked), down (how far its head is) }.
export function animalAt({ kind, middle, ring, from, isGrazing }, t) {
  const pace = isGrazing ? 0 : ANIMALS[kind].walk;
  const gone = pace * t;
  const a = from + (ring ? gone / ring : 0);
  return {
    x: middle.x + Math.cos(a) * ring,
    y: middle.y,
    z: middle.z + Math.sin(a) * ring,
    face: a + Math.PI / 2,
    pace,
    gone,
    down: isGrazing ? 1 : 0,
  };
}

// Everyone on one island. `dressed`: skyIslands.js dressSkyIsland.
export function islandLife(seed, { land, herds }, look, civ) {
  const isCivil = civ !== null;
  return {
    cars: isCivil ? carsOn(seed, land.nodes, land.bend) : [],
    walks: isCivil ? walksOn(seed, land.nodes, land.bend) : [],
    flyers: skyOver(seed, land.towns, civ),
    animals: herdsOn(herds, look.biome || 'temperate'),
  };
}
