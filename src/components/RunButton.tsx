type Props = { running: boolean; disabled: boolean; onClick: () => void; className?: string };

/** The main Mulai / Jeda button (F7/F8). */
export default function RunButton({ running, disabled, onClick, className = '' }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`min-h-12 rounded-xl text-lg font-bold disabled:opacity-50 ${className} ${
        running
          ? 'bg-amber-500 text-slate-950 active:bg-amber-400'
          : 'bg-emerald-500 text-slate-950 active:bg-emerald-400'
      }`}
    >
      {running ? 'Jeda' : 'Mulai'}
    </button>
  );
}
