import type { KeyboardEvent, PointerEvent } from 'react';

type Props = { supported: boolean; listening: boolean; onStart: () => void; onStop: () => void };

const HOLD_KEYS = new Set([' ', 'Enter']);

/**
 * F8 hold-to-talk microphone. Releasing, cancelling (incoming call) or sliding off the button stops
 * listening, so the microphone can never stay on by accident.
 */
export default function MicButton({ supported, listening, onStart, onStop }: Props) {
  const stop = () => {
    if (supported && listening) onStop();
  };
  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (!supported) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    onStart();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!supported || !HOLD_KEYS.has(e.key)) return;
    e.preventDefault();
    if (!e.repeat) onStart();
  };
  const onKeyUp = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (HOLD_KEYS.has(e.key)) stop();
  };

  return (
    <div className="flex flex-1 flex-col">
      <button
        type="button"
        aria-pressed={listening}
        aria-disabled={!supported || undefined}
        onPointerDown={onPointerDown}
        onPointerUp={stop}
        onPointerCancel={stop}
        onPointerLeave={stop}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onContextMenu={(e) => e.preventDefault()} // long press on Android opens a menu otherwise
        className={`min-h-12 w-full touch-none rounded-xl px-2 text-base font-semibold select-none ${
          !supported
            ? 'bg-slate-800 text-slate-400'
            : listening
              ? 'bg-red-500 text-white'
              : 'bg-sky-500 text-slate-950 active:bg-sky-400'
        }`}
      >
        {listening ? 'Mendengarkan…' : 'Tahan untuk bicara'}
      </button>
      {!supported && (
        <p className="mt-1 text-xs text-amber-300">
          Browser ini tidak mendukung pengenalan suara. Pakai Chrome di Android.
        </p>
      )}
    </div>
  );
}
