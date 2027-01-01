import { describe, it, expect } from 'vitest';
import {
  WALK,
  FLY,
  STREET_SKY,
  walkStep,
  flyStep,
  forwardOf,
  rightOf,
  streetFlySpeed,
  spaceFlySpeed,
  leavesStreet,
  leavesSpace,
  touchesGlobe,
  nearest,
  cameraFor,
  zoomThird,
  THIRD,
  lookAt,
  clampPitch,
  PITCH_MAX,
  moveOf,
  gaitOf,
  turnToward,
} from './play.js';

const still = { forward: 0, side: 0, up: 0, down: 0, jump: false, run: false };
const standing = (o = {}) => ({
  x: 0,
  y: 2,
  z: 0,
  yaw: 0,
  pitch: 0,
  vy: 0,
  onGround: true,
  flying: false,
  ...o,
});
const flat = () => 2;
// Runs `n` steps of 1/60 s.
const run = (p, keys, n, step) => {
  for (let i = 0; i < n; i++) p = step(p, keys, 1 / 60);
  return p;
};

describe('which way is which', () => {
  it('faces −z at yaw 0, with +x on the right', () => {
    expect(forwardOf(0).z).toBeCloseTo(-1);
    expect(rightOf(0).x).toBeCloseTo(1);
    expect(forwardOf(Math.PI / 2).x).toBeCloseTo(-1); // turned left
    expect(forwardOf(0, Math.PI / 2).y).toBeCloseTo(1);
  });

  it('looks at a point', () => {
    const { yaw, pitch } = lookAt({ x: 0, y: 0, z: 0 }, { x: 5, y: 0, z: 0 });
    const f = forwardOf(yaw, pitch);
    expect(f.x).toBeCloseTo(1);
    expect(pitch).toBeCloseTo(0);
    expect(clampPitch(9)).toBe(PITCH_MAX);
  });
});

const M = 1 / 3; // a metre, in blocks
const world = (ground = flat, more = {}) => ({ groundAt: ground, height: 0.58, ...more });
const walk = (ground, more) => (p, keys, dt) => walkStep(p, keys, dt, world(ground, more));
const speedOf = (p) => Math.hypot(p.vx, p.vz);

