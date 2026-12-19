import { fingerspellToWord } from '../lib/segmenter';

type Props = { glosses: readonly string[]; onRemove: (index: number) => void };

/** Accepted glosses of the current sentence; tap a chip to remove it before the sentence ends. */
export default function GlossChips({ glosses, onRemove }: Props) {
  if (glosses.length === 0) return null;
  return (
    <ul className="flex flex-wrap justify-center gap-2" aria-label="Isyarat terdeteksi">
      {glosses.map((gloss, i) => {
        const word = fingerspellToWord(gloss);
        // Not the index: removing a chip would remount the ones after it and replay their entrance.
        const nth = glosses.slice(0, i).filter((g) => g === gloss).length;
        return (
          <li key={`${gloss}-${nth}`} className="appear">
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
