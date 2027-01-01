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
const walk = (ground) => (p, keys, dt) => walkStep(p, keys, dt, ground);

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

describe('walking', () => {
  it('walks forward at walking pace, faster running, and stays on flat ground', () => {
    const p = run(standing(), { ...still, forward: 1 }, 60, walk(flat));
    expect(p.z).toBeCloseTo(-WALK.speed, 1);
    expect(p.y).toBe(2);
    expect(p.onGround).toBe(true);
    const r = run(standing(), { ...still, forward: 1, run: true }, 60, walk(flat));
    expect(r.z).toBeCloseTo(-WALK.run, 1);
  });

  it('goes no faster diagonally', () => {
    const p = run(standing(), { ...still, forward: 1, side: 1 }, 60, walk(flat));
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(WALK.speed, 1);
  });

  it('climbs a kerb but not a wall, sliding along it', () => {
    const kerb = (x, z) => (z < -0.5 ? 2.2 : 2);
    expect(run(standing(), { ...still, forward: 1 }, 60, walk(kerb)).y).toBeCloseTo(2.2);
    const wall = (x, z) => (z < -0.5 ? 6 : 2);
    const p = run(standing(), { ...still, forward: 1, side: 1 }, 60, walk(wall));
    expect(p.z).toBeGreaterThan(-0.5);
    expect(p.x).toBeGreaterThan(0.5); // slid along
  });

  it('jumps and comes down again', () => {
    let p = walkStep(standing(), { ...still, jump: true }, 1 / 60, flat);
    expect(p.onGround).toBe(false);
    let top = p.y;
    for (let i = 0; i < 120; i++) {
      p = walkStep(p, still, 1 / 60, flat);
      top = Math.max(top, p.y);
    }
    expect(top).toBeGreaterThan(2.4);
    expect(p.y).toBe(2);
    expect(p.onGround).toBe(true);
  });

  it('steps down a stair but falls off a roof', () => {
    const stair = (x, z) => (z < -0.5 ? 1.6 : 2);
    const a = run(standing(), { ...still, forward: 1 }, 30, walk(stair));
    expect(a.y).toBeCloseTo(1.6);
    const roof = (x, z) => (z < -0.5 ? -8 : 2);
    let p = standing();
    let fell = false;
    for (let i = 0; i < 200; i++) {
      p = walkStep(p, { ...still, forward: 1 }, 1 / 60, roof);
      if (!p.onGround) fell = true;
    }
    expect(fell).toBe(true);
    expect(p.y).toBe(-8);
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
    for (let i = 0; i < 600; i++) p = walkStep(p, still, 1 / 60, deep);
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
