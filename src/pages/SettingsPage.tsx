import { useEffect, useReducer } from 'react';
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

// F11. Minimal controls wired to settingsStore; the full layout is Gilang's task (docs/panduan/gilang.md).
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
  // Phones lack the memory for the local voice (DECISIONS #61): not offered, the phone voice speaks.
  const localOffered = local.status !== 'unsupported';

  return (
    <section className="mx-auto flex max-w-md flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold text-white">Pengaturan</h1>

      <fieldset className="flex flex-col gap-2 rounded-xl bg-slate-800 px-4 py-3">
        <legend className="sr-only">Mode penerjemah</legend>
        <span className="text-base font-medium text-white" aria-hidden="true">
          Mode penerjemah
        </span>
        {(
          [
            ['rule', 'Mode A — aturan (offline)'],
            ['llm', 'Mode B — LLM (butuh internet, jatuh ke Mode A jika gagal)'],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex min-h-12 items-center gap-3 text-base text-slate-200">
            <input
              type="radio"
              name="translator"
              value={value}
              checked={translator === value}
              onChange={() => setTranslator(value)}
              className="h-5 w-5 shrink-0 accent-sky-500"
            />
            {label}
          </label>
        ))}
      </fieldset>

      <fieldset className="flex flex-col gap-2 rounded-xl bg-slate-800 px-4 py-3">
        <legend className="sr-only">Suara</legend>
        <span className="text-base font-medium text-white" aria-hidden="true">
          Suara
        </span>
        {(
          [
            ['perempuan', 'Perempuan'],
            ['laki-laki', 'Laki-laki'],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex min-h-12 items-center gap-3 text-base text-slate-200">
            <input
              type="radio"
              name="voice"
              value={value}
              checked={voice === value}
              onChange={() => setVoice(value)}
              className="h-5 w-5 shrink-0 accent-sky-500"
            />
            {label}
          </label>
        ))}
        {(
          [
            ['lokal', 'Suara lokal — lebih natural, dibuat di perangkat, bisa offline'],
            ['webspeech', 'Suara HP — langsung, bisa offline'],
          ] as const
        )
          .filter(([value]) => value !== 'lokal' || localOffered)
          .map(([value, label]) => (
            <label
              key={value}
              className="flex min-h-12 items-center gap-3 text-base text-slate-200"
            >
              <input
                type="radio"
                name="speechProvider"
                value={value}
                checked={(localOffered ? speechProvider : 'webspeech') === value}
                onChange={() => setSpeechProvider(value)}
                className="h-5 w-5 shrink-0 accent-sky-500"
              />
              {label}
            </label>
          ))}
        {speechProvider === 'lokal' && localOffered && (
          <LocalVoicePanel
            {...local}
            onRemove={() => {
              setSpeechProvider('webspeech'); // otherwise it would download again by itself
              void removeLocalVoice();
            }}
          />
        )}
        <span className="text-sm text-slate-400">
          Suara HP terpilih: {phoneVoice ?? 'tidak ada suara bahasa Indonesia di perangkat ini'}.
          {!localOffered && ' Suara lokal hanya tersedia di laptop, karena butuh memori besar.'}
        </span>
      </fieldset>

      <div className="flex flex-col gap-2 rounded-xl bg-slate-800 px-4 py-3">
        <label htmlFor="threshold" className="flex items-center justify-between gap-4">
          <span className="text-base font-medium text-white">Ambang keyakinan</span>
          <span className="font-mono text-base text-sky-300">{Math.round(threshold * 100)}%</span>
        </label>
        <input
          id="threshold"
          type="range"
          min={THRESHOLD_MIN}
          max={THRESHOLD_MAX}
          step={0.05}
          value={threshold}
          onChange={(e) => setThreshold(Number(e.target.value))}
          className="h-12 w-full accent-sky-500"
        />
        <span className="text-sm text-slate-400">
          Lebih rendah: isyarat lebih mudah diterima tapi lebih sering salah. Lebih tinggi: lebih
          teliti tapi harus ditahan lebih stabil.
        </span>
      </div>

      <div className="flex flex-col gap-2 rounded-xl bg-slate-800 px-4 py-3">
        <label className="flex min-h-12 items-center justify-between gap-4">
          <span>
            <span className="block text-base font-medium text-white">Ekspresi wajah</span>
            <span className="block text-sm text-slate-400">
              Label emosi di wajah, alis naik jadi kalimat tanya, nada suara. Matikan jika HP terasa
              berat.
            </span>
          </span>
          <input
            type="checkbox"
            {...{ switch: '' }}
            className="h-6 w-6 shrink-0 accent-sky-500"
            checked={faceEnabled}
            onChange={(e) => setFaceEnabled(e.target.checked)}
          />
        </label>
        <div className="flex min-h-12 items-center justify-between gap-4">
          <span className="text-sm text-slate-300">
            {calibrated
              ? 'Sudah dikalibrasi.'
              : 'Belum dikalibrasi. Lakukan di Terjemah › ketuk tahap Ekspresi.'}
          </span>
          {calibrated && (
            <button
              type="button"
              onClick={() => setFaceBaseline(null)}
              className="min-h-12 shrink-0 rounded-xl bg-slate-700 px-3 text-sm font-semibold text-white active:bg-slate-600"
            >
              Hapus kalibrasi
            </button>
          )}
        </div>
      </div>

      <label className="flex min-h-12 items-center justify-between gap-4 rounded-xl bg-slate-800 px-4 py-3">
        <span>
          <span className="block text-base font-medium text-white">Mode debug</span>
          <span className="block text-sm text-slate-400">Tampilkan FPS di layar kamera</span>
        </span>
        <input
          type="checkbox"
          {...{ switch: '' }} // native switch (HTML `switch` attribute); unsupported browsers show a checkbox
          className="h-6 w-6 accent-sky-500"
          checked={debug}
          onChange={(e) => setDebug(e.target.checked)}
        />
      </label>
    </section>
  );
}

const mb = (bytes: number) => Math.round(bytes / 1e6);
const button =
  'min-h-12 shrink-0 rounded-xl bg-slate-700 px-3 text-sm font-semibold text-white active:bg-slate-600';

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
    <div className="flex flex-col gap-2 rounded-lg bg-slate-900 p-3">
      <span role="status" className="text-sm text-slate-200">
        {message}
      </span>
      {status === 'downloading' && (
        <progress value={received} max={MODEL_BYTES} className="h-2 w-full accent-sky-500" />
      )}
      <div className="flex flex-wrap gap-2">
        {status === 'error' && (
          <button
            type="button"
            onClick={() => void retryLocalVoice(wantsLocalVoice)}
            className={button}
          >
            Coba lagi
          </button>
        )}
        {(status === 'downloaded' || status === 'ready' || status === 'error') && (
          <button type="button" onClick={onRemove} className={button}>
            Hapus unduhan
          </button>
        )}
      </div>
      <span className="text-xs text-slate-400">
        Model Supertonic 3 (Supertone Inc.), lisensi OpenRAIL-M.
      </span>
    </div>
  );
}
