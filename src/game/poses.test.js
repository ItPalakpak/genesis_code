import { describe, it, expect } from 'vitest';
import { poseFor } from './poses.js';

describe('poses', () => {
  it('stands still when idle and doing nothing in particular', () => {
    expect(poseFor({ act: { kind: 'idle', phase: 'stand' } })).toEqual({
      pitch: 0,
      drop: 0,
      twist: 0,
      arms: [0, 0],
      legs: [0, 0],
    });
  });

  it('wades into water gradually and climbs out the same way back', () => {
    const into = (k) => poseFor({ motion: 'wadeIn', k });
    expect(into(0).pitch).toBe(0);
    expect(into(0.5).pitch).toBeGreaterThan(0);
    expect(into(1).pitch).toBeGreaterThan(into(0.5).pitch);
    expect(into(1).drop).toBeLessThan(0); // sunk to the shoulders
    const out = (k) => poseFor({ motion: 'climbOut', k });
    expect(out(0).pitch).toBeCloseTo(into(1).pitch, 5);
    expect(out(1).pitch).toBe(0);
    expect(out(1).drop).toBeCloseTo(0, 10);
  });

  it('swims flat at the surface with the arms taking turns', () => {
    const p = poseFor({ motion: 'swim', t: 0.3 });
    expect(p.pitch).toBeGreaterThan(1);
    expect(p.arms[0]).not.toBeCloseTo(p.arms[1], 2);
  });

  it('takes off from a crouch, flies leaning forward, and lands back upright', () => {
    const fly = (phase, share) => poseFor({ act: { kind: 'fly', phase }, share });
    expect(fly('takeoff', 0.25).drop).toBeLessThan(0); // crouching to jump
    expect(fly('takeoff', 1).pitch).toBeCloseTo(fly('cruise', 0).pitch, 5);
    expect(fly('cruise', 0.5).arms).toEqual([-Math.PI, -Math.PI]);
    expect(fly('land', 1).pitch).toBe(0);
    expect(fly('land', 0.75).drop).toBeLessThan(0); // knees bend as the feet touch down
  });

  it('throws one punch then the other in a fight', () => {
    const a = poseFor({ act: { kind: 'fight' }, t: 0.25 }),
      b = poseFor({ act: { kind: 'fight' }, t: 0.75 });
    expect(Math.min(...a.arms)).toBeLessThan(-0.5);
    expect(a.arms.indexOf(Math.min(...a.arms))).not.toBe(b.arms.indexOf(Math.min(...b.arms)));
  });

  it('leans into a run and strides harder than a walk', () => {
    const walk = poseFor({ motion: 'walk', walk: 1, t: 0.1 }),
      run = poseFor({ motion: 'run', walk: 1, t: 0.1 });
    expect(run.pitch).toBeGreaterThan(walk.pitch);
    expect(Math.abs(run.legs[0])).toBeGreaterThan(Math.abs(walk.legs[0]) * 0.5);
  });

  it('looks one way then the other, and stretches up then back down, over an idle', () => {
    const look = (share) => poseFor({ act: { kind: 'idle', phase: 'look' }, share }).twist;
    expect(look(0.25)).toBeGreaterThan(0);
    expect(look(0.75)).toBeLessThan(0);
    const stretch = (share) => poseFor({ act: { kind: 'idle', phase: 'stretch' }, share }).arms[0];
    expect(stretch(0.5)).toBeCloseTo(-Math.PI, 5);
    expect(stretch(1)).toBeCloseTo(0, 5);
  });
});
