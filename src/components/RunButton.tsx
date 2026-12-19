type Props = { running: boolean; disabled: boolean; onClick: () => void; className?: string };

/** The main Mulai / Jeda button (F7/F8). */
export default function RunButton({ running, disabled, onClick, className = '' }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`btn text-white ${className} ${running ? 'bg-danger' : 'btn-tint'}`}
    >
      {running ? 'Jeda' : 'Mulai'}
    </button>
  );
}
