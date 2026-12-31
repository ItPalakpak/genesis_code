// Life at the stadiums, arenas and race tracks (venues.js), at the bus stops (busStops.js) and the roadside stops (roadside.js)
// (Rex, 2026-12-31: crowds that behave as in real life). All of it is a pure function of the street's clock, so nothing is
// stepped or saved: a match goes on on every pitch (two sides of eleven, their keepers and a referee after a wandering ball), race
// cars lap every track, people stream in and out of the arenas; people wait at the stops, get off a bus that stands there and get
// on; customers walk from their cars to the shop, a car rolls through the car wash, drivers go between their trucks and the diner.
// Places in tiles of the frame asked for (venueLife: the venue's own, from its corner; the others: planet-wide); heads as
// atan2(dz, dx). No DOM.
import { hs } from './world.js';
import { venueShape, trackPoint, lapOf } from './venues.js';
import { stopPoint } from './busStops.js';
import { FRONT } from './roadside.js';

const mod = (v, n) => ((v % n) + n) % n;
const unit = (id) => (hs(id) % 100000) / 100000; // 0…1 from a name
const WALK = 0.45; // tiles a second (1.35 m/s), an easy walk

// Someone walking to and fro between `a` and `b` ([x, z]) in a loop of `period` seconds, `phase` 0…1 into it: there, a pause,
// back, a pause. { x, z, face, walking } or, with `vanish`, null during the pauses (indoors, in the car).
function toAndFro(a, b, t, period, phase, vanish = false) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const walk = Math.max(1, long / WALK);
  const pause = Math.max(0.5, (period - 2 * walk) / 2);
  const s = mod(t / (2 * walk + 2 * pause) + phase, 1) * (2 * walk + 2 * pause);
  const along = (from, to, k) => {
    const face = Math.atan2(to[1] - from[1], to[0] - from[0]);
    return { x: from[0] + (to[0] - from[0]) * k, z: from[1] + (to[1] - from[1]) * k, face, walking: true };
  };
  if (s < walk) return along(a, b, s / walk);
  if (s < walk + pause) return vanish ? null : { x: b[0], z: b[1], face: Math.atan2(a[1] - b[1], a[0] - b[0]), walking: false }; // prettier-ignore
  if (s < 2 * walk + pause) return along(b, a, (s - walk - pause) / walk);
  return vanish ? null : { x: a[0], z: a[1], face: Math.atan2(b[1] - a[1], b[0] - a[0]), walking: false };
}
// Someone walking one way from `a` to `b` again and again, `period` seconds apart; null while the next has not set off.
function oneWay(a, b, t, period, phase) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const walk = long / WALK;
  const s = mod(t / period + phase, 1) * period;
  if (s > walk) return null;
  const k = s / walk;
  return {
    x: a[0] + (b[0] - a[0]) * k,
    z: a[1] + (b[1] - a[1]) * k,
    face: Math.atan2(b[1] - a[1], b[0] - a[0]),
    walking: true,
  };
}

// Who and what moves at one venue at time t: { people [{ x, z, y, face, walking, shirt? }], things [{ x, z, y, w, h, d, yaw, c }] },
// in its own L × S frame (x along its long side), as venues.js designs it. `id` seeds it.
export function venueLifeLocal(kind, L, S, colours, id, t) {
  const people = [];
  const things = [];
  const shape = venueShape(kind, L, S);
  if (kind === 'stadium') match(shape, colours, id, t, people, things);
  else if (kind === 'raceTrack') race(shape, L, colours, id, t, things);
  // fans coming in through the gates and going home (the arena's at its front door, the others' at their stands' backs)
  const fans = kind === 'arena' ? 14 : 8;
  for (let k = 0; k < fans; k++) {
    const r = unit(`${id}:fan${k}`);
    const start = [0.4 + r * (L - 0.8), S - 0.25];
    const door =
      kind === 'arena'
        ? [L / 2 + (r - 0.5) * L * 0.2, shape.cz + shape.b + 0.3]
        : [L * [0.25, 0.5, 0.75][k % 3], S - shape.m - 0.05];
    const walk = Math.hypot(door[0] - start[0], door[1] - start[1]) / WALK;
    const period = walk + 4 + r * 12;
    const p = k % 3 === 2 ? oneWay(door, start, t, period, r) : oneWay(start, door, t, period, r);
    if (p) people.push({ ...p, y: 0.02 });
  }
  return { people, things };
}

