// Text-to-speech (PRD F6). Pure TypeScript, no React.
// Three sources, chosen in Settings (DECISIONS #52, #58):
// - 'ai' (default): /api/tts (Gemini or Azure; the server holds the key). Falls back to Web Speech
//   when offline, when /api/tts fails, is not configured or out of quota, or after AI_VOICE_TIMEOUT_MS.
// - 'lokal': Supertonic 3 on the phone (src/lib/localVoice.ts), offline once downloaded. Falls back
//   to Web Speech while the model loads, on failure, or after LOCAL_VOICE_TIMEOUT_MS.
// - 'webspeech': the phone's own voices, instant and offline; the best Indonesian voice is picked by
//   name (e.g. Edge's free "Microsoft Gadis Online (Natural)").

import prosody from '../data/prosody.json';
import { isLocalVoiceReady, prepareLocalVoice, synthLocal } from './localVoice';
import type { Emotion, VoiceGender } from '../types';

type VoiceLike = Pick<SpeechSynthesisVoice, 'lang' | 'name'> & { localService?: boolean };
type AudioLike = Pick<HTMLAudioElement, 'src' | 'play' | 'pause' | 'onended' | 'onerror'>;

export type SpeechProvider = 'ai' | 'lokal' | 'webspeech';

export type SpeechEnv = {
  synth?: Pick<SpeechSynthesis, 'speak' | 'cancel' | 'getVoices'>;
  Utterance?: typeof SpeechSynthesisUtterance;
  /** AI voice path; all of fetchImpl, audio, objectUrl and state are needed for it. */
  fetchImpl?: typeof fetch;
  /** One shared element, so the iOS unlock done in a tap carries over to later sentences. */
  audio?: AudioLike;
  objectUrl?: { create: (blob: Blob) => string; revoke: (url: string) => void };
  online?: () => boolean;
  state?: { azureOff: boolean; pausedUntil?: number; pending?: AbortController; url?: string };
  /** On-device voice; plays through the same audio element, objectUrl and state as the AI voice. */
  local?: {
    ready: () => boolean;
    /** Starts loading the downloaded model; does nothing if it is absent or already loading. */
    prepare: () => void;
    synth: (text: string, voice: VoiceGender, speed: number, signal: AbortSignal) => Promise<Blob>;
  };
};

export type SpeakOptions = {
  emotion?: Emotion;
  /** Default 'ai' (falls back to Web Speech by itself); the app passes the Settings choice. */
  provider?: SpeechProvider;
  /** Voice gender from Settings: mapped by the server (AI) or matched by voice name (Web Speech). */
  voice?: VoiceGender;
  /** Called when the speech finishes or fails (drives the "Suara" stage). Not called when stopped. */
  onEnd?: () => void;
  /** Called when sound actually starts (end-of-sign -> voice latency, PRD §2). */
  onStart?: () => void;
};

// Longer than the server's default TTS_TIMEOUT_MS (8 s): Gemini TTS measured ~5 s per sentence (DECISIONS #43).
export const AI_VOICE_TIMEOUT_MS = 9000;
/** After a 429 (free quota or rate limit), use the phone voice this long before trying AI again. */
const AI_QUOTA_PAUSE_MS = 60_000;
/** Measured 1.3 s per sentence on a laptop GPU; the limit only catches a stuck or very slow phone. */
export const LOCAL_VOICE_TIMEOUT_MS = 6000;
/** Supertonic's own default speed; emotions scale it like the Web Speech rate. */
const LOCAL_BASE_SPEED = 1.05;

// 1-sample silent WAV, played from a tap to unlock the audio element on iOS.
const SILENT_WAV =
  'data:audio/wav;base64,UklGRiUAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQEAAACA';

let cachedEnv: SpeechEnv | null = null;

function browserEnv(): SpeechEnv {
  if (typeof window === 'undefined') return {};
  return (cachedEnv ??= {
    synth: window.speechSynthesis,
    Utterance: window.SpeechSynthesisUtterance,
    fetchImpl: (input, init) => fetch(input, init),
    audio: typeof Audio === 'undefined' ? undefined : new Audio(),
    objectUrl: { create: (b) => URL.createObjectURL(b), revoke: (u) => URL.revokeObjectURL(u) },
    online: () => navigator.onLine,
    state: { azureOff: false },
    local: { ready: isLocalVoiceReady, prepare: prepareLocalVoice, synth: synthLocal },
  });
}

