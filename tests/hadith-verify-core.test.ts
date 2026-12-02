import { describe, expect, it } from 'vitest';
import {
  normalizeArabic,
  normalizeEnglish,
  shingles,
  signatureSimilarity,
  minhashSignature,
  SIGNATURE_LENGTH,
} from '../scripts/hadith-verify-core.mjs';

describe('hadith verifier core', () => {
  it('normalizes Arabic letter forms and strips diacritics', () => {
    expect(normalizeArabic('إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ'))
      .toBe(normalizeArabic('انما الاعمال بالنيات'));
  });

  it('normalizes English for the second corpus', () => {
    expect(normalizeEnglish('Actions are judged by intentions!'))
      .toBe('actions are judged by intentions');
  });

  it('builds word-bigram shingles', () => {
    expect([...shingles('a b c')]).toEqual(['a b', 'b c']);
    expect([...shingles('only')]).toEqual(['only']);
  });

  it('produces comparable MinHash signatures', () => {
    const a = minhashSignature(shingles(normalizeArabic('انما الاعمال بالنيات')));
    const same = minhashSignature(shingles(normalizeArabic('إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ')));
    const different = minhashSignature(shingles(normalizeArabic('الحمد لله رب العالمين')));
    expect(a.length).toBe(SIGNATURE_LENGTH);
    expect(signatureSimilarity(a, 0, same, 0)).toBe(1);
    expect(signatureSimilarity(a, 0, different, 0)).toBeLessThan(1);
  });
});
