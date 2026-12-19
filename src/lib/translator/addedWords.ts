// F7 `TranslationText`: which words of a sentence the translator added (PRD F5 `addedWords`):
// words that are not the lexicon.json word of any input gloss. Computed on the client for both
// Mode A and Mode B; reordering is not adding, a changed word form is.

import lexicon from '../../data/lexicon.json';
import vocab from '../../data/vocab.json';

const ENTRIES: Record<string, { word: string } | undefined> = lexicon.entries;
const FS = vocab.fingerspellPrefix;
// A word: letters, optionally joined by hyphens ("sama-sama"). Everything else is kept as-is.
const WORD = /\p{L}+(?:-\p{L}+)*/gu;

/** The sentence cut into word and non-word parts; joining every `text` gives the sentence back. */
export function splitWords(sentence: string): Array<{ text: string; word: boolean }> {
  const parts: Array<{ text: string; word: boolean }> = [];
  let last = 0;
  for (const m of sentence.matchAll(WORD)) {
    if (m.index > last) parts.push({ text: sentence.slice(last, m.index), word: false });
    parts.push({ text: m[0], word: true });
    last = m.index + m[0].length;
  }
  if (last < sentence.length) parts.push({ text: sentence.slice(last), word: false });
  return parts;
}

/** Lower-case words that come from the glosses themselves. */
export function sourceWords(glosses: readonly string[]): Set<string> {
  const words = new Set<string>();
  for (const g of glosses) {
    const text = g.startsWith(FS) ? g.slice(FS.length) : ENTRIES[g]?.word;
    for (const m of (text ?? '').matchAll(WORD)) words.add(m[0].toLowerCase());
  }
  return words;
}

/** Lower-case words of `sentence` that are not from the glosses, in order. */
export function addedWords(glosses: readonly string[], sentence: string): string[] {
  const source = sourceWords(glosses);
  return splitWords(sentence)
    .filter((p) => p.word && !source.has(p.text.toLowerCase()))
    .map((p) => p.text.toLowerCase());
}
