import { useEffect, useReducer, type ReactNode } from 'react';
import { useStore } from 'zustand';
import {
  MODEL_BYTES,
  ensureLocalVoice,
  localVoiceStore,
  removeLocalVoice,
  retryLocalVoice,
} from '../lib/localVoice';
import { onVoicesChanged, webSpeechVoiceName } from '../lib/speech';
import {
  THRESHOLD_MAX,
  THRESHOLD_MIN,
  useSettingsStore,
  wantsLocalVoice,
} from '../store/settingsStore';

// F11: settings, laid out as an iOS grouped list (DECISIONS #63).
export default function SettingsPage() {
  const debug = useSettingsStore((s) => s.debug);
  const setDebug = useSettingsStore((s) => s.setDebug);
  const translator = useSettingsStore((s) => s.translator);
  const setTranslator = useSettingsStore((s) => s.setTranslator);
  const voice = useSettingsStore((s) => s.voice);
  const setVoice = useSettingsStore((s) => s.setVoice);
  const speechProvider = useSettingsStore((s) => s.speechProvider);
  const setSpeechProvider = useSettingsStore((s) => s.setSpeechProvider);
  const threshold = useSettingsStore((s) => s.threshold);
  const setThreshold = useSettingsStore((s) => s.setThreshold);
  const faceEnabled = useSettingsStore((s) => s.faceEnabled);
  const setFaceEnabled = useSettingsStore((s) => s.setFaceEnabled);
  const calibrated = useSettingsStore((s) => s.faceBaseline !== null);
  const setFaceBaseline = useSettingsStore((s) => s.setFaceBaseline);
  // Voices load asynchronously in some browsers: re-render when the list arrives.
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onVoicesChanged(rerender), []);
  const phoneVoice = webSpeechVoiceName(voice);
  const local = useStore(localVoiceStore);
  useEffect(() => void ensureLocalVoice(wantsLocalVoice), [speechProvider]);
  // Phones lack the memory for the model (DECISIONS #61): our server makes the same voice (#62).
  const onServer = local.status === 'unsupported';

  return (
    <section className="mx-auto flex max-w-md flex-col gap-6 px-4 pt-2 pb-4">
      <h1 className="large-title">Pengaturan</h1>

      <RadioGroup
        title="Mode penerjemah"
        name="translator"
        value={translator}
        onChange={setTranslator}
        options={[
          ['rule', 'Mode A — aturan', 'Bisa offline'],
          ['llm', 'Mode B — LLM', 'Butuh internet, jatuh ke Mode A jika gagal'],
        ]}
      />

      <RadioGroup
        title="Suara"
        name="voice"
        value={voice}
        onChange={setVoice}
        options={[
          ['perempuan', 'Perempuan'],
          ['laki-laki', 'Laki-laki'],
        ]}
      />

      <RadioGroup
        title="Sumber suara"
        name="speechProvider"
        value={speechProvider}
        onChange={setSpeechProvider}
        options={[
          [
            'lokal',
            'Suara IsyaratKu',
            onServer ? 'Lebih natural, butuh internet' : 'Lebih natural, dibuat di perangkat ini',
          ],
          ['webspeech', 'Suara HP', 'Bisa offline'],
        ]}
        footer={
          <>
            {speechProvider === 'lokal' && onServer && (
              <>
                Teks kalimat dikirim ke server IsyaratKu untuk dibuat suaranya, lalu langsung
                dibuang. Saat offline atau server lambat, suara HP dipakai.{' '}
              </>
            )}
            Suara HP terpilih: {phoneVoice ?? 'tidak ada suara bahasa Indonesia di perangkat ini'}.
            {speechProvider === 'lokal' && (
              <> Model Supertonic 3 (Supertone Inc.), lisensi OpenRAIL-M.</>
            )}
          </>
        }
      >
        {speechProvider === 'lokal' && !onServer && (
          <LocalVoicePanel
            {...local}
            onRemove={() => {
              setSpeechProvider('webspeech'); // otherwise it would download again by itself
              void removeLocalVoice();
            }}
          />
        )}
      </RadioGroup>

      <Group
        title="Pengenalan"
        footer="Ambang lebih rendah: isyarat lebih mudah diterima tapi lebih sering salah. Lebih tinggi: lebih teliti tapi harus ditahan lebih stabil."
      >
        <div className="px-4 pt-3">
          <label htmlFor="threshold" className="flex items-center justify-between gap-4">
            <span className="text-[17px]">Ambang keyakinan</span>
            <span className="text-[17px] text-sub tabular-nums">
              {Math.round(threshold * 100)}%
            </span>
          </label>
          <input
            id="threshold"
            type="range"
            min={THRESHOLD_MIN}
            max={THRESHOLD_MAX}
            step={0.05}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="h-12 w-full accent-tint"
          />
        </div>
      </Group>

      <Group
        title="Wajah"
        footer="Label emosi di wajah, alis naik jadi kalimat tanya, dan nada suara. Matikan jika HP terasa berat."
      >
        <SwitchRow label="Ekspresi wajah" checked={faceEnabled} onChange={setFaceEnabled} />
        <div className="flex min-h-13 items-center justify-between gap-4 px-4 py-1">
          <span className="text-[15px] text-sub">
            {calibrated
              ? 'Sudah dikalibrasi.'
              : 'Belum dikalibrasi. Lakukan di Terjemah › ketuk tahap Ekspresi.'}
          </span>
          {calibrated && (
            <button
              type="button"
              onClick={() => setFaceBaseline(null)}
              className="press min-h-12 shrink-0 text-[17px] text-danger"
            >
              Hapus kalibrasi
            </button>
          )}
        </div>
      </Group>

      <Group title="Lainnya" footer="Menampilkan FPS di layar kamera.">
        <SwitchRow label="Mode debug" checked={debug} onChange={setDebug} />
      </Group>
    </section>
  );
}