// Football: a ball that wanders over the pitch, each side's keeper at its goal and ten more round their places, drawn toward the
// ball (the nearest of each side on it), and a referee close by. Players face the way they run (Rex, 2026-12-31: no moonwalks),
// judged over the last `LOOK` seconds; one who hardly moves watches the ball.
const LOOK = 0.25; // seconds
const RUNS = 0.1; // tiles a second: slower than this a player stands and watches the ball
const DASH = 3; // tiles a second: faster than anyone runs, so the nearest to the ball changed
function match({ pitch }, colours, id, t, people, things) {
  const [now, then] = [matchAt(pitch, colours, id, t), matchAt(pitch, colours, id, t - LOOK)];
  const { ball } = now;
  things.push({ x: ball[0], z: ball[1], y: 0.05 + 0.15 * Math.abs(Math.sin(t * 2.3)), w: 0.12, h: 0.12, d: 0.12, yaw: 0, c: '#f6f6f2' }); // prettier-ignore
  now.players.forEach((p, k) => {
    if (p.face !== undefined) return people.push({ x: p.x, z: p.z, y: 0.03, face: p.face, walking: false, shirt: p.shirt }); // prettier-ignore
    const was = then.players[k];
    const [vx, vz] = [(p.x - was.x) / LOOK, (p.z - was.z) / LOOK];
    const speed = Math.hypot(vx, vz);
    const runs = speed > RUNS && speed < DASH;
    const face = runs ? Math.atan2(vz, vx) : Math.atan2(ball[1] - p.z, ball[0] - p.x);
    people.push({ x: p.x, z: p.z, y: 0.03, face, walking: runs, shirt: p.shirt });
  });
}
// Where the ball and everyone on the pitch are at time t: { ball, players [{ x, z, shirt, face? }] }, `face` for the keepers, who
// face the pitch whichever way they go along their line.
function matchAt({ x0, x1, z0, z1 }, colours, id, t) {
  const [mx, mz, pw, pd] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
  const phase = unit(id) * 50;
  const ballAt = (s) => [
    mx + (pw / 2 - 1) * 0.85 * Math.sin(0.23 * s + phase) * Math.cos(0.071 * s),
    mz + (pd / 2 - 0.8) * 0.8 * Math.sin(0.31 * s + 2 * phase),
  ];
  const ball = ballAt(t);
  const players = [];
  const shift = [(ball[0] - mx) * 0.5, (ball[1] - mz) * 0.45];
  const ROWS = [
    [0.18, [-0.3, -0.1, 0.1, 0.3]],
    [0.33, [-0.3, -0.1, 0.1, 0.3]],
    [0.44, [-0.12, 0.12]],
  ]; // a 4-4-2: back four, midfield four, two up front, as shares of the pitch from its own goal
  for (const [side, shirt] of [
    [1, colours.home],
    [-1, colours.away],
  ]) {
    const goal = side > 0 ? x0 + 0.5 : x1 - 0.5;
    // the keeper: on the line, following the ball across
    const kz = mz + Math.max(-1, Math.min(1, (ball[1] - mz) * 0.25));
    players.push({ x: goal + side * 0.5, z: kz, shirt: '#2a2a2a', face: side > 0 ? 0 : Math.PI });
    const field = [];
    ROWS.forEach(([deep, lanes], row) =>
      lanes.forEach((lane, n) => {
        const wob = unit(`${id}:${side}:${row}:${n}`) * 6;
        const home = [goal + side * deep * pw, mz + lane * pd * 1.25];
        field.push([
          home[0] + shift[0] + Math.sin(t * 0.4 + wob) * 0.8,
          home[1] + shift[1] * (0.6 + row * 0.2) + Math.cos(t * 0.33 + wob) * 0.6,
        ]);
      }),
    );
    // the nearest goes for the ball
    let near = 0;
    field.forEach((p, k) => {
      if (
        Math.hypot(p[0] - ball[0], p[1] - ball[1]) <
        Math.hypot(field[near][0] - ball[0], field[near][1] - ball[1])
      )
        near = k;
    });
    field[near] = [ball[0] - side * 0.35, ball[1] + side * 0.15];
    for (const p of field)
      players.push({
        x: Math.max(x0 + 0.2, Math.min(x1 - 0.2, p[0])),
        z: Math.max(z0 + 0.2, Math.min(z1 - 0.2, p[1])),
        shirt,
      });
  }
  const ref = [ball[0] + 1.6 * Math.sin(t * 0.2), ball[1] + 1.4];
  players.push({ x: ref[0], z: Math.min(z1 - 0.2, ref[1]), shirt: '#f0b429' });
  return { ball, players };
}

