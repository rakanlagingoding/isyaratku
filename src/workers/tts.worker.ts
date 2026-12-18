// Supertonic 3 text-to-speech in a module worker (DECISIONS #58), so the UI and camera loop never wait
// for it. Reads the model files that src/lib/localVoice.ts put in Cache Storage; runs only on WebGPU.

import * as ort from 'onnxruntime-web/webgpu';
import {
  TextToSpeech,
  UnicodeProcessor,
  loadVoiceStyle,
  writeWavFile,
  type Style,
} from '../lib/supertonic/helper.js';

export type ToTtsWorker =
  | { type: 'load'; base: string; cacheName: string }
  | { type: 'speak'; id: number; text: string; voice: string; speed: number };

export type FromTtsWorker =
  | { type: 'ready' }
  | { type: 'error'; message: string }
  | { type: 'audio'; id: number; wav: ArrayBuffer }
  | { type: 'failed'; id: number; message: string };

// Denoising steps: the Supertonic web demo default; fewer is faster but rougher.
const TOTAL_STEP = 8;

// Typed by hand: the project tsconfig has no WebWorker lib.
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<ToTtsWorker>) => void) | null;
  postMessage: (msg: FromTtsWorker, transfer?: Transferable[]) => void;
};

let tts: TextToSpeech | null = null;
const styles = new Map<string, Style>();
let files: Cache;
let base = '';

async function cached(path: string): Promise<Response> {
  const res = await files.match(base + path);
  if (!res) throw new Error(`missing ${path}`);
  return res;
}

async function session(path: string) {
  const bytes = new Uint8Array(await (await cached(path)).arrayBuffer());
  return ort.InferenceSession.create(bytes, { executionProviders: ['webgpu'] });
}

async function style(voice: string): Promise<Style> {
  let s = styles.get(voice);
  if (!s) {
    const url = URL.createObjectURL(await (await cached(`voice_styles/${voice}.json`)).blob());
    try {
      s = await loadVoiceStyle([url]);
    } finally {
      URL.revokeObjectURL(url);
    }
    styles.set(voice, s);
  }
  return s;
}

async function load(msg: Extract<ToTtsWorker, { type: 'load' }>) {
  // One thread: more need SharedArrayBuffer (COOP/COEP headers); the work runs on the GPU anyway.
  ort.env.wasm.numThreads = 1;
  files = await caches.open(msg.cacheName);
  base = msg.base;
  const cfgs: unknown = await (await cached('onnx/tts.json')).json();
  const indexer: unknown = await (await cached('onnx/unicode_indexer.json')).json();
  // One at a time: four sessions created at once can exhaust a phone's memory.
  const dp = await session('onnx/duration_predictor.onnx');
  const enc = await session('onnx/text_encoder.onnx');
  const vec = await session('onnx/vector_estimator.onnx');
  const voc = await session('onnx/vocoder.onnx');
  tts = new TextToSpeech(cfgs, new UnicodeProcessor(indexer), dp, enc, vec, voc);
  // Warm-up: the first run compiles the GPU shaders, which would delay the first real sentence.
  await tts.call('Halo.', 'id', await style('F1'), TOTAL_STEP);
}

async function speak({ text, voice, speed }: Extract<ToTtsWorker, { type: 'speak' }>) {
  if (!tts) throw new Error('not loaded');
  const { wav } = await tts.call(text, 'id', await style(voice), TOTAL_STEP, speed);
  return writeWavFile(wav, tts.sampleRate);
}

// Messages are handled one after another; the GPU runs one sentence at a time anyway.
let queue = Promise.resolve();
scope.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    if (data.type === 'load') {
      await load(data).then(
        () => scope.postMessage({ type: 'ready' }),
        (err: unknown) => scope.postMessage({ type: 'error', message: String(err) }),
      );
    } else {
      await speak(data).then(
        (wav) => scope.postMessage({ type: 'audio', id: data.id, wav }, [wav]),
        (err: unknown) => scope.postMessage({ type: 'failed', id: data.id, message: String(err) }),
      );
    }
  });
};