describe('walking', () => {
  it('gets up to walking pace, running pace and sprinting pace as people do', () => {
    const w = run(standing(), { ...still, forward: 1 }, 120, walk(flat));
    expect(speedOf(w)).toBeCloseTo(WALK.speed, 3);
    expect(w.z).toBeLessThan(0); // forward is −z
    expect(w.y).toBe(2);
    expect(run(standing(), { ...still, forward: 1, run: true }, 120, walk(flat)).vz).toBeCloseTo(
      -WALK.run,
      3,
    );
    expect(run(standing(), { ...still, forward: 1, sprint: true }, 120, walk(flat)).vz).toBeCloseTo(-WALK.sprint, 3); // prettier-ignore
    expect(WALK.speed).toBeCloseTo(1.5 * M); // metres a second, as blocks
    expect(WALK.sprint).toBeCloseTo(7.5 * M);
  });

  it('takes a moment to get going and to stop', () => {
    const first = walkStep(standing(), { ...still, forward: 1, run: true }, 1 / 60, world());
    expect(speedOf(first)).toBeLessThan(WALK.run * 0.2);
    const going = run(standing(), { ...still, forward: 1, run: true }, 120, walk(flat));
    const stopping = walkStep(going, still, 1 / 60, world());
    expect(speedOf(stopping)).toBeGreaterThan(0);
    expect(speedOf(run(going, still, 60, walk(flat)))).toBe(0);
  });

  it('goes no faster diagonally', () => {
    const p = run(standing(), { ...still, forward: 1, side: 1 }, 120, walk(flat));
    expect(speedOf(p)).toBeCloseTo(WALK.speed, 3);
  });

  it('turns the body toward where it goes, or where the player looks in first person', () => {
    const right = run(standing(), { ...still, side: 1 }, 60, walk(flat));
    expect(right.facing).toBeCloseTo(-Math.PI / 2, 1); // facing +x
    const first = run(standing(), { ...still, side: 1, faceLook: true }, 60, walk(flat));
    expect(first.facing).toBeCloseTo(0);
  });

  it('runs out of breath sprinting, and gets it back', () => {
    let p = standing();
    for (let i = 0; i < 60 * (WALK.sprintFor + 2); i++)
      p = walkStep(p, { ...still, forward: 1, sprint: true }, 1 / 60, world());
    expect(p.tired).toBe(true);
    expect(speedOf(p)).toBeLessThanOrEqual(WALK.speed + 1e-9); // down to a walk
    p = run(p, still, 60 * WALK.breathBack, walk(flat));
    expect(p.stamina).toBe(1);
    expect(p.tired).toBe(false);
  });

  it('climbs a kerb but not a wall, sliding along it', () => {
    const kerb = (x, z) => (z < -0.5 ? 2.2 : 2);
    expect(run(standing(), { ...still, forward: 1 }, 120, walk(kerb)).y).toBeCloseTo(2.2);
    const wall = (x, z) => (z < -0.5 ? 6 : 2);
    const p = run(standing(), { ...still, forward: 1, side: 1 }, 240, walk(wall));
    expect(p.z).toBeGreaterThan(-0.5);
    expect(p.x).toBeGreaterThan(0.3); // slid along
  });

  it('bumps into what stands in the way when running, and is stopped short', () => {
    const tree = (fx, fz, tx, tz) => (tz < -1 ? 'tree' : null);
    let p = standing();
    let bumped = null;
    for (let i = 0; i < 300 && !bumped; i++) {
      p = walkStep(p, { ...still, forward: 1, run: true }, 1 / 60, world(flat, { blocked: tree }));
      bumped = p.bump?.what;
    }
    expect(bumped).toBe('tree');
    expect(speedOf(p)).toBe(0);
    expect(p.z).toBeGreaterThan(-1);
    // walking into it only stops you
    const slow = run(standing(), { ...still, forward: 1 }, 300, walk(flat, { blocked: tree }));
    expect(slow.bump).toBeNull();
    expect(slow.z).toBeGreaterThan(-1);
  });

  it('jumps half a metre and comes down again', () => {
    let p = walkStep(standing(), { ...still, jump: true }, 1 / 60, world());
    expect(p.onGround).toBe(false);
    let top = p.y;
    for (let i = 0; i < 120; i++) {
      p = walkStep(p, still, 1 / 60, world());
      top = Math.max(top, p.y);
    }
    expect((top - 2) * 3).toBeGreaterThan(0.45);
    expect((top - 2) * 3).toBeLessThan(0.7);
    expect(p.y).toBe(2);
    expect(p.onGround).toBe(true);
  });

  it('steps down a stair, but a long fall ends on bent knees or a hand', () => {
    const stair = (x, z) => (z < -0.5 ? 1.7 : 2);
    expect(run(standing(), { ...still, forward: 1 }, 120, walk(stair)).y).toBeCloseTo(1.7);
    const roof = (x, z) => (z < -0.5 ? -8 : 2);
    let p = standing();
    let land = null;
    for (let i = 0; i < 400 && !land; i++) {
      p = walkStep(p, { ...still, forward: 1, run: true }, 1 / 60, world(roof));
      land = p.land?.kind;
    }
    expect(land).toBe('landHard');
    expect(p.y).toBe(-8);
  });

  it('swims in deep water with the head out, and climbs out onto the side', () => {
    const sea = { groundAt: (x, z) => (z < -1 ? 0 : 2), waterAt: (x, z) => (z < -1 ? 1.9 : null) };
    let p = standing();
    for (let i = 0; i < 600; i++) p = walkStep(p, { ...still, forward: 1 }, 1 / 60, world(sea.groundAt, sea));
    expect(p.swimming).toBe(true);
    expect(p.y).toBeCloseTo(1.9 - 0.58 * 0.55, 1);
    expect(speedOf(p)).toBeLessThanOrEqual(WALK.swim + 1e-9);
    const back = run({ ...p, yaw: Math.PI }, { ...still, forward: 1 }, 600, walk(sea.groundAt, sea));
    expect(back.swimming).toBe(false);
    expect(back.y).toBe(2);
  });

  it('ends an emote on moving', () => {
    const p = walkStep(
      standing({ emote: { name: 'wave', t: 0 } }),
      { ...still, forward: 1 },
      1 / 60,
      world(),
    );
    expect(p.emote).toBeNull();
    const q = walkStep(standing({ emote: { name: 'sit', t: 0 } }), still, 1 / 60, world());
    expect(q.emote.name).toBe('sit');
  });
});

