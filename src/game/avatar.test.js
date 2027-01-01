import { describe, it, expect } from 'vitest';
import {
  DEFAULT_LOOK,
  HAIRSTYLES,
  OUTFITS,
  OUTFIT_PARTS,
  HAIR_PARTS,
  checkLook,
  randomLook,
  lookColours,
  bodyScale,
  baseHair,
  otherCamera,
  newMe,
} from './avatar.js';
import { HAIRSTYLES as SHARED_HAIR, FIGURE_HEIGHT } from './figure.js';

describe('your character', () => {
  it('starts with a look the rules accept', () => {
    expect(checkLook(DEFAULT_LOOK)).toEqual(DEFAULT_LOOK);
    expect(newMe()).toEqual({ look: DEFAULT_LOOK, cam: 'third' });
  });

  it('makes random looks the rules accept, the same for the same seed', () => {
    for (let seed = 1; seed < 60; seed++) expect(() => checkLook(randomLook(seed))).not.toThrow();
    expect(randomLook(7)).toEqual(randomLook(7));
    expect(randomLook(7)).not.toEqual(randomLook(8));
    expect(randomLook(7, 'Rex').name).toBe('Rex');
  });

  it('trims the name and lower-cases colours', () => {
    expect(checkLook({ ...DEFAULT_LOOK, name: '  Rex ', top: '#ABCDEF' })).toMatchObject({
      name: 'Rex',
      top: '#abcdef',
    });
  });

  it.each([
    ['an empty name', { name: '   ' }, /Name/],
    ['a name with a control character', { name: 'a\u0007b' }, /control/],
    ['an unknown body', { build: 'huge' }, /Body/],
    ['an unknown height', { height: 'giant' }, /Height/],
    ['an unknown hairstyle', { hairstyle: 'mohawk' }, /Hair/],
    ['an unknown outfit', { outfit: 'nothing' }, /Outfit/],
    ['a skin that is no colour', { skin: 'pink' }, /Skin/],
    ['a shoe colour that is no colour', { shoes: '#12345' }, /Shoes/],
  ])('refuses %s', (_, change, message) => {
    expect(() => checkLook({ ...DEFAULT_LOOK, ...change })).toThrow(message);
  });

  it('refuses no look at all', () => {
    expect(() => checkLook(null)).toThrow(/missing/);
    expect(() => checkLook([])).toThrow(/missing/);
  });

  it('wears one of the shared hairstyles underneath, or none when bald', () => {
    for (const style of HAIRSTYLES) {
      const base = baseHair(style);
      if (style === 'bald') expect(base).toBeNull();
      else expect(SHARED_HAIR).toContain(base);
    }
  });

  it('has pieces for every outfit, each coloured by a role the look gives', () => {
    const colours = lookColours(DEFAULT_LOOK);
    for (const outfit of OUTFITS) {
      expect(OUTFIT_PARTS[outfit]).toBeDefined();
      for (const part of OUTFIT_PARTS[outfit]) {
        expect(colours[part.role]).toMatch(/^#/);
        expect(part.size.every((v) => v > 0)).toBe(true);
        expect(part.at[1]).toBeLessThan(FIGURE_HEIGHT + 0.2); // nothing floats over the head
      }
    }
    for (const parts of Object.values(HAIR_PARTS))
      for (const part of parts) expect(part.at[1]).toBeGreaterThan(0.9); // hair stays on the head
  });

  it('colours a robe down to the feet and scales the body by build and height', () => {
    expect(lookColours({ ...DEFAULT_LOOK, outfit: 'robe' }).pants).toBe(DEFAULT_LOOK.top);
    expect(bodyScale(DEFAULT_LOOK)).toEqual([1, 1, 1]);
    const [w, h] = bodyScale({ ...DEFAULT_LOOK, build: 'broad', height: 'tall' });
    expect(w).toBeGreaterThan(1);
    expect(h).toBeGreaterThan(1);
  });

  it('switches between the two cameras', () => {
    expect(otherCamera('third')).toBe('first');
    expect(otherCamera('first')).toBe('third');
  });
});
