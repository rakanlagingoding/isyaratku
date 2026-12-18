// "Suara lokal": Supertonic 3 (fp16 ONNX) running on the phone with WebGPU (DECISIONS #58).
// Pure TypeScript, no React. The model (201 MB) is downloaded only when the user asks, from Hugging Face
// at a pinned revision, into Cache Storage; src/workers/tts.worker.ts reads it from there and speaks.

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
  | 'unsupported' // no WebGPU: WASM is too slow on a phone (docs/rencana/2026-12-18-suara-lokal.md)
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
  hasWebGpu: () => Promise<boolean>;
};

function browserDeps(): Deps {
  return {
    caches: globalThis.caches,
    fetchImpl: (input, init) => fetch(input, init),
    hasWebGpu: async () => {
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
  if (!deps.caches || !(await deps.hasWebGpu())) return setStatus('unsupported');
  setStatus((await isDownloaded(deps)) ? 'downloaded' : 'absent');
}

/** Downloads the missing files with progress. Each file is checked against its size before it is kept. */
export async function downloadLocalVoice(deps: Deps = browserDeps()): Promise<void> {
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
    setStatus('error', err instanceof Error ? err.message : String(err));
  }
}

let worker: Worker | null = null;
let nextId = 0;
const waiting = new Map<number, { resolve: (b: Blob) => void; reject: (e: Error) => void }>();

/** Deletes the downloaded model and stops the worker. */
export async function removeLocalVoice(deps: Deps = browserDeps()): Promise<void> {
  worker?.terminate();
  worker = null;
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
  setStatus('loading');
  worker = new Worker(new URL('../workers/tts.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<FromTtsWorker>) => {
    if (data.type === 'ready') setStatus('ready');
    else if (data.type === 'error') failWorker(data.message);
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
