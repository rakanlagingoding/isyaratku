import { sourceWords, splitWords } from '../lib/translator/addedWords';

type Props = { sentence: string; glosses: readonly string[] };

/**
 * PRD F7: the result sentence; words the translator added (not from lexicon.json of the glosses)
 * are underlined, so it shows what was translated rather than copied. Without the source glosses
 * (e.g. an older sentence) nothing is marked.
 */
export default function TranslationText({ sentence, glosses }: Props) {
  const source = sourceWords(glosses);
  const parts = splitWords(sentence).map((p) => ({
    ...p,
    added: glosses.length > 0 && p.word && !source.has(p.text.toLowerCase()),
  }));
  const anyAdded = parts.some((p) => p.added);
  return (
    <>
      <p className="text-3xl font-bold text-white">
        {parts.map((p, i) =>
          p.added ? (
            <u key={i} className="decoration-sky-400 decoration-2 underline-offset-4">
              {p.text}
            </u>
          ) : (
            <span key={i}>{p.text}</span>
          ),
        )}
      </p>
      {anyAdded && (
        <p className="mt-1 text-xs text-slate-400">Garis bawah: kata tambahan penerjemah</p>
      )}
    </>
  );
}
