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
      {/* A new sentence is a new element, so it fades in (index.css .appear). */}
      <p key={sentence} className="appear text-[1.75rem] leading-9 font-bold tracking-[-0.015em]">
        {parts.map((p, i) =>
          p.added ? (
            <u key={i} className="decoration-tint decoration-2 underline-offset-4">
              {p.text}
            </u>
          ) : (
            <span key={i}>{p.text}</span>
          ),
        )}
      </p>
      {anyAdded && <p className="mt-1 text-xs text-sub">Garis bawah: kata tambahan penerjemah</p>}
    </>
  );
}
