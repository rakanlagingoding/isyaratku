import ConfidenceHint from './ConfidenceHint';
import GlossChips from './GlossChips';
import { useSessionStore } from '../store/sessionStore';
import { useSettingsStore } from '../store/settingsStore';

type Props = { threshold: number; classifyMs: number; mock: boolean };

/** Over the camera (F7/F8): gloss chips on top; confidence hint, debug line and model badge below. */
export default function SignOverlay({ threshold, classifyMs, mock }: Props) {
  const running = useSessionStore((s) => s.running);
  const glosses = useSessionStore((s) => s.glosses);
  const active = useSessionStore((s) => s.active);
  const removeGloss = useSessionStore((s) => s.removeGloss);
  const debug = useSettingsStore((s) => s.debug);
  return (
    <>
      <div className="pointer-events-none absolute inset-x-3 top-14 [&_button]:pointer-events-auto">
        <GlossChips glosses={glosses} onRemove={removeGloss} />
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-3 flex flex-col items-center gap-2">
        {running && active && (
          <ConfidenceHint
            label={active.label}
            confidence={active.confidence}
            threshold={threshold}
          />
        )}
        {running && debug && active?.top && (
          // Debug: what else the model considered, to compare a sign with the dataset.
          <p className="rounded bg-black/70 px-2 py-1 font-mono text-sm text-lime-300">
            {active.top.map((p) => `${p.label} ${Math.round(p.confidence * 100)}%`).join(' · ')}
            {` · klasifikasi ${classifyMs.toFixed(1)} ms`}
          </p>
        )}
        {mock && (
          <span className="rounded-full bg-amber-500/90 px-3 py-1 text-sm font-semibold text-slate-950">
            Model belum dimuat
          </span>
        )}
      </div>
    </>
  );
}
