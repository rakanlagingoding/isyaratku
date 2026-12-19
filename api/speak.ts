// /api/speak: the M1/F1 voice for devices that cannot hold the model, e.g. iPhone (DECISIONS #62).
// POST {text, voice, speed} -> WAV. GET loads the model ahead of the first sentence.
// The sentence is used once, in memory: never logged, stored or sent to another service.

import prosody from '../src/data/prosody.json' with { type: 'json' };
import { MAX_SENTENCE_CHARS } from '../src/lib/translator/llm.js';
import { MODEL_BASE, MODEL_FILES, TOTAL_STEP } from '../src/lib/voiceModel.js';
import type { VoiceGender } from '../src/types.js';
import { clientIp, createRateLimiter, isCrossSite } from './_rateLimit.js';

type Synth = (text: string, voice: VoiceGender, speed: number) => Promise<ArrayBuffer>;

const RATE_LIMIT = 30; // requests per IP per window, like /api/translate
const RATE_WINDOW_MS = 60_000;

const reply = (status: number, error?: string) =>
  new Response(error ? JSON.stringify({ error }) : null, {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

/** Throws with a message for the client when the body is not a valid request. */
export function validateSpeakInput(body: unknown) {
  const { text, voice, speed } = (body ?? {}) as Record<string, unknown>;
  if (typeof text !== 'string' || !text.trim() || text.length > MAX_SENTENCE_CHARS)
    throw new Error('text tidak valid');
  if (voice !== 'perempuan' && voice !== 'laki-laki') throw new Error('voice tidak valid');
  if (typeof speed !== 'number' || !(speed >= 0.7 && speed <= 1.5))
    throw new Error('speed tidak valid');
  return { text, voice, speed } as { text: string; voice: VoiceGender; speed: number };
}

export function createSpeakHandler(load: () => Promise<Synth>, now: () => number = Date.now) {
  const limited = createRateLimiter(RATE_LIMIT, RATE_WINDOW_MS, now);
  let model: Promise<Synth> | undefined;
  // One load per server instance; a failed load is tried again on the next request.
  const ready = () =>
    (model ??= load().catch((err: unknown) => {
      model = undefined;
      throw err;
    }));

  return async function handle(request: Request): Promise<Response> {
    if (request.method !== 'POST' && request.method !== 'GET') return reply(405, 'Gunakan POST');
    if (isCrossSite(request)) return reply(403, 'Hanya untuk aplikasi IsyaratKu');
    if (limited(clientIp(request)))
      return reply(429, 'Terlalu banyak permintaan, coba lagi sebentar');
    try {
      if (request.method === 'GET') {
        await ready();
        return reply(204);
      }
      let input;
      try {
        input = validateSpeakInput(await request.json());
      } catch (err) {
        return reply(400, err instanceof Error ? err.message : 'Input tidak valid');
      }
      const wav = await (await ready())(input.text, input.voice, input.speed);
      return new Response(wav, {
        headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store' },
      });
    } catch (err) {
      console.error('TTS failed', err instanceof Error ? err.message : err);
      return reply(502, 'Suara gagal dibuat');
    }
  };
}

async function download(path: string): Promise<Uint8Array> {
  const res = await fetch(MODEL_BASE + path);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const want = MODEL_FILES.find((f) => f.path === path)?.bytes;
  if (bytes.length !== want) throw new Error(`${path}: ${bytes.length} of ${want} bytes`);
  return bytes;
}

/** Loads Supertonic 3 on the server CPU. Imported lazily: the native module is large. */
export async function loadModel(): Promise<Synth> {
  const [ort, supertonic] = await Promise.all([
    import('onnxruntime-node'),
    import('../src/lib/supertonic/helper.js'),
  ]);
  const json = async (path: string): Promise<unknown> =>
    JSON.parse(new TextDecoder().decode(await download(path)));
  const session = async (path: string) =>
    ort.InferenceSession.create(await download(path), { logSeverityLevel: 3 });
  const style = (id: string) => supertonic.loadVoiceStyle([`${MODEL_BASE}voice_styles/${id}.json`]);
  const voices = prosody.supertonicVoices;
  const [cfgs, indexer, dp, enc, vec, voc, female, male] = await Promise.all([
    json('onnx/tts.json'),
    json('onnx/unicode_indexer.json'),
    session('onnx/duration_predictor.onnx'),
    session('onnx/text_encoder.onnx'),
    session('onnx/vector_estimator.onnx'),
    session('onnx/vocoder.onnx'),
    style(voices.perempuan),
    style(voices['laki-laki']),
  ]);
  const processor = new supertonic.UnicodeProcessor(indexer);
  const tts = new supertonic.TextToSpeech(cfgs, processor, dp, enc, vec, voc);
  const styles = { perempuan: female, 'laki-laki': male };
  return async (text, voice, speed) => {
    const { wav } = await tts.call(text, 'id', styles[voice], TOTAL_STEP, speed);
    return supertonic.writeWavFile(wav, tts.sampleRate);
  };
}

const handler = createSpeakHandler(loadModel);
export const GET = (request: Request) => handler(request);
export const POST = (request: Request) => handler(request);
