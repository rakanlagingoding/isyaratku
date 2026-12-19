import { describe, expect, it } from 'vitest';
import { addedWords, splitWords } from './addedWords';
import { translateRuleBased } from './ruleBased';

describe('addedWords (PRD F5: words not from lexicon.json of the input glosses)', () => {
  it('finds nothing when every word comes from the lexicon (reordering is not adding)', () => {
    expect(addedWords(['SAYA', 'MAKAN', 'SUDAH'], 'Saya sudah makan.')).toEqual([]);
  });

  it('finds function words a translator added', () => {
    expect(
      addedWords(['MEREKA', 'PULANG', 'RUMAH', 'SUDAH'], 'Mereka sudah pulang ke rumah.'),
    ).toEqual(['ke']);
  });

  it('treats changed word forms as added (LLM morphology)', () => {
    expect(addedWords(['SAYA', 'MINUM'], 'Saya meminum air.')).toEqual(['meminum', 'air']);
  });

  it('handles multi-word and hyphenated entries, names and capitals', () => {
    expect(addedWords(['TERIMA-KASIH', 'SAMA-SAMA'], 'Terima kasih, sama-sama!')).toEqual([]);
    expect(addedWords(['FS:RAKAN', 'TULI'], 'Rakan Tuli.')).toEqual([]);
  });

  it('ignores glosses missing from the lexicon instead of throwing', () => {
    expect(addedWords(['TIDAK-ADA-DI-LEKSIKON'], 'Halo.')).toEqual(['halo']);
  });

  it('agrees with Mode A on a real sentence', () => {
    const glosses = ['SAYA', 'MAKAN', 'SUDAH'];
    expect(addedWords(glosses, translateRuleBased(glosses))).toEqual([]);
  });
});

describe('splitWords', () => {
  it('keeps every character so the sentence can be rendered unchanged', () => {
    const parts = splitWords('Mereka pulang ke rumah.');
    expect(parts.map((p) => p.text).join('')).toBe('Mereka pulang ke rumah.');
    expect(parts.filter((p) => p.word).map((p) => p.text)).toEqual([
      'Mereka',
      'pulang',
      'ke',
      'rumah',
    ]);
  });
});