// A race: eight cars lapping, each at its own pace that comes and goes, on its own line across the track.
const CARS = ['#d23c3c', '#2e6fb5', '#f0b429', '#2f8a4c', '#f2f2ee', '#7d3c98', '#e67e22', '#1c1c1c'];
function race(shape, L, colours, id, t, things) {
  const lap = lapOf(shape);
  const base = Math.max(3, lap / 12); // a lap in about 12 seconds, the speed of a real race car on a track this size
  for (let k = 0; k < 8; k++) {
    const r = unit(`${id}:car${k}`);
    const v = base * (0.92 + 0.08 * r);
    const d = v * t - ((base * 0.05) / 0.07) * Math.cos(0.07 * t + k) - k * 2.2;
    const off = ((k % 3) - 1) * shape.tw * 0.25;
    const p = trackPoint(shape, d, off);
    things.push({ x: p.x, z: p.z, y: 0.05, w: 0.9, h: 0.22, d: 0.42, yaw: p.yaw, c: CARS[k] });
    things.push({ x: p.x, z: p.z, y: 0.27, w: 0.3, h: 0.1, d: 0.25, yaw: p.yaw, c: '#1c2430' }); // the cockpit
  }
}

// The same, turned and placed as the venue lies (venues.js venueDrawing): x, z from the venue's corner, `face` and `yaw` turned.
export function venueLife(venue, t) {
  const { rect, along, kind, colours, id } = venue;
  const [L, S] = along === 'u' ? [rect.w, rect.h] : [rect.h, rect.w];
  const life = venueLifeLocal(kind, L, S, colours, id, t);
  if (along === 'u') return life;
  const turn = (a) => Math.PI / 2 - a; // (dx, dz) → (dz, dx)
  return {
    people: life.people.map((p) => ({ ...p, x: p.z, z: p.x, face: turn(p.face) })),
    things: life.things.map((q) => ({ ...q, x: q.z, z: q.x, w: q.d, d: q.w, yaw: turn(q.yaw) })),
  };
}

// People at a bus stop at time t (planet-wide tiles): those waiting in its shelter, and while a bus stands in its bay (`bus`: { since },
// or null) those getting off at its front door and walking away, then those waiting getting on, one after another.
export function stopLife(stop, t, bus) {
  const len = stop.to - stop.from;
  const station = stop.kind === 'station';
  const people = [];
  const place = (along, s, face, walking) => {
    const [x, z] = stopPoint(stop, along, s);
    people.push({ x, z, y: 0.05, face, walking });
  };
  // someone `q` of the way from one place to another, facing the way they walk (not along the kerb while they cross the bay)
  const walk = ([a0, s0], [a1, s1], q) => {
    const [from, to] = [stopPoint(stop, a0, s0), stopPoint(stop, a1, s1)];
    place(a0 + (a1 - a0) * q, s0 + (s1 - s0) * q, Math.atan2(to[1] - from[1], to[0] - from[0]), true);
  };
  // facing the road: across toward it
  const [kerb, back] = [stopPoint(stop, 0, 0), stopPoint(stop, 0, 1)];
  const toRoad = Math.atan2(kerb[1] - back[1], kerb[0] - back[0]);
  const slot = Math.floor(t / 45);
  const waiting = 1 + (hs(`${stop.id}:wait${slot}`) % (station ? 9 : 4));
  const door = stop.dir > 0 ? len - 1.1 : 1.1; // along the bay: a bus's front door, behind its nose
  const e = bus ? t - bus.since : -1;
  for (let k = 0; k < waiting; k++) {
    const r = unit(`${stop.id}:${slot}:${k}`);
    const along = station ? 0.8 + r * (len - 1.6) : len / 2 - 1 + r * 2;
    const s = station
      ? 0.6 + unit(`${stop.id}:${slot}:${k}:s`) * 1.6
      : 0.5 + unit(`${stop.id}:${slot}:${k}:s`) * 0.3;
    if (e < 0) {
      place(along, s, toRoad + (r - 0.5) * 0.8, false);
      continue;
    }
    const go = 2.5 + k * 1.1; // seconds after the bus stopped that this one sets off for its door
    if (e < go) place(along, s, toRoad, false);
    else if (e < go + 1.6) {
      walk([along, s], [door, 0.1], (e - go) / 1.6);
    } // then on board
  }
  if (bus) {
    const off = 1 + (hs(`${stop.id}:${Math.floor(bus.since)}:off`) % 3);
    for (let j = 0; j < off; j++) {
      const start = 0.4 + j * 0.9;
      if (e < start || e > start + 4) continue;
      const away = door + (stop.dir > 0 ? -1 : 1) * (2 + j);
      walk([door, 0.1], [away, 0.4], (e - start) / 4);
    }
  }
  return people;
}

