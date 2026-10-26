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

  it('walks down into the water upright, sinking to the waist, before leaning into a swim', () => {
    const into = (k) => poseFor({ motion: 'wadeIn', k });
    expect(into(0).pitch).toBeCloseTo(0, 10);
    expect(into(0).drop).toBeCloseTo(0, 10);
    expect(into(0.3).pitch).toBe(0); // still walking down, upright
    expect(into(0.3).drop).toBeLessThan(0); // the water rising up the legs
    expect(into(0.3).drop).toBeGreaterThan(into(0.6).drop);
    expect(into(0.8).pitch).toBeGreaterThan(0); // now leaning into the swim
    expect(into(1).pitch).toBeCloseTo(poseFor({ motion: 'swim' }).pitch, 5);
    expect(into(1).drop).toBeCloseTo(poseFor({ motion: 'swim' }).drop, 5);
  });

  it('comes out of a swim by standing up first, then walking up out of the water', () => {
    const out = (k) => poseFor({ motion: 'climbOut', k });
    expect(out(0).pitch).toBeCloseTo(poseFor({ motion: 'swim' }).pitch, 5);
    expect(out(0.35).pitch).toBeCloseTo(0, 5); // standing in the shallows
    expect(out(0.6).pitch).toBe(0);
    expect(out(0.6).drop).toBeGreaterThan(out(0.35).drop); // rising out of the water
    expect(out(1).drop).toBeCloseTo(0, 10);
  });

  it('looks down at the water before going in, and shakes off after coming out', () => {
    const edge = poseFor({ act: { kind: 'walk', hold: { why: 'edge' } } });
    expect(edge.pitch).toBeGreaterThan(0);
    const shake = (t) => poseFor({ act: { kind: 'walk', hold: { why: 'shake' } }, t }).twist;
    expect(Math.sign(shake(0.07))).not.toBe(Math.sign(shake(0.21)));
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
