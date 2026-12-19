import { useEffect, useRef, useState } from 'react';
import {
  MOOD_FACE,
  blendPose,
  blendView,
  clipView,
  drawAvatar,
  poseAt,
  type AvatarPose,
  type AvatarView,
  type Mood,
  type SignClip,
} from '../lib/avatar';

type Props = { clip: SignClip; fps: number; scale: number; label: string };

const CANVAS_PX = 960; // sharp on 3x phone screens
const HOLD_MS = 600; // rest on the last frame before repeating
const BLEND_MS = 520; // travel from the last pose to the first one, or to a new word
const MOODS: ReadonlyArray<[Mood, string]> = [
  ['netral', 'Netral'],
  ['senang', 'Senang'],
  ['bertanya', 'Bertanya'],
];

/** Belajar (F9): loops one sign, with pause, slow motion and a chosen facial expression. */
export default function SignAvatar({ clip, fps, scale, label }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef(0);
  // What is on screen now; every change starts from here, so it can be interrupted at any time.
  const shown = useRef<{ pose: AvatarPose; view: AvatarView } | null>(null);
  const from = useRef<{ pose: AvatarPose; view: AvatarView } | null>(null);
  const blend = useRef(1);
  const face = useRef({ ...MOOD_FACE.netral });
  const [playing, setPlaying] = useState(
    () => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  const [slow, setSlow] = useState(false);
  const [mood, setMood] = useState<Mood>('netral');

  useEffect(() => {
    frameRef.current = 0;
    from.current = shown.current;
    blend.current = from.current ? 0 : 1;
  }, [clip]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const view = clipView(clip, scale);
    const pace = slow ? 0.4 : 1;
    const end = clip.body.length - 1 + (HOLD_MS * fps) / 1000;
    const target = MOOD_FACE[mood];
    let last: number | null = null;
    let raf = 0;
    const tick = (now: number) => {
      // Cap the step, so returning to a hidden tab does not jump.
      const dt = last === null ? 0 : Math.min(now - last, 100);
      last = now;
      if (blend.current < 1) blend.current = Math.min(1, blend.current + (dt * pace) / BLEND_MS);
      else if (playing) frameRef.current += (dt * pace * fps) / 1000;
      if (frameRef.current > end) {
        frameRef.current = 0;
        from.current = shown.current;
        blend.current = 0;
      }
      let pose = poseAt(clip, frameRef.current, scale);
      let frame = view;
      if (from.current && blend.current < 1) {
        const t = blend.current * blend.current * (3 - 2 * blend.current);
        pose = blendPose(from.current.pose, pose, t);
        frame = blendView(from.current.view, view, t);
      }
      shown.current = { pose, view: frame };

      const f = face.current;
      const ease = 1 - Math.exp(-dt / 90);
      let moving = blend.current < 1;
      for (const key of ['brow', 'smile', 'open'] as const) {
        f[key] += (target[key] - f[key]) * ease;
        if (Math.abs(target[key] - f[key]) > 0.005) moving = true;
      }
      const blink = now % 3700;
      drawAvatar(ctx, pose, frame, CANVAS_PX, {
        face: f,
        eyes: playing && blink < 150 ? Math.abs(blink - 75) / 75 : 1,
        breath: playing ? Math.sin(now / 900) : 0,
      });
      if (playing || moving) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [clip, fps, scale, playing, slow, mood]);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative overflow-hidden rounded-[28px] bg-stage">
        <canvas
          ref={canvasRef}
          width={CANVAS_PX}
          height={CANVAS_PX}
          role="img"
          aria-label={`Peragaan isyarat ${label}`}
          className="mx-auto aspect-square w-full max-w-[min(100%,36dvh)]"
        />
        <button
          type="button"
          aria-label={playing ? 'Jeda' : 'Putar'}
          onClick={() => setPlaying(!playing)}
          className="press glass absolute right-3 bottom-3 grid size-12 place-items-center rounded-full"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path d={playing ? 'M5 3h3.5v14H5zM11.5 3H15v14h-3.5z' : 'M5 2.5v15l12.5-7.5z'} />
          </svg>
        </button>
        <button
          type="button"
          aria-pressed={slow}
          onClick={() => setSlow(!slow)}
          className={`press absolute bottom-3 left-3 min-h-12 rounded-full px-4 text-[15px] font-semibold ${
            slow ? 'bg-tint text-white' : 'glass'
          }`}
        >
          Lambat
        </button>
      </div>
      <div role="radiogroup" aria-label="Ekspresi" className="segmented grid-cols-3">
        {MOODS.map(([id, text]) => (
          <label key={id} className="segment">
            <input
              type="radio"
              name="mood"
              className="sr-only"
              checked={mood === id}
              onChange={() => setMood(id)}
            />
            {text}
          </label>
        ))}
      </div>
    </div>
  );
}
