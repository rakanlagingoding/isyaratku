import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { FaceBaseline } from '../lib/emotion';
import type { SpeechProvider } from '../lib/speech';
import emotionConfig from '../data/emotion.json';
import type { TranslatorMode, VoiceGender } from '../types';

// F11 settings, persisted in localStorage. New fields get their default from the initial state
// (persist merges), so adding one needs no version bump.
type SettingsState = {
  debug: boolean;
  setDebug: (debug: boolean) => void;
  /** 'rule' = Mode A (offline), 'llm' = Mode B (Gemini via /api/translate, falls back to Mode A). */
  translator: TranslatorMode;
  setTranslator: (translator: TranslatorMode) => void;
  /** TTS voice (PRD F11); /api/tts maps it to a Gemini or Azure voice. */
  voice: VoiceGender;
  setVoice: (voice: VoiceGender) => void;
  /** 'ai' = /api/tts, ~5 s, small free quota (default, DECISIONS #52); 'webspeech' = phone voice, instant. */
  speechProvider: SpeechProvider;
  setSpeechProvider: (speechProvider: SpeechProvider) => void;
  /** Minimum model confidence for a letter/sign to count (PRD F4 default 0.8, F11 range 0.5–0.95). */
  threshold: number;
  setThreshold: (threshold: number) => void;
  /** Face expression (F13): emotion label, question from raised brows, voice tone. Off = no face model. */
  faceEnabled: boolean;
  setFaceEnabled: (faceEnabled: boolean) => void;
  /** Resting face from "Kalibrasi wajah netral" (PRD F13); null = not calibrated. */
  faceBaseline: FaceBaseline | null;
  setFaceBaseline: (faceBaseline: FaceBaseline | null) => void;
};

export const THRESHOLD_MIN = 0.5;
export const THRESHOLD_MAX = 0.95;
export const THRESHOLD_DEFAULT = 0.8;

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      debug: false,
      setDebug: (debug) => set({ debug }),
      translator: 'rule',
      setTranslator: (translator) => set({ translator }),
      voice: 'perempuan',
      setVoice: (voice) => set({ voice }),
      speechProvider: 'ai',
      setSpeechProvider: (speechProvider) => set({ speechProvider }),
      threshold: THRESHOLD_DEFAULT,
      setThreshold: (threshold) =>
        set({
          threshold: Number.isFinite(threshold)
            ? Math.min(THRESHOLD_MAX, Math.max(THRESHOLD_MIN, threshold))
            : THRESHOLD_DEFAULT,
        }),
      faceEnabled: emotionConfig.enabled,
      setFaceEnabled: (faceEnabled) => set({ faceEnabled }),
      faceBaseline: null,
      setFaceBaseline: (faceBaseline) => set({ faceBaseline }),
    }),
    {
      name: 'isyaratku-settings',
      version: 2,
      // v2: the AI voice became the default (DECISIONS #52); older saves move to it once.
      migrate: (saved, version) =>
        (version < 2 ? { ...(saved as object), speechProvider: 'ai' } : saved) as SettingsState,
    },
  ),
);