const hasAudio = (env: SpeechEnv) => Boolean(env.audio && env.objectUrl && env.state);
const hasAzure = (env: SpeechEnv) => Boolean(env.fetchImpl) && hasAudio(env);

export function isSpeechSupported(env: SpeechEnv = browserEnv()): boolean {
  return Boolean(env.synth && env.Utterance) || hasAzure(env);
}

/** Web Speech pitch/rate from prosody.json: value = 1 + percent / 100. */
export function prosodyFor(emotion: Emotion): { pitch: number; rate: number } {
  const p = prosody.emotions[emotion];
  return { pitch: 1 + p.pitchPct / 100, rate: 1 + p.ratePct / 100 };
}

/** Supertonic speed for an emotion. It has no pitch control, so pitchPct is not used. */
export function localSpeed(emotion: Emotion): number {
  return LOCAL_BASE_SPEED * prosodyFor(emotion).rate;
}

const nameHas = (name: string, words: readonly string[]) =>
  words.some((w) => name.toLowerCase().includes(w.toLowerCase()));

/**
 * Best Indonesian voice (some phones report `id_ID`): matching gender +4, a quality word such as
 * "Natural" +2, a network voice +1 (more natural on Android), exact `id-ID` +1. Ties keep list order.
 */
export function pickVoice<V extends VoiceLike>(
  voices: ReadonlyArray<V>,
  gender?: VoiceGender,
): V | null {
  const { quality, ...byGender } = prosody.webSpeechVoices;
  let best: V | null = null;
  let bestScore = -1;
  for (const v of voices) {
    if (!v.lang.toLowerCase().startsWith('id')) continue;
    const score =
      (gender && nameHas(v.name, byGender[gender]) ? 4 : 0) +
      (nameHas(v.name, quality) ? 2 : 0) +
      (v.localService === false ? 1 : 0) +
      (v.lang === 'id-ID' ? 1 : 0);
    if (score > bestScore) [best, bestScore] = [v, score];
  }
  return best;
}

/** Name of the voice Web Speech would use now (shown in Settings), or null. */
export function webSpeechVoiceName(gender?: VoiceGender, env: SpeechEnv = browserEnv()) {
  return env.synth ? (pickVoice(env.synth.getVoices(), gender)?.name ?? null) : null;
}

/** Voices load asynchronously in some browsers; returns an unsubscribe function. */
export function onVoicesChanged(cb: () => void): () => void {
  const synth = typeof window === 'undefined' ? undefined : window.speechSynthesis;
  synth?.addEventListener('voiceschanged', cb);
  return () => synth?.removeEventListener('voiceschanged', cb);
}

function speakWebSpeech(text: string, emotion: Emotion, opts: SpeakOptions, env: SpeechEnv) {
  const { synth, Utterance } = env;
  if (!synth || !Utterance) return false;
  const utterance = new Utterance(text);
  utterance.lang = 'id-ID';
  const { pitch, rate } = prosodyFor(emotion);
  utterance.pitch = pitch;
  utterance.rate = rate;
  // Voices load asynchronously on some browsers; pick at speak time and fall back to the default voice.
  const voice = pickVoice(synth.getVoices(), opts.voice);
  if (voice) utterance.voice = voice;
  if (opts.onEnd) utterance.onend = utterance.onerror = opts.onEnd;
  if (opts.onStart) utterance.onstart = opts.onStart;
  synth.speak(utterance);
  return true;
}

/** AI voice audio from /api/tts. hasAzure(env) was checked by the caller. */
async function fetchAiVoice(
  text: string,
  emotion: Emotion,
  opts: SpeakOptions,
  env: SpeechEnv,
  signal: AbortSignal,
) {
  const { fetchImpl, state } = env as Required<SpeechEnv>;
  const res = await fetchImpl('/api/tts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    // Only the sentence + emotion label (+ voice name) leave the device (CLAUDE.md).
    body: JSON.stringify({ text, emotion, voice: opts.voice }),
    signal,
  });
  // 503 = no key on the server: skip Azure for the rest of the session.
  if (res.status === 503) state.azureOff = true;
  if (res.status === 429) state.pausedUntil = Date.now() + AI_QUOTA_PAUSE_MS;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.blob();
}

