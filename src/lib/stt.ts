// Speech-to-text (PRD F6, used by F8 Percakapan): Web Speech `SpeechRecognition`, id-ID.
// Pure TypeScript; the browser API is injectable (like speech.ts) so behaviour is unit-tested.
// Our code sends no audio anywhere; Chrome's recognizer itself uses Google's service (PRD).

type Alternative = { transcript: string };
type RecognitionResult = ArrayLike<Alternative> & { isFinal: boolean };

/** The subset of SpeechRecognition we use; lib.dom has no `webkitSpeechRecognition` type. */
export type RecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export type SttError = 'not-allowed' | 'network' | 'failed';
export type SttEnv = { Recognition?: new () => RecognitionLike };

const active = new WeakMap<SttEnv, RecognitionLike>();
let cachedEnv: SttEnv | null = null;

function browserEnv(): SttEnv {
  if (typeof window === 'undefined') return {};
  const w = window as unknown as Record<string, (new () => RecognitionLike) | undefined>;
  return (cachedEnv ??= { Recognition: w.SpeechRecognition ?? w.webkitSpeechRecognition });
}

export function isListeningSupported(env: SttEnv = browserEnv()): boolean {
  return typeof env.Recognition === 'function';
}

function toSttError(code: string): SttError | null {
  if (code === 'no-speech' || code === 'aborted') return null; // nothing heard / we stopped it
  if (code === 'not-allowed' || code === 'service-not-allowed') return 'not-allowed';
  if (code === 'network') return 'network';
  return 'failed';
}

function detach(rec: RecognitionLike): void {
  rec.onresult = null;
  rec.onerror = null;
  rec.onend = null;
}

/**
 * Listen for one utterance. `onPartial` gets the text so far; `onFinal` gets the final text once,
 * when recognition ends, and only if something was heard. `onEnd` always runs last.
 * Returns false when unsupported or when the recognizer refuses to start.
 */
export function startListening(
  onPartial: (text: string) => void,
  onFinal: (text: string) => void,
  opts: { onError?: (e: SttError) => void; onEnd?: () => void } = {},
  env: SttEnv = browserEnv(),
): boolean {
  if (!env.Recognition) return false;
  const previous = active.get(env);
  if (previous) {
    detach(previous); // its late events must not reach the new session's callbacks
    previous.abort();
  }

  const rec = new env.Recognition();
  rec.lang = 'id-ID';
  rec.interimResults = true;
  // One utterance per hold: continuous mode duplicates results on Chrome Android.
  rec.continuous = false;
  let final = '';
  rec.onresult = ({ results }) => {
    // Rebuild from all results each time: interim results are replaced, not appended.
    let done = '';
    let interim = '';
    for (const r of Array.from(results)) {
      const text = r[0]?.transcript ?? '';
      if (r.isFinal) done += text;
      else interim += text;
    }
    final = done;
    const shown = `${done} ${interim}`.trim();
    if (shown) onPartial(shown);
  };
  rec.onerror = ({ error }) => {
    const mapped = toSttError(error);
    if (mapped) opts.onError?.(mapped);
  };
  rec.onend = () => {
    detach(rec);
    if (active.get(env) === rec) active.delete(env);
    if (final.trim()) onFinal(final.trim());
    opts.onEnd?.();
  };

  active.set(env, rec);
  try {
    rec.start();
  } catch {
    detach(rec);
    active.delete(env);
    opts.onError?.('failed');
    return false;
  }
  return true;
}

/** Stop listening; the final result still arrives through `onFinal`. */
export function stopListening(env: SttEnv = browserEnv()): void {
  active.get(env)?.stop();
}
