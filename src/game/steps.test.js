import { describe, it, expect } from 'vitest';
import { runSteps, WAIT } from './steps.js';

function* count(n) {
  for (let i = 0; i < n; i++) yield i;
  return 'made';
}

describe('runSteps', () => {
  it('runs to the end when time is no matter', () => {
    expect(runSteps(count(500))).toEqual({ done: true, value: 'made' });
  });

  it('stops when the time is up and carries on where it was', () => {
    const steps = count(2);
    expect(runSteps(steps, 0)).toEqual({ done: false, value: 0 });
    expect(runSteps(steps, 0)).toEqual({ done: false, value: 1 });
    expect(runSteps(steps, 0)).toEqual({ done: true, value: 'made' });
  });

  it('stops at a step that has to wait, however much time is left', () => {
    const steps = (function* () {
      yield WAIT;
      return 'made';
    })();
    expect(runSteps(steps)).toEqual({ done: false, value: WAIT });
    expect(runSteps(steps)).toEqual({ done: true, value: 'made' });
  });

  it('passes on what goes wrong', () => {
    const steps = (function* () {
      yield;
      throw new Error('no ground');
    })();
    expect(() => runSteps(steps)).toThrow('no ground');
  });
});
