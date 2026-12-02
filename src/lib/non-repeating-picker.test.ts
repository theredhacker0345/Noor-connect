import { beforeEach, describe, expect, it } from 'vitest';
import { pickNonRepeatingIndex } from './non-repeating-picker';

describe('pickNonRepeatingIndex', () => {
  beforeEach(() => localStorage.clear());

  it('handles degenerate lengths', () => {
    expect(pickNonRepeatingIndex({ storageKey: 'k', length: 0 })).toBe(0);
    expect(pickNonRepeatingIndex({ storageKey: 'k', length: 1 })).toBe(0);
  });

  it('never repeats the immediately preceding pick while alternatives exist', () => {
    const opts = { storageKey: 'daily-ayah', length: 5 };
    let previous = pickNonRepeatingIndex(opts);
    const recent = JSON.parse(localStorage.getItem('daily-ayah') ?? '[]');
    expect(recent[0]).toBe(previous);
    for (let i = 0; i < 20; i++) {
      const next = pickNonRepeatingIndex(opts);
      expect(next).not.toBe(previous);
      previous = next;
    }
  });

  it('honours exclusions', () => {
    const pick = pickNonRepeatingIndex({ storageKey: 'k2', length: 3, exclude: [0, 1] });
    expect(pick).toBe(2);
  });
});
