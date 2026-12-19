import CameraView from '../components/CameraView';
import CaptionBar from '../components/CaptionBar';
import ModeToggle from '../components/ModeToggle';
import RunButton from '../components/RunButton';
import SignOverlay from '../components/SignOverlay';
import StageBar from '../components/StageBar';
import { useSignTranslation } from '../hooks/useSignTranslation';
import { fingerspellToWord } from '../lib/segmenter';
import { currentStage, useSessionStore, type Stage } from '../store/sessionStore';
import { useSettingsStore } from '../store/settingsStore';
import type { Emotion } from '../types';
import emotionConfig from '../data/emotion.json';

const EMOTION_LABELS = emotionConfig.labels as Record<Emotion, string>;

const CALIBRATION_TEXT = {
  idle: '',
  running: 'Tatap kamera dengan wajah biasa…',
  done: 'Kalibrasi tersimpan.',
  failed: 'Wajah tidak terlihat. Hadapkan wajah ke kamera, lalu coba lagi.',
} as const;

const Icon = ({ d }: { d: string }) => (
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);

// F7: letters (fingerspelling) or words (signs) -> chips -> sentence -> voice, shown as the
// 4-stage StageBar. The pipeline itself lives in useSignTranslation (shared with Percakapan).
export default function TranslatePage() {
  const sign = useSignTranslation();
  const { running, mode, glosses, wordBuffer, active, sentence, sentenceGlosses, speaking } =
    useSessionStore();
  const { emotion, sentenceFace, translating, sentenceFallback, setMode } = useSessionStore();
  const translator = useSettingsStore((s) => s.translator);
  const faceEnabled = useSettingsStore((s) => s.faceEnabled);
  const calibrated = useSettingsStore((s) => s.faceBaseline !== null);

  const faceDetail = () => {
    if (!faceEnabled) return 'Ekspresi wajah dimatikan. Nyalakan di Pengaturan.';
    const live = emotion ? `Wajah: ${EMOTION_LABELS[emotion]}` : 'Wajah belum terlihat.';
    const last =
      !running && sentence
        ? ` · kalimat terakhir: ${EMOTION_LABELS[sentenceFace.emotion]}${
            sentenceFace.isQuestion ? ', kalimat tanya' : ''
          }`
        : '';
    return (
      <div className="flex flex-col gap-2">
        <span>
          {live}
          {last}
        </span>
        {/* PRD F13: a neutral-face baseline, so a resting smile or raised brows are not read as emotion. */}
        <button
          type="button"
          onClick={sign.startCalibration}
          disabled={sign.calibration === 'running'}
          className="btn btn-tint"
        >
          {calibrated ? 'Kalibrasi ulang wajah netral' : 'Kalibrasi wajah netral'}
        </button>
        <span className="text-sm text-sub">
          {CALIBRATION_TEXT[sign.calibration] ||
            (calibrated ? 'Sudah dikalibrasi.' : 'Belum dikalibrasi: tatap kamera 2 detik.')}
        </span>
      </div>
    );
  };

  const stageDetail = (stage: Stage) => {
    switch (stage) {
      case 'tangan':
        if (!running) return 'Tekan Mulai untuk mengenali isyarat.';
        return active
          ? `${mode === 'letters' ? 'Huruf' : 'Isyarat'} terlihat: ${active.label} (${Math.round(active.confidence * 100)}%)${
              wordBuffer ? ` · mengeja ${wordBuffer}` : ''
            }`
          : 'Tangan belum terlihat.';
      case 'ekspresi':
        return faceDetail();
      case 'interpretasi':
        if (translating) return 'Menerjemahkan dengan Mode B (LLM)…';
        if (glosses.length > 0)
          return `${glosses.map(fingerspellToWord).join(' ')} → menunggu akhir kalimat`;
        if (!sentence) return 'Belum ada isyarat untuk diterjemahkan.';
        if (translator === 'rule') return `Hasil terakhir (Mode A): ${sentence}`;
        return `Hasil terakhir (${sentenceFallback ? 'Mode A — Mode B gagal' : 'Mode B'}): ${sentence}`;
      case 'suara':
        if (!sign.speechOk) return 'Suara tidak didukung browser ini.';
        return speaking ? `Berbicara: "${sentence}"` : 'Tidak sedang berbicara.';
    }
  };

  return (
    <section
      className="mx-auto flex h-full max-w-xl flex-col gap-2.5 px-3 pt-2"
      aria-label="Terjemah"
    >
      <h1 className="sr-only">Terjemah</h1>
      <div className="relative min-h-48 flex-1 overflow-hidden rounded-[28px]">
        <CameraView
          onFrame={sign.onFrame}
          onFace={sign.onFace}
          face={faceEnabled}
          faceLabel={emotion ? EMOTION_LABELS[emotion] : ''}
        />
        <SignOverlay
          threshold={sign.threshold}
          classifyMs={sign.classifyMs}
          mock={sign.mock}
          latency={sign.latency}
          speed={sign.speed}
        />
        {sign.calibration === 'running' && (
          <p
            role="status"
            className="absolute inset-x-6 top-1/3 rounded-2xl bg-black/70 px-4 py-3 text-center text-xl font-semibold text-white"
          >
            {CALIBRATION_TEXT.running}
          </p>
        )}
      </div>

      <div className="flex shrink-0 flex-col gap-2.5">
        <StageBar
          current={currentStage({ running, speaking, wordBuffer, glosses, translating })}
          renderDetail={stageDetail}
          inactive={faceEnabled ? [] : ['ekspresi']}
        />
        <CaptionBar text={sentence} glosses={sentenceGlosses} spelling={wordBuffer} mode={mode} />
        {!sign.speechOk && <p className="text-sm text-warn">Suara tidak didukung browser ini.</p>}

        {/* One control row: fits 360 px with every target >= 48 px (DECISIONS #45). */}
        <div className="flex gap-2">
          <ModeToggle
            mode={mode}
            signsReady={sign.signsReady}
            onChange={setMode}
            className="flex-[2]"
          />
          <RunButton
            running={running}
            disabled={!sign.classifier}
            onClick={sign.toggleRunning}
            className="flex-[1.5]"
          />
          <button
            type="button"
            onClick={() => sign.say(sentence, sentenceFace.emotion)}
            disabled={!sentence || !sign.speechOk}
            aria-label="Ucapkan ulang"
            className="btn grid min-w-12 flex-[0.8] place-items-center px-0"
          >
            <Icon d="M11 5 6 9H2v6h4l5 4zM15.5 8.500a5 5 0 0 1 0 7M18.500 5.500a9 9 0 0 1 0 13" />
          </button>
          <button
            type="button"
            onClick={sign.clearAll}
            aria-label="Hapus"
            className="btn grid min-w-12 flex-[0.8] place-items-center px-0 text-danger"
          >
            <Icon d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 11v6M14 11v6" />
          </button>
        </div>
      </div>
    </section>
  );
}
