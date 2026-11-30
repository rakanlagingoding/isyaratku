import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SpeechProvider } from '../lib/speech';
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
  /** 'webspeech' = phone voice, instant (default); 'ai' = /api/tts, ~5 s, small free quota (DECISIONS #44). */
  speechProvider: SpeechProvider;
  setSpeechProvider: (speechProvider: SpeechProvider) => void;
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      debug: false,
      setDebug: (debug) => set({ debug }),
      translator: 'rule',
      setTranslator: (translator) => set({ translator }),
      voice: 'perempuan',
      setVoice: (voice) => set({ voice }),
      speechProvider: 'webspeech',
      setSpeechProvider: (speechProvider) => set({ speechProvider }),
    }),
    { name: 'isyaratku-settings', version: 1 },
  ),
);
