// "Suara lokal": Supertonic 3 (fp16 ONNX) running on the phone with WebGPU (DECISIONS #58).
// Pure TypeScript, no React. This is the default voice (DECISIONS #60): the model (202 MB) downloads by
// itself from Hugging Face at a pinned revision into Cache Storage; src/workers/tts.worker.ts reads it there.

import { createStore } from 'zustand/vanilla';
import prosody from '../data/prosody.json';
import type { VoiceGender } from '../types';
import type { FromTtsWorker, ToTtsWorker } from '../workers/tts.worker';

const REVISION = 'e79b16d25508550032e0c376e7658957aef681c0';
export const MODEL_BASE = `https://huggingface.co/huwaiza/supertonic-3-fp16-onnx/resolve/${REVISION}/`;
/** Named after the revision, so a new model never mixes with old files. */
export const VOICE_CACHE = `isyaratku-voice-${REVISION.slice(0, 8)}`;

/** Every file the worker needs, with its exact size (checked after download). */
export const MODEL_FILES = [
  { path: 'onnx/tts.json', bytes: 8253 },
  { path: 'onnx/unicode_indexer.json', bytes: 277676 },
  { path: 'voice_styles/F1.json', bytes: 292046 },
  { path: 'voice_styles/M1.json', bytes: 291748 },
  { path: 'onnx/duration_predictor.onnx', bytes: 3700147 },
  { path: 'onnx/text_encoder.onnx', bytes: 18426612 },
  { path: 'onnx/vocoder.onnx', bytes: 50747682 },
  { path: 'onnx/vector_estimator.onnx', bytes: 128373769 },
] as const;
export const MODEL_BYTES = MODEL_FILES.reduce((n, f) => n + f.bytes, 0);

export type LocalVoiceStatus =
  | 'checking'
  | 'unsupported' // a phone (too little memory) or no WebGPU (WASM is too slow)
  | 'absent'
  | 'downloading'
  | 'downloaded'
  | 'loading'
  | 'ready'
  | 'error';

export const localVoiceStore = createStore<{
  status: LocalVoiceStatus;
  /** Bytes downloaded so far, while downloading. */
  received: number;
  error?: string;
}>(() => ({ status: 'checking', received: 0 }));

const setStatus = (status: LocalVoiceStatus, error?: string) =>
  localVoiceStore.setState({ status, error, received: 0 });

export const supertonicVoice = (gender: VoiceGender): string => prosody.supertonicVoices[gender];

type Deps = {
  caches: Pick<CacheStorage, 'open' | 'delete'>;
  fetchImpl: typeof fetch;
  canRun: () => Promise<boolean>;
};

/**
 * Camera + hand model + this voice peak at 1.4 GB (0.65 GB without the voice). Safari kills a page
 * near 1.5 GB, which put an iPhone 13 in a reload loop (DECISIONS #61). iPadOS reports "Macintosh".
 */
export const isPhone = (nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'>) =>
  /iPhone|iPad|iPod|Android/.test(nav.userAgent) ||
  (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);

function browserDeps(): Deps {
  return {
    caches: globalThis.caches,
    fetchImpl: (input, init) => fetch(input, init),
    canRun: async () => {
      if (isPhone(navigator)) return false;
      // Not in the DOM typings used here; a missing or failing adapter means no WebGPU.
      const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
      return Boolean(gpu && (await gpu.requestAdapter().catch(() => null)));
    },
  };
}

async function isDownloaded(deps: Deps): Promise<boolean> {
  const cache = await deps.caches.open(VOICE_CACHE);
  for (const f of MODEL_FILES) if (!(await cache.match(MODEL_BASE + f.path))) return false;
  return true;
}

/** Sets the first status: unsupported, absent or downloaded. Safe to call more than once. */
export async function checkLocalVoice(deps: Deps = browserDeps()): Promise<void> {
  if (localVoiceStore.getState().status !== 'checking') return;
  const supported = Boolean(deps.caches) && (await deps.canRun());
  // Frees the 202 MB a phone downloaded before #61.
  if (!supported) await deps.caches?.delete(VOICE_CACHE);
  const found = supported && (await isDownloaded(deps));
  // A second check may finish after the first one already started the download.
  if (localVoiceStore.getState().status !== 'checking') return;
  setStatus(!supported ? 'unsupported' : found ? 'downloaded' : 'absent');
}

/**
 * Downloads the missing files with progress. Each file is checked against its size before it is kept.
 * Stops as soon as `wanted` turns false (finished files stay, so it can resume).
 */
export async function downloadLocalVoice(
  deps: Deps = browserDeps(),
  wanted: () => boolean = () => true,
): Promise<void> {
  const { status } = localVoiceStore.getState();
  if (status !== 'absent' && status !== 'error') return;
  setStatus('downloading');
  try {
    const cache = await deps.caches.open(VOICE_CACHE);
    let received = 0;
    for (const f of MODEL_FILES) {
      const url = MODEL_BASE + f.path;
      if (await cache.match(url)) {
        received += f.bytes;
        continue;
      }
      const res = await deps.fetchImpl(url);
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      // Streamed straight into the cache, so a phone never holds the 128 MB file in memory.
      let size = 0;
      const counted = res.body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, out) {
            if (!wanted()) throw new Error('stopped');
            size += chunk.length;
            localVoiceStore.setState({ received: received + size });
            out.enqueue(chunk);
          },
        }),
      );
      await cache.put(url, new Response(counted));
      // A cut-off or wrong file would crash the model later; refuse it now.
      if (size !== f.bytes) {
        await cache.delete(url);
        throw new Error(`${f.path}: ${size} of ${f.bytes} bytes`);
      }
      received += size;
    }
    setStatus('downloaded');
  } catch (err) {
    if (!wanted()) return setStatus('absent');
    setStatus('error', err instanceof Error ? err.message : String(err));
  }
}

