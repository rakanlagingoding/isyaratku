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
      className={`segmented grid-cols-2 ${className}`}
      role="radiogroup"
      aria-label="Jenis isyarat"
    >
      <label className="segment">
        <input
          type="radio"
          name="mode"
          className="sr-only"
          checked={mode === 'letters'}
          onChange={() => onChange('letters')}
        />
        Abjad
      </label>
      <label className={`segment ${signsReady ? '' : 'text-sub'}`}>
        <input
          type="radio"
          name="mode"
          className="sr-only"
          checked={mode === 'signs'}
          // aria-disabled (not disabled) stays focusable so screen readers hear why
          aria-disabled={!signsReady || undefined}
          // The visible hint is shortened for 360 px; the full reason stays in the name.
          aria-label={signsReady ? undefined : 'Kata: Model kata belum ada'}
          onChange={() => signsReady && onChange('signs')}
        />
        Kata
        {!signsReady && <span className="text-xs leading-tight font-normal">belum ada</span>}
      </label>
    </div>
  );
}
