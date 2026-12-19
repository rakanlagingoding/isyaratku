import { useEffect, useState } from 'react';
import SignAvatar from '../components/SignAvatar';
import type { LearnData, SignClip } from '../lib/avatar';
import vocab from '../data/vocab.json';
import lexicon from '../data/lexicon.json';

const entries = lexicon.entries as Record<string, { word: string; cat: string }>;
const WORDS = vocab.signs
  .filter((gloss) => gloss !== '_IDLE')
  .map((gloss) => ({ gloss, ...entries[gloss]! }))
  .sort((a, b) => a.word.localeCompare(b.word, 'id'));

// Section title -> lexicon.json categories. Small categories share a section.
const SECTIONS = (
  [
    ['Sapaan', ['greeting']],
    ['Kata ganti orang', ['pronoun']],
    ['Kata tanya', ['question']],
    ['Kata kerja', ['verb']],
    ['Sifat, identitas, dan warna', ['adj']],
    ['Benda, tempat, dan waktu', ['noun', 'place', 'time', 'adv']],
  ] as const
).map(([title, cats]) => ({
  title,
  words: WORDS.filter((w) => (cats as readonly string[]).includes(w.cat)),
}));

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
  const [selected, setSelected] = useState(SECTIONS[0]!.words[0]!);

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
    <section className="mx-auto flex h-full max-w-md flex-col gap-3 px-4 pt-2">
      <h1 className="sr-only">Belajar</h1>
      <div className="flex shrink-0 flex-col gap-2">
        <h2 className="large-title first-letter:uppercase">{selected.word}</h2>
        {data && clip && (
          <>
            <SignAvatar clip={clip} fps={data.fps} scale={data.scale} label={selected.word} />
            <p className="text-xs text-sub">
              Dilihat dari depan: tangan kanan peraga ada di kiri layar. Sumber gerakan:{' '}
              {SOURCES[clip.source]}.
            </p>
          </>
        )}
        {!data && !failed && (
          <p role="status" className="py-12 text-center text-base text-sub">
            Memuat peragaan…
          </p>
        )}
        {failed && (
          <div role="alert" className="flex flex-col items-center gap-3 py-8">
            <p className="text-base text-warn">Peragaan gagal dimuat. Periksa internet.</p>
            <button
              type="button"
              onClick={() => {
                setFailed(false);
                setAttempt(attempt + 1);
              }}
              className="btn px-5"
            >
              Coba lagi
            </button>
          </div>
        )}
      </div>
      {/* Runs on behind the glass tab bar, and ends above it. `isolate` keeps the sticky titles under it. */}
      <div className="isolate -mb-(--tabbar) min-h-0 flex-1 overflow-y-auto pb-(--tabbar)">
        {SECTIONS.map(({ title, words }) => (
          <section key={title} aria-label={title} className="pb-4">
            <h3 className="sticky top-0 z-1 flex justify-between bg-bg px-1 py-1.5 text-[15px] font-semibold text-sub">
              {title}
              <span className="font-normal tabular-nums">{words.length}</span>
            </h3>
            <ul className="grid grid-cols-3 gap-2">
              {words.map((item) => (
                <li key={item.gloss}>
                  <button
                    type="button"
                    aria-pressed={item === selected}
                    onClick={() => setSelected(item)}
                    className={`press min-h-12 w-full rounded-[14px] px-1 text-base leading-tight font-semibold first-letter:uppercase ${
                      item === selected ? 'bg-tint text-white' : 'bg-card'
                    }`}
                  >
                    {item.word}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}