type GroupProps = { title: string; footer?: ReactNode; children?: ReactNode };

/** iOS inset grouped list: gray title, white card with hairlines, gray footnote. */
function Group({ title, footer, children }: GroupProps) {
  return (
    <fieldset>
      <legend className="px-4 pb-1.5 text-[15px] font-semibold text-sub">{title}</legend>
      <div className="card divide-y divide-line overflow-hidden">{children}</div>
      {footer && <p className="px-4 pt-1.5 text-[13px] leading-snug text-sub">{footer}</p>}
    </fieldset>
  );
}

function RadioGroup<T extends string>({
  title,
  footer,
  children,
  name,
  value,
  onChange,
  options,
}: GroupProps & {
  name: string;
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<readonly [value: T, label: string, hint?: string]>;
}) {
  return (
    <Group title={title} footer={footer}>
      {options.map(([id, label, hint]) => (
        <label
          key={id}
          className="row flex min-h-13 items-center justify-between gap-4 px-4 py-2 active:bg-fill"
        >
          <span>
            <span className="block text-[17px]">{label}</span>
            {hint && <span className="block text-[13px] text-sub">{hint}</span>}
          </span>
          <input
            type="radio"
            name={name}
            value={id}
            checked={value === id}
            onChange={() => onChange(id)}
            className="check"
          />
        </label>
      ))}
      {children}
    </Group>
  );
}

function SwitchRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="row flex min-h-13 items-center justify-between gap-4 px-4 py-2">
      <span className="text-[17px]">{label}</span>
      <input
        type="checkbox"
        {...{ switch: '' }} // HTML `switch` attribute: announced as a switch where supported
        className="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

const mb = (bytes: number) => Math.round(bytes / 1e6);

function LocalVoicePanel({
  status,
  received,
  error,
  onRemove,
}: ReturnType<typeof localVoiceStore.getState> & { onRemove: () => void }) {
  const message = {
    checking: 'Memeriksa perangkat…',
    unsupported: '',
    absent: 'Menyiapkan unduhan…',
    downloading: `Menyiapkan otomatis, sekali saja… ${mb(received)} dari ${mb(MODEL_BYTES)} MB. Sementara memakai suara HP.`,
    downloaded: 'Sudah diunduh. Memuat model…',
    loading: 'Memuat model… (kalimat pertama memakai suara HP)',
    ready: 'Siap. Suara dibuat di perangkat ini, tidak ada data yang dikirim.',
    error: `Gagal: ${error ?? 'tidak diketahui'}. Sementara memakai suara HP.`,
  }[status];
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <span role="status" className="text-[15px] text-sub">
        {message}
      </span>
      {status === 'downloading' && (
        <progress value={received} max={MODEL_BYTES} className="h-2 w-full accent-tint" />
      )}
      <div className="flex flex-wrap gap-2">
        {status === 'error' && (
          <button
            type="button"
            onClick={() => void retryLocalVoice(wantsLocalVoice)}
            className="btn"
          >
            Coba lagi
          </button>
        )}
        {(status === 'downloaded' || status === 'ready' || status === 'error') && (
          <button type="button" onClick={onRemove} className="btn">
            Hapus unduhan
          </button>
        )}
      </div>
    </div>
  );
}
