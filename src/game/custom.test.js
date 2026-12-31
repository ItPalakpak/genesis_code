import { describe, it, expect } from 'vitest';
import { checkCustom, esc, NAME_MAX } from './custom.js';
import { TIERS } from './world.js';

const valid = () => ({
  name: '  Rex  ',
  col: '#A1B2C3',
  f: 1,
  t: 12,
  st: { pow: 50, spd: 1, dur: 99, int: 50, cha: 50 },
});

describe('checkCustom', () => {
  it('returns a clean character: trimmed name, lower-case colour, only known fields', () => {
    expect(checkCustom({ ...valid(), hero: 1, extra: 'x' })).toEqual({
      name: 'Rex',
      col: '#a1b2c3',
      f: 1,
      t: 12,
      st: { pow: 50, spd: 1, dur: 99, int: 50, cha: 50 },
    });
  });

  it('accepts Independent (faction -1) and the top tier', () => {
    const top = TIERS.length - 1;
    expect(checkCustom({ ...valid(), f: -1, t: top })).toMatchObject({ f: -1, t: top });
  });

  it('keeps HTML-looking names as plain text (escaping happens on display)', () => {
    expect(checkCustom({ ...valid(), name: '<img src=x>' }).name).toBe('<img src=x>');
  });

  const bad = [
    ['missing data', () => null],
    ['an empty name', (v) => ({ ...v, name: '   ' })],
    ['a name that is too long', (v) => ({ ...v, name: 'x'.repeat(NAME_MAX + 1) })],
    ['a name with a control character', (v) => ({ ...v, name: 'Re\nx' })],
    ['a name that is not text', (v) => ({ ...v, name: 42 })],
    ['a colour that is not #rrggbb', (v) => ({ ...v, col: 'red' })],
    ['a colour with CSS tricks', (v) => ({ ...v, col: '#000;background:url(x)' })],
    ['a tier above the scale', (v) => ({ ...v, t: TIERS.length })],
    ['a stat of 0', (v) => ({ ...v, st: { ...v.st, pow: 0 } })],
    ['a missing stat', (v) => ({ ...v, st: { pow: 50 } })],
    ['a faction out of range', (v) => ({ ...v, f: 3 })],
  ];
  for (const [name, make] of bad) {
    it('rejects ' + name, () => {
      expect(() => checkCustom(make(valid()))).toThrow();
    });
  }
});

describe('esc', () => {
  it('makes HTML special characters harmless', () => {
    expect(esc(`<img src=x onerror="a('b')">&`)).toBe(
      '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;',
    );
  });

  it('leaves normal text alone', () => {
    expect(esc('Aren the Wanderer · 2')).toBe('Aren the Wanderer · 2');
  });
});
