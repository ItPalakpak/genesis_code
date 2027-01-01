import { describe, it, expect } from 'vitest';
import {
  MOVES,
  EMOTES,
  NEUTRAL,
  STRIDE,
  poseOf,
  blend,
  gaitPose,
  idleMove,
  IDLE_AFTER,
  emoteDone,
  emoteOf,
} from './moves.js';
import { bodyOf, plantedHip, SHARES } from './body.js';
import { DEFAULT_LOOK } from './avatar.js';
import { FIGURE_HEIGHT } from './figure.js';

const angles = (p) => [
  p.pitch,
  p.lean,
  p.twist,
  p.side,
  p.head,
  p.turn,
  ...p.armL,
  ...p.armR,
  ...p.legL,
  ...p.legR,
];

describe('the lifelike body', () => {
  it('stands as tall as everyone else, with the head about an eighth of it', () => {
    const body = bodyOf(DEFAULT_LOOK);
    expect(body.height).toBeCloseTo(FIGURE_HEIGHT);
    const total = ['foot', 'shin', 'thigh', 'belly', 'chest', 'neck', 'head'].reduce(
      (t, k) => t + SHARES[k],
      0,
    );
    expect(total).toBeCloseTo(1, 1);
    expect(body.head / body.height).toBeCloseTo(0.13, 2);
    expect(bodyOf({ ...DEFAULT_LOOK, height: 'tall' }).height).toBeGreaterThan(body.height);
    expect(bodyOf({ ...DEFAULT_LOOK, build: 'broad' }).shoulderHalf).toBeGreaterThan(body.shoulderHalf);
  });

  it('keeps the feet on the ground: straight legs stand at full height, a crouch lower', () => {
    const body = bodyOf(DEFAULT_LOOK);
    expect(plantedHip(body, [0, 0, 0, 0], [0, 0, 0, 0])).toBeCloseTo(body.hip);
    const crouch = plantedHip(body, [1, 0, 2, 0], [1, 0, 2, 0]);
    expect(crouch).toBeLessThan(body.hip * 0.8);
    const sit = poseOf('sit', { t: 5 });
    expect(plantedHip(body, sit.legL, sit.legR)).toBeLessThan(body.hip * 0.35); // on the ground
  });
});

describe('moves', () => {
  it('has a sensible pose for every move at any time', () => {
    for (const move of MOVES)
      for (const t of [0, 0.3, 1.7, 5, 40]) {
        const p = poseOf(move, { t, phase: t % 1, speed: 1 });
        for (const a of angles(p)) {
          expect(Number.isFinite(a)).toBe(true);
          expect(Math.abs(a)).toBeLessThanOrEqual(Math.PI + 0.01);
        }
        expect(Math.min(p.legL[2], p.legR[2])).toBeGreaterThanOrEqual(0); // knees bend one way
      }
  });

  it('walks in a cycle, the arms swinging against the legs', () => {
    const a = gaitPose('walk', 0.25);
    expect(a.legL[0]).toBeGreaterThan(0);
    expect(a.armL[0]).toBeLessThan(0);
    expect(a.legR[0]).toBeLessThan(0);
    const [x, y] = [gaitPose('walk', 0.1), gaitPose('walk', 1.1)];
    x.legL.forEach((v, i) => expect(v).toBeCloseTo(y.legL[i]));
    expect(gaitPose('sprint', 0).lean).toBeGreaterThan(gaitPose('run', 0).lean);
    expect(STRIDE.sprint).toBeGreaterThan(STRIDE.walk);
  });

  it('stands and breathes, then now and then looks round, stretches, checks the time or taps a foot', () => {
    expect(idleMove(1).name).toBe('idle');
    const names = new Set();
    for (let t = IDLE_AFTER; t < IDLE_AFTER + 60; t += 0.5) names.add(idleMove(t).name);
    expect([...names].sort()).toEqual(['idle', 'look', 'stretch', 'tap', 'watch']);
  });

  it('has six emotes, some that end by themselves', () => {
    expect(EMOTES.map((e) => e.name)).toEqual(['wave', 'dance', 'cheer', 'bow', 'sit', 'clap']);
    expect(emoteDone('wave', 3)).toBe(true);
    expect(emoteDone('wave', 1)).toBe(false);
    expect(emoteDone('dance', 1000)).toBe(false);
    expect(emoteOf('bow').label).toBe('Bow');
    expect(poseOf('wave', { t: 1 }).armR[1]).toBeGreaterThan(2); // the arm up
    expect(poseOf('cheer', { t: 1 }).armL[1]).toBeGreaterThan(2);
  });

  it('flies stretched out and swims lying in the water', () => {
    expect(poseOf('fly', { speed: 1 }).pitch).toBeGreaterThan(1);
    expect(poseOf('fly', { speed: 1 }).grounded).toBe(false);
    expect(poseOf('swim', { t: 0.4 }).pitch).toBeGreaterThan(1);
    expect(poseOf('hover', { t: 1 }).pitch).toBeLessThan(0.2);
  });

  it('blends from one pose to another', () => {
    const a = poseOf('idle', { t: 0 });
    const b = poseOf('run', { phase: 0.25 });
    expect(blend(a, b, 0)).toEqual({ ...a });
    const mid = blend(a, b, 0.5);
    expect(mid.legL[0]).toBeCloseTo((a.legL[0] + b.legL[0]) / 2);
    expect(Object.keys(mid).sort()).toEqual(Object.keys(NEUTRAL).sort());
  });
});
