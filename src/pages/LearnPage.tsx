import { useEffect, useState } from 'react';
import SignAvatar from '../components/SignAvatar';
import type { LearnData, SignClip } from '../lib/avatar';
import vocab from '../data/vocab.json';
import lexicon from '../data/lexicon.json';

const entries = lexicon.entries as Record<string, { word: string }>;
const WORDS = vocab.signs
  .filter((gloss) => gloss !== '_IDLE')
  .map((gloss) => ({ gloss, word: entries[gloss]!.word }))
  .sort((a, b) => a.word.localeCompare(b.word, 'id'));

// The dataset licences require attribution next to the adapted motion.
const SOURCES: Record<SignClip['source'], string> = {
  mendeley: 'BISINDO NMM, Ramadhana dkk. (Binus), CC BY 4.0',
  'wl-bisindo': 'WL-BISINDO, Kindy dkk., CC BY-NC 4.0',
};

// F9: pick a word, watch the avatar replay a recorded sign from the dataset.
export default function LearnPage() {
  const [data, setData] = useState<LearnData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState(WORDS[0]!);

  useEffect(() => {
    let cancelled = false;
    fetch('/learn/signs.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<LearnData>;
      })
      .then((json) => !cancelled && setData(json))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const clip = data?.clips[selected.gloss];

  return (
    <section className="mx-auto flex h-full max-w-md flex-col gap-3 p-3">
      <h1 className="sr-only">Belajar</h1>
      <div className="flex flex-col gap-2">
        <h2 className="text-center text-2xl font-bold text-white first-letter:uppercase">
          {selected.word}
        </h2>
        {data && clip && (
          <>
            <SignAvatar clip={clip} fps={data.fps} scale={data.scale} label={selected.word} />
            <p className="text-sm text-slate-400">
              Dilihat dari depan: tangan kanan peraga ada di kiri layar. Sumber gerakan:{' '}
              {SOURCES[clip.source]}.
            </p>
          </>
        )}
        {!data && !failed && (
          <p role="status" className="py-12 text-center text-base text-slate-300">
            Memuat peragaan…
          </p>
        )}
        {failed && (
          <div role="alert" className="flex flex-col items-center gap-3 py-8">
            <p className="text-base text-amber-300">Peragaan gagal dimuat. Periksa internet.</p>
            <button
              type="button"
              onClick={() => {
                setFailed(false);
                setAttempt(attempt + 1);
              }}
              className="min-h-12 rounded-xl bg-slate-700 px-4 font-semibold text-white active:bg-slate-600"
            >
              Coba lagi
            </button>
          </div>
        )}
      </div>
      <ul
        aria-label="Daftar kata"
        className="grid min-h-0 flex-1 auto-rows-min grid-cols-3 gap-2 overflow-y-auto"
      >
        {WORDS.map((item) => (
          <li key={item.gloss}>
            <button
              type="button"
              aria-pressed={item === selected}
              onClick={() => setSelected(item)}
              className={`min-h-12 w-full rounded-xl px-1 text-base leading-tight font-semibold first-letter:uppercase ${
                item === selected
                  ? 'bg-sky-500 text-slate-950'
                  : 'bg-slate-800 text-white active:bg-slate-700'
              }`}
            >
              {item.word}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