// People and moving things at a roadside stop at time t (planet-wide tiles).
export function siteLife(site, t) {
  const people = [];
  const things = [];
  const at = (along, s) => stopPoint(site, along, s);
  const add = (p) => p && people.push({ ...p, y: 0.05 });
  const { len, kind, id } = site;
  const shopDoor = { gas: [len / 2, 5.8], store: [len / 2, 4.4], carWash: [2, 4.3], charging: [len / 2, 5.4], motel: [3, 4.6], truckStop: [29, 9.2] }[kind]; // prettier-ignore
  const shoppers = { gas: 3, store: 4, carWash: 2, charging: 3, motel: 3, truckStop: 5 }[kind];
  for (let k = 0; k < shoppers; k++) {
    const r = unit(`${id}:shopper${k}`);
    const bay = at(1.5 + r * (Math.min(len, 14) - 3), FRONT - 1.2);
    add(toAndFro(bay, at(...shopDoor), t, 30 + r * 30, r, true));
  }
  // someone at the pumps, filling up
  if (kind === 'gas' || kind === 'truckStop')
    for (let a = 3; a < Math.min(len - 1, 13); a += 4) {
      const [x, z] = at(a + 0.35, 1.5);
      const r = unit(`${id}:pump${a}`);
      if (Math.sin(t * 0.05 + r * 6) > 0) people.push({ x, z, y: 0.05, face: 0, walking: false });
    }
  if (kind === 'motel' || kind === 'truckStop') {
    const [m0, m1] = kind === 'motel' ? [2, len - 2] : [2, 13];
    for (let k = 0; k < 3; k++) {
      const r = unit(`${id}:guest${k}`);
      const door = at(m0 + r * (m1 - m0), kind === 'motel' ? 8.3 : 9.2);
      add(toAndFro(at(m0 + r * (m1 - m0), FRONT - 1), door, t, 50 + r * 40, r, true));
    }
  }
  if (kind === 'truckStop')
    for (let k = 0; k < 4; k++) {
      const r = unit(`${id}:driver${k}`);
      add(toAndFro(at(3 + r * (len - 8), 16.5), at(31 + r * 3, 9.2), t, 60 + r * 40, r, true));
    }
  // a car rolling through the car wash, one after another
  const wash = kind === 'carWash' ? [1, len - 1, 6.7] : kind === 'truckStop' ? [27.5, len - 1, 6.8] : null;
  if (wash) {
    const [a0, a1, s] = wash;
    const k = mod(t / 24 + unit(id), 1);
    const [x, z] = at(a0 + 0.8 + (a1 - a0 - 1.6) * k, s);
    const yaw = site.axis === 'x' ? Math.PI / 2 : 0;
    things.push({ x, z, y: 0.05, w: 1.45, h: 0.45, d: 0.8, yaw, c: ['#c0392b', '#2e6fb5', '#f2f2ee', '#3a3f48'][Math.floor(t / 24) % 4] }); // prettier-ignore
    things.push({ x, z, y: 0.5, w: 0.8, h: 0.25, d: 0.72, yaw, c: '#86bcd8' });
  }
  return { people, things };
}
