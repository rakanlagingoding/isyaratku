import type { RecognitionMode } from '../types';
import TranslationText from './TranslationText';

type Props = {
  text: string;
  spelling: string;
  glosses?: readonly string[];
  mode: RecognitionMode;
};

/** The sentence result (≥ 24 px), or the word being spelled while fingerspelling. */
export default function CaptionBar({ text, spelling, glosses = [], mode }: Props) {
  return (
    <div aria-live="polite" className="card min-h-16 px-4 py-3">
      {spelling ? (
        <p className="text-2xl font-semibold tracking-widest text-tint">Mengeja: {spelling}</p>
      ) : text ? (
        <TranslationText sentence={text} glosses={glosses} />
      ) : (
        <p className="text-xl text-sub">
          {mode === 'letters' ? 'Mulai, lalu eja dengan abjad jari' : 'Mulai, lalu peragakan kata'}
        </p>
      )}
    </div>
  );
}
