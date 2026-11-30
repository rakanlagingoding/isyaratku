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
const FACE_ENABLED = emotionConfig.enabled;

// F7: letters (fingerspelling) or words (signs) -> chips -> sentence -> voice, shown as the
// 4-stage StageBar. The pipeline itself lives in useSignTranslation (shared with Percakapan).
export default function TranslatePage() {
  const sign = useSignTranslation();
  const { running, mode, glosses, wordBuffer, active, sentence, sentenceGlosses, speaking } =
    useSessionStore();
  const { emotion, sentenceFace, translating, sentenceFallback, setMode } = useSessionStore();
  const translator = useSettingsStore((s) => s.translator);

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
        if (!FACE_ENABLED) return 'Segera hadir: deteksi ekspresi wajah (emosi dan kalimat tanya).';
        if (!running) {
          return sentence
            ? `Kalimat terakhir: ${EMOTION_LABELS[sentenceFace.emotion]}${
                sentenceFace.isQuestion ? ' · kalimat tanya' : ''
              }`
            : 'Tekan Mulai untuk membaca ekspresi wajah.';
        }
        return emotion ? `Wajah: ${EMOTION_LABELS[emotion]}` : 'Wajah belum terlihat.';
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
    <section className="flex h-full flex-col" aria-label="Terjemah">
      <h1 className="sr-only">Terjemah</h1>
      <div className="relative min-h-0 flex-1">
        <CameraView onFrame={sign.onFrame} onFace={sign.onFace} />
        <SignOverlay threshold={sign.threshold} classifyMs={sign.classifyMs} mock={sign.mock} />
      </div>

      <div className="flex flex-col gap-3 p-3">
        <StageBar
          current={currentStage({ running, speaking, wordBuffer, glosses, translating })}
          renderDetail={stageDetail}
          comingSoon={FACE_ENABLED ? [] : ['ekspresi']}
        />
        <CaptionBar text={sentence} glosses={sentenceGlosses} spelling={wordBuffer} />
        {!sign.speechOk && (
          <p className="text-sm text-amber-300">Suara tidak didukung browser ini.</p>
        )}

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
            className="min-h-12 flex-1 rounded-xl bg-slate-700 text-sm font-semibold text-white active:bg-slate-600 disabled:opacity-50"
          >
            Ulang
          </button>
          <button
            type="button"
            onClick={sign.clearAll}
            className="min-h-12 flex-1 rounded-xl bg-slate-700 text-sm font-semibold text-red-300 active:bg-slate-600"
          >
            Hapus
          </button>
        </div>
      </div>
    </section>
  );
}
