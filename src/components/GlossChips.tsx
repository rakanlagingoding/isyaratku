import { fingerspellToWord } from '../lib/segmenter';

type Props = { glosses: readonly string[]; onRemove: (index: number) => void };

/** Accepted glosses of the current sentence; tap a chip to remove it before the sentence ends. */
export default function GlossChips({ glosses, onRemove }: Props) {
  if (glosses.length === 0) return null;
  return (
    <ul className="flex flex-wrap justify-center gap-2" aria-label="Isyarat terdeteksi">
      {glosses.map((gloss, i) => {
        const word = fingerspellToWord(gloss);
        return (
          <li key={`${gloss}-${i}`} className="appear">
            <button
              type="button"
              onClick={() => onRemove(i)}
              aria-label={`Hapus ${word}`}
              className="press min-h-12 rounded-full bg-white px-4 text-lg font-semibold shadow"
            >
              {word}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
