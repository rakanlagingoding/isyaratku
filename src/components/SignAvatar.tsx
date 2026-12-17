import { useEffect, useRef, useState } from 'react';
import { clipView, drawAvatar, poseAt, type SignClip } from '../lib/avatar';

type Props = { clip: SignClip; fps: number; scale: number; label: string };

const CANVAS_PX = 720; // sharp on 2x–3x phone screens
const HOLD_MS = 600; // rest on the last frame before repeating

/** Belajar (F9): loops one sign, with pause and slow motion. */
export default function SignAvatar({ clip, fps, scale, label }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef(0);
  const [playing, setPlaying] = useState(
    () => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    frameRef.current = 0;
  }, [clip]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const view = clipView(clip, scale);
    const speed = (slow ? 0.4 : 1) * (fps / 1000); // frames per ms
    const end = clip.body.length - 1 + HOLD_MS * speed;
    let last: number | null = null;
    let raf = 0;
    const tick = (now: number) => {
      // Cap the step, so returning to a hidden tab does not jump.
      if (last !== null) frameRef.current += Math.min(now - last, 100) * speed;
      last = now;
      if (frameRef.current > end) frameRef.current = 0;
      drawAvatar(ctx, poseAt(clip, frameRef.current, scale), view, CANVAS_PX);
      if (playing) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [clip, fps, scale, playing, slow]);

  return (
    <div className="flex flex-col gap-2">
      <canvas
        ref={canvasRef}
        width={CANVAS_PX}
        height={CANVAS_PX}
        role="img"
        aria-label={`Peragaan isyarat ${label}`}
        className="mx-auto aspect-square w-full max-w-[min(100%,42dvh)] rounded-2xl bg-slate-300"
      />
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setPlaying(!playing)}
          className="min-h-12 rounded-xl bg-sky-500 font-semibold text-slate-950 active:bg-sky-400"
        >
          {playing ? 'Jeda' : 'Putar'}
        </button>
        <button
          type="button"
          aria-pressed={slow}
          onClick={() => setSlow(!slow)}
          className={`min-h-12 rounded-xl font-semibold ${
            slow ? 'bg-sky-500 text-slate-950' : 'bg-slate-700 text-white active:bg-slate-600'
          }`}
        >
          Gerak lambat
        </button>
      </div>
    </div>
  );
}
