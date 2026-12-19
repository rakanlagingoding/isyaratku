import { useState, type ReactNode } from 'react';
import type { Stage } from '../store/sessionStore';

const STAGES: ReadonlyArray<{ id: Stage; label: string }> = [
  { id: 'tangan', label: 'Tangan' },
  { id: 'ekspresi', label: 'Ekspresi' },
  { id: 'interpretasi', label: 'Interpretasi' },
  { id: 'suara', label: 'Suara' },
];

type Props = {
  current: Stage | null;
  renderDetail: (stage: Stage) => ReactNode;
  /** Stages switched off in Settings (e.g. face expression): marked "Mati". */
  inactive?: ReadonlyArray<Stage>;
};

/**
 * PRD F7: the 4 pipeline stages under the camera. The running stage is highlighted (color + dot +
 * aria-current); tapping a stage opens its detail below the bar.
 */
export default function StageBar({ current, renderDetail, inactive = [] }: Props) {
  const [open, setOpen] = useState<Stage | null>(null);
  return (
    <nav aria-label="Tahap penerjemahan">
      <ol className="card grid grid-cols-4 gap-0.5 p-[3px]">
        {STAGES.map(({ id, label }, i) => {
          const isCurrent = id === current;
          return (
            <li key={id}>
              <button
                type="button"
                aria-current={isCurrent ? 'step' : undefined}
                aria-expanded={open === id}
                aria-controls="stage-detail"
                onClick={() => setOpen(open === id ? null : id)}
                className={`press flex min-h-12 w-full flex-col items-center justify-center gap-0.5 rounded-[17px] px-1 text-xs font-semibold ${
                  isCurrent ? 'bg-tint text-white' : open === id ? 'bg-fill text-ink' : 'text-sub'
                }`}
              >
                <span aria-hidden={!isCurrent} className="text-[0.7rem] leading-none">
                  {isCurrent ? '●' : ''}
                  {i + 1}
                </span>
                {label}
                {inactive.includes(id) && (
                  <span className="text-[0.625rem] leading-none font-semibold text-warn">Mati</span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
      {open && (
        <div
          id="stage-detail"
          role="region"
          aria-label={`Detail ${STAGES.find((s) => s.id === open)?.label}`}
          className="appear card mt-2 origin-top px-4 py-3 text-base"
        >
          {renderDetail(open)}
        </div>
      )}
    </nav>
  );
}
