import { describe, it, expect } from 'vitest';
import { tempoAfterKey } from './tempo.js';

describe('tempoAfterKey', () => {
  it('sets the tempo with 0 to 3', () => {
    for (const key of ['0', '1', '2', '3']) expect(tempoAfterKey(key, 1, 1)).toBe(Number(key));
  });
  it('pauses with Esc, and carries on at the last running tempo with Esc again', () => {
    expect(tempoAfterKey('Escape', 3, 3)).toBe(0);
    expect(tempoAfterKey('Escape', 0, 3)).toBe(3);
  });
  it('ignores every other key', () => {
    for (const key of ['4', '9', 'w', ' ', '', '10', 'F1', 'ArrowUp'])
      expect(tempoAfterKey(key, 1, 1)).toBe(null);
  });
});
