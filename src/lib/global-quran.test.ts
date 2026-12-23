import { describe, expect, it } from 'vitest';
import { nextAvailableSurah } from './global-quran';

describe('nextAvailableSurah', () => {
  it('advances to the next surah in order', () => {
    expect(nextAvailableSurah(1, [1, 2, 3, 4])).toBe(2);
    expect(nextAvailableSurah(2)).toBe(3);
  });

  it('skips surahs the reciter does not have', () => {
    expect(nextAvailableSurah(1, [1, 3, 7])).toBe(3);
  });

  it('returns null after the last available surah', () => {
    expect(nextAvailableSurah(3, [1, 3])).toBeNull();
    expect(nextAvailableSurah(114)).toBeNull();
  });
});