/**
 * Plays audio made by `getAudio` (AI or local voice) on the shared element; falls back to Web Speech
 * on failure or after `timeoutMs`. hasAudio(env) was checked by the caller.
 */
async function speakAudio(
  text: string,
  emotion: Emotion,
  opts: SpeakOptions,
  env: SpeechEnv,
  timeoutMs: number,
  getAudio: (signal: AbortSignal) => Promise<Blob>,
) {
  const { audio, objectUrl, state } = env as Required<SpeechEnv>;
  const controller = new AbortController();
  state.pending = controller;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const url = objectUrl.create(await getAudio(controller.signal));
    clearTimeout(timer);
    if (controller.signal.aborted) return objectUrl.revoke(url);
    state.url = url;
    audio.onended = audio.onerror = () => {
      releaseAudio(env);
      opts.onEnd?.();
    };
    audio.src = url;
    await audio.play();
    opts.onStart?.();
    if (state.pending === controller) state.pending = undefined;
  } catch (err) {
    clearTimeout(timer);
    if (controller.signal.aborted && !timedOut) return; // stopped or replaced by a newer sentence
    if (state.pending !== controller) return;
    state.pending = undefined;
    releaseAudio(env);
    console.warn(`${opts.provider ?? 'ai'} voice unavailable, using Web Speech`, err);
    if (!speakWebSpeech(text, emotion, opts, env)) opts.onEnd?.();
  }
}

function releaseAudio(env: SpeechEnv) {
  const { audio, objectUrl, state } = env;
  if (audio) audio.onended = audio.onerror = null;
  if (state?.url) objectUrl?.revoke(state.url);
  if (state) state.url = undefined;
}

/**
 * Speak `text`, interrupting anything still being spoken. Returns false when nothing will be
 * spoken. With Azure the audio starts asynchronously; `onEnd` fires when it (or the fallback) ends.
 */
export function speak(
  text: string,
  opts: SpeakOptions = {},
  env: SpeechEnv = browserEnv(),
): boolean {
  if (!text.trim()) return false;
  stopSpeaking(env);
  const emotion = opts.emotion ?? 'netral';
  const { local } = env;
  if (opts.provider === 'lokal' && local && hasAudio(env)) {
    if (local.ready()) {
      const speed = localSpeed(emotion);
      const voice = opts.voice ?? 'perempuan';
      void speakAudio(text, emotion, opts, env, LOCAL_VOICE_TIMEOUT_MS, (signal) =>
        local.synth(text, voice, speed, signal),
      );
      return true;
    }
    local.prepare(); // the phone voice speaks this sentence; later ones use the model once loaded
    return speakWebSpeech(text, emotion, opts, env);
  }
  const useAzure =
    opts.provider !== 'webspeech' &&
    hasAzure(env) &&
    !env.state?.azureOff &&
    Date.now() >= (env.state?.pausedUntil ?? 0) &&
    (env.online?.() ?? true);
  if (useAzure) {
    void speakAudio(text, emotion, opts, env, AI_VOICE_TIMEOUT_MS, (signal) =>
      fetchAiVoice(text, emotion, opts, env, signal),
    );
    return true;
  }
  return speakWebSpeech(text, emotion, opts, env);
}

export function stopSpeaking(env: SpeechEnv = browserEnv()): void {
  if (env.state) {
    env.state.pending?.abort();
    env.state.pending = undefined;
  }
  releaseAudio(env);
  env.audio?.pause();
  env.synth?.cancel();
}

/**
 * Call from a tap handler (e.g. "Mulai"). iOS Safari blocks speechSynthesis and audio.play() until
 * one was started by a user gesture; the sentence-end speech comes from the camera loop, not a tap.
 */
export function unlockSpeech(env: SpeechEnv = browserEnv(), provider?: SpeechProvider): void {
  if (provider === 'lokal') env.local?.prepare(); // load the model before the first sentence
  const { synth, Utterance, audio } = env;
  if (synth && Utterance) {
    const silent = new Utterance(' ');
    silent.volume = 0;
    synth.speak(silent);
  }
  if (audio && !env.state?.url) {
    audio.src = SILENT_WAV;
    audio.play().catch(() => {}); // unlock attempt only; a failure here changes nothing
  }
}