/**
 * Makes the local voice ready with no user action: check, download, load. `wanted` = it is still the
 * chosen voice; it is asked again at each step, because the download takes a while.
 */
export async function ensureLocalVoice(
  wanted: () => boolean,
  deps: Deps = browserDeps(),
): Promise<void> {
  await checkLocalVoice(deps);
  if (wanted() && localVoiceStore.getState().status === 'absent') {
    await downloadLocalVoice(deps, wanted);
  }
  if (wanted()) prepareLocalVoice();
}

/** "Coba lagi" after an error, including one from the crash guard below. */
export async function retryLocalVoice(
  wanted: () => boolean,
  deps: Deps = browserDeps(),
): Promise<void> {
  localStorage.removeItem(LOAD_STRIKES);
  setStatus('checking');
  await ensureLocalVoice(wanted, deps);
}

/**
 * Loads that never finished. A phone short on memory kills the whole page while the model loads, and
 * loading starts by itself, so without this limit the app would crash on every visit.
 */
export const LOAD_STRIKES = 'isyaratku-voice-strikes';
const MAX_STRIKES = 2;

let worker: Worker | null = null;
let nextId = 0;
const waiting = new Map<number, { resolve: (b: Blob) => void; reject: (e: Error) => void }>();

/** Deletes the downloaded model and stops the worker. */
export async function removeLocalVoice(deps: Deps = browserDeps()): Promise<void> {
  worker?.terminate();
  worker = null;
  localStorage.removeItem(LOAD_STRIKES);
  for (const w of waiting.values()) w.reject(new Error('removed'));
  waiting.clear();
  await deps.caches.delete(VOICE_CACHE);
  setStatus('absent');
}

/** Starts loading the model in the worker (once). Does nothing unless it is downloaded. */
export function prepareLocalVoice(): void {
  const { status } = localVoiceStore.getState();
  // Opened straight on Terjemah: Settings never ran the check, so run it here first.
  if (status === 'checking') return void checkLocalVoice().then(prepareLocalVoice);
  if (status !== 'downloaded') return;
  const strikes = Number(localStorage.getItem(LOAD_STRIKES));
  if (strikes >= MAX_STRIKES) {
    return setStatus('error', 'halaman tertutup saat memuat model, mungkin memori HP tidak cukup');
  }
  localStorage.setItem(LOAD_STRIKES, String(strikes + 1)); // removed once the load ends either way
  setStatus('loading');
  worker = new Worker(new URL('../workers/tts.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<FromTtsWorker>) => {
    if (data.type === 'ready') {
      localStorage.removeItem(LOAD_STRIKES);
      setStatus('ready');
    } else if (data.type === 'error') failWorker(data.message);
    else {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.type === 'audio') w?.resolve(new Blob([data.wav], { type: 'audio/wav' }));
      else w?.reject(new Error(data.message));
    }
  };
  worker.onerror = (e) => failWorker(e.message);
  post({ type: 'load', base: MODEL_BASE, cacheName: VOICE_CACHE });
}

function failWorker(message: string) {
  localStorage.removeItem(LOAD_STRIKES);
  worker?.terminate();
  worker = null;
  for (const w of waiting.values()) w.reject(new Error(message));
  waiting.clear();
  setStatus('error', message);
}

const post = (msg: ToTtsWorker) => worker?.postMessage(msg);

export const isLocalVoiceReady = () => localVoiceStore.getState().status === 'ready';

/** WAV audio for `text`. Rejects on abort (the worker still finishes; its result is dropped). */
export function synthLocal(
  text: string,
  gender: VoiceGender,
  speed: number,
  signal: AbortSignal,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (!worker || !isLocalVoiceReady()) return reject(new Error('local voice not ready'));
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    signal.addEventListener('abort', () => {
      waiting.delete(id);
      reject(new Error('aborted'));
    });
    post({ type: 'speak', id, text, voice: supertonicVoice(gender), speed });
  });
}
