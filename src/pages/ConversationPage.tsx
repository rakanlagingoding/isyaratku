import { useCallback, useEffect, useState } from 'react';
import CameraView from '../components/CameraView';
import CaptionBar from '../components/CaptionBar';
import ChatHistory from '../components/ChatHistory';
import MicButton from '../components/MicButton';
import ModeToggle from '../components/ModeToggle';
import RunButton from '../components/RunButton';
import SignOverlay from '../components/SignOverlay';
import { useSignTranslation } from '../hooks/useSignTranslation';
import { stopSpeaking } from '../lib/speech';
import { isListeningSupported, startListening, stopListening, type SttError } from '../lib/stt';
import { useChatStore } from '../store/chatStore';
import { useSessionStore } from '../store/sessionStore';
import { useSettingsStore } from '../store/settingsStore';
import type { Emotion } from '../types';
import emotionConfig from '../data/emotion.json';

const EMOTION_LABELS = emotionConfig.labels as Record<Emotion, string>;

const STT_ERROR_TEXT: Record<SttError, string> = {
  'not-allowed': 'Izin mikrofon ditolak. Izinkan mikrofon di pengaturan browser.',
  network: 'Pengenalan suara butuh internet.',
  failed: 'Pengenalan suara gagal. Coba lagi.',
};

// F8: two-way conversation. Top: camera + sign result (same pipeline as Terjemah). Middle: chat
// history. Bottom: the live speech-to-text line and hold-to-talk microphone.
export default function ConversationPage() {
  const addMessage = useChatStore((s) => s.add);
  const onSentence = useCallback((text: string) => addMessage('signer', text), [addMessage]);
  const [listening, setListening] = useState(false);
  const sign = useSignTranslation({ onSentence, muted: listening });
  const { running, mode, wordBuffer, sentence, sentenceGlosses, emotion, setMode } =
    useSessionStore();
  const faceEnabled = useSettingsStore((s) => s.faceEnabled);
  const messages = useChatStore((s) => s.messages);
  const clearHistory = useChatStore((s) => s.clear);
  const [micOk] = useState(() => isListeningSupported());
  const [partial, setPartial] = useState('');
  const [sttError, setSttError] = useState<SttError | null>(null);

  useEffect(() => () => stopListening(), []); // never leave the microphone on after leaving

  const startMic = () => {
    stopSpeaking(); // the phone's own voice must not be picked up by the microphone
    useSessionStore.getState().setSpeaking(false); // a stopped sentence fires no onEnd
    setSttError(null);
    setPartial('');
    const started = startListening(setPartial, (text) => addMessage('speaker', text), {
      onError: setSttError,
      onEnd: () => {
        setListening(false);
        setPartial('');
      },
    });
    setListening(started);
  };

  return (
    <section
      className="mx-auto flex h-full max-w-xl flex-col gap-2.5 px-3 pt-2"
      aria-label="Percakapan"
    >
      <h1 className="sr-only">Percakapan</h1>
      <div className="relative h-[34%] shrink-0 overflow-hidden rounded-[28px]">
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
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2.5">
        <CaptionBar text={sentence} glosses={sentenceGlosses} spelling={wordBuffer} mode={mode} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ChatHistory messages={messages} />
        </div>
        <div aria-live="polite">
          {listening && partial && <p className="text-[1.75rem] leading-9 font-bold">{partial}</p>}
          {sttError && <p className="text-base text-warn">{STT_ERROR_TEXT[sttError]}</p>}
        </div>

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
        </div>
        <div className="flex gap-2">
          <MicButton
            supported={micOk}
            listening={listening}
            onStart={startMic}
            onStop={() => stopListening()}
          />
          <button
            type="button"
            // Sits next to the hold-to-talk button, so a slip must not erase the conversation.
            onClick={() => window.confirm('Hapus semua riwayat percakapan?') && clearHistory()}
            disabled={messages.length === 0}
            className="btn text-danger"
          >
            Hapus riwayat
          </button>
        </div>
      </div>
    </section>
  );
}
