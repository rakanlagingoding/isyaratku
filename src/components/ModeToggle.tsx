import type { RecognitionMode } from '../types';

type Props = {
  mode: RecognitionMode;
  signsReady: boolean;
  onChange: (mode: RecognitionMode) => void;
  className?: string;
};

/** Abjad (fingerspelling) / Kata (signs) switch, sized for one control row at 360 px (≥ 48 px). */
export default function ModeToggle({ mode, signsReady, onChange, className = '' }: Props) {
  return (
    <div
      className={`grid grid-cols-2 gap-1 ${className}`}
      role="radiogroup"
      aria-label="Jenis isyarat"
    >
      <button
        type="button"
        role="radio"
        aria-checked={mode === 'letters'}
        onClick={() => onChange('letters')}
        className={radioClass(mode === 'letters')}
      >
        Abjad
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={mode === 'signs'}
        // aria-disabled (not disabled) stays focusable so screen readers hear why
        aria-disabled={!signsReady || undefined}
        // The visible hint is shortened for 360 px; the full reason stays in the name.
        aria-label={signsReady ? undefined : 'Kata: Model kata belum ada'}
        onClick={() => signsReady && onChange('signs')}
        className={signsReady ? radioClass(mode === 'signs') : radioClass(false, true)}
      >
        Kata
        {!signsReady && (
          <span className="block text-[0.625rem] leading-tight font-normal">belum ada</span>
        )}
      </button>
    </div>
  );
}

function radioClass(checked: boolean, unavailable = false): string {
  if (unavailable) return 'min-h-12 rounded-xl bg-slate-800 font-semibold text-slate-400';
  return `min-h-12 rounded-xl font-semibold ${
    checked ? 'bg-sky-500 text-slate-950' : 'bg-slate-700 text-white active:bg-slate-600'
  }`;
}