describe('what the body is doing', () => {
  it('names the move for moves.js', () => {
    expect(moveOf(standing()).name).toBe('idle');
    expect(moveOf(standing({ vx: 0, vz: -WALK.speed })).name).toBe('walk');
    expect(moveOf(standing({ vz: -WALK.run })).name).toBe('run');
    expect(moveOf(standing({ vz: -WALK.sprint })).name).toBe('sprint');
    expect(moveOf(standing({ onGround: false, airborne: 0.5, vy: 1 })).name).toBe('rise');
    expect(moveOf(standing({ onGround: false, airborne: 0.5, vy: -1 })).name).toBe('fall');
    expect(moveOf(standing({ onGround: false, airborne: 0.05, vy: -1 })).name).toBe('idle'); // a step down
    expect(moveOf(standing({ land: { kind: 'landHard', t: 0.1 } })).name).toBe('landHard');
    expect(moveOf(standing({ bump: { what: 'tree', t: 0 } })).name).toBe('bump');
    expect(moveOf(standing({ swimming: true })).name).toBe('tread');
    expect(moveOf(standing({ swimming: true, vz: -WALK.swim })).name).toBe('swim');
    expect(moveOf(standing({ flying: true, pace: 0 })).name).toBe('hover');
    expect(moveOf(standing({ flying: true, pace: 1 })).name).toBe('fly');
    expect(moveOf(standing({ emote: { name: 'dance', t: 1 } })).name).toBe('dance');
    expect(moveOf(standing({ still: 20 })).name).not.toBe(undefined);
  });

  it('knows the gaits by speed', () => {
    expect(gaitOf(0)).toBeNull();
    expect(gaitOf(WALK.speed)).toBe('walk');
    expect(gaitOf(WALK.run)).toBe('run');
    expect(gaitOf(WALK.sprint)).toBe('sprint');
    expect(turnToward(0, 3, 0.5)).toBeCloseTo(0.5);
    expect(turnToward(3, -3, 1)).toBeGreaterThan(3); // the short way round
  });
});

describe('flying', () => {
  it('goes faster the higher it is, up to a limit', () => {
    expect(streetFlySpeed(0)).toBe(FLY.speed);
    expect(streetFlySpeed(100)).toBeGreaterThan(streetFlySpeed(10));
    expect(streetFlySpeed(1e9)).toBe(FLY.max);
    expect(spaceFlySpeed(90)).toBeCloseTo(10);
  });

  it('flies where it looks, straight up with Space, and faster with Shift', () => {
    const up = flyStep(standing({ pitch: Math.PI / 2 }), { forward: 1 }, 1, 10);
    expect(up.y).toBeCloseTo(12);
    const rise = flyStep(standing(), { up: 1 }, 1, 10);
    expect(rise.y).toBeCloseTo(12);
    const fast = flyStep(standing(), { forward: 1, run: true }, 1, 10);
    expect(fast.z).toBeCloseTo(-10 * FLY.boost);
  });

  it('lands when it comes down onto the ground, not when it climbs away', () => {
    const down = flyStep(standing({ y: 2.1, flying: true }), { down: 1 }, 1, 10, flat);
    expect(down.landed).toBe(true);
    expect(down.flying).toBe(false);
    expect(down.y).toBe(2);
    const away = flyStep(standing({ y: 2, flying: true }), { up: 1 }, 0.1, 10, flat);
    expect(away.landed).toBe(false);
  });

  it('leaves a street past its sky and a space map past its furthest view', () => {
    expect(leavesStreet(2 + STREET_SKY + 1, 2)).toBe(true);
    expect(leavesStreet(500, 2)).toBe(false);
    expect(leavesSpace(111, 110)).toBe(true);
    expect(leavesSpace(50, 110)).toBe(false);
    expect(touchesGlobe(10.1, 10, 1)).toBe(true);
    expect(touchesGlobe(12, 10, 1)).toBe(false);
  });
});

describe('places and the camera', () => {
  it('finds the nearest place within reach', () => {
    const places = [
      { tile: 'a', at: { x: 5, y: 0, z: 0 } },
      { tile: 'b', at: { x: 2, y: 0, z: 0 } },
    ];
    expect(nearest(places, { x: 0, y: 0, z: 0 }, 3).tile).toBe('b');
    expect(nearest(places, { x: 0, y: 0, z: 0 }, 1)).toBeNull();
  });

  it('looks out of the eyes in first person and from behind in third', () => {
    const p = standing();
    const first = cameraFor(p, 'first', 1, 4);
    expect(first.eye.y).toBeCloseTo(3);
    expect(first.at.z).toBeLessThan(first.eye.z); // ahead
    const third = cameraFor(p, 'third', 1, 4);
    expect(third.eye.z).toBeCloseTo(4); // behind
    expect(third.eye.y).toBeGreaterThan(3); // a little above
  });

  it('zooms the third-person camera within its limits', () => {
    expect(zoomThird(THIRD.start, 1)).toBeGreaterThan(THIRD.start);
    expect(zoomThird(THIRD.start, -100)).toBe(THIRD.near);
    expect(zoomThird(THIRD.start, 100)).toBe(THIRD.far);
  });
});

describe('falling', () => {
  it('falls no faster than a skydiver', () => {
    const deep = () => -1e6;
    let p = standing({ onGround: false, y: 5000 });
    for (let i = 0; i < 900; i++) p = walkStep(p, still, 1 / 60, world(deep));
    expect(p.vy).toBe(-WALK.fall);
  });
});

describe('flying round a globe', () => {
  it('goes up and down along the way it is given', () => {
    const p = flyStep(standing({ x: 10, y: 0, z: 0 }), { down: 1 }, 1, 2, null, { x: 1, y: 0, z: 0 });
    expect(p.x).toBeCloseTo(8);
    expect(p.y).toBeCloseTo(0);
  });
});
