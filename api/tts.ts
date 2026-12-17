// POST /api/tts — neural voice (PRD F6): sentence + emotion + voice gender -> audio.
// Provider: Gemini TTS when LLM_API_KEY is set (same key as Mode B, DECISIONS #42), else Azure Speech
// when AZURE_SPEECH_KEY is set (DECISIONS #41), else 503. Keys stay on the server. Only the sentence,
// an emotion label and a voice gender are accepted (CLAUDE.md). The client falls back to Web Speech
// on any error. Runs as a Vercel function (`POST` export) and inside `vite dev`/`vite preview`.

import prosody from '../src/data/prosody.json' with { type: 'json' };
import { MAX_SENTENCE_CHARS } from '../src/lib/translator/llm.js';
import type { Emotion, VoiceGender } from '../src/types.js';
import { clientIp, createRateLimiter } from './_rateLimit.js';

type Env = Record<string, string | undefined>;

export type TtsDeps = {
  env: Env;
  fetchImpl?: typeof fetch;
  now?: () => number;
};

export type TtsInput = { text: string; emotion: Emotion; voice: VoiceGender };

type Audio = { body: ArrayBuffer | Uint8Array<ArrayBuffer>; type: string };

const GENDERS = Object.keys(prosody.geminiVoices) as VoiceGender[];
const EMOTIONS = Object.keys(prosody.emotions) as Emotion[];
const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_TTS_MODEL = 'gemini-3.8-flash-tts';
const DEFAULT_REGION = 'southeastasia';
// Gemini TTS measured ~5 s per sentence (DECISIONS #43); the client waits 9 s before Web Speech.
const DEFAULT_TIMEOUT_MS = 8000;
const RATE_LIMIT = 30; // requests per IP per window (PRD §10)
const RATE_WINDOW_MS = 60_000;

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

/** Trust boundary: reject anything that is not a short sentence + known emotion + known voice. */
export function validateTtsInput(body: unknown): TtsInput {
  if (typeof body !== 'object' || body === null) throw new Error('Body harus objek JSON');
  const { text, emotion = 'netral', voice = 'perempuan' } = body as Record<string, unknown>;
  if (typeof text !== 'string' || !text.trim()) throw new Error('text kosong');
  if (text.length > MAX_SENTENCE_CHARS) throw new Error('text terlalu panjang');
  if (typeof emotion !== 'string' || !EMOTIONS.includes(emotion as Emotion)) {
    throw new Error('emotion tidak valid');
  }
  if (typeof voice !== 'string' || !GENDERS.includes(voice as VoiceGender)) {
    throw new Error('voice tidak dikenal');
  }
  return { text: text.trim(), emotion: emotion as Emotion, voice: voice as VoiceGender };
}

/** A provider's HTTP failure; the status lets a quota error reach the client as 429. */
class ProviderError extends Error {
  readonly status: number;

  constructor(provider: string, status: number) {
    super(`${provider} HTTP ${status}`);
    this.status = status;
  }
}

// --- Gemini TTS (Interactions API) ---

export function buildGeminiTtsRequest({ text, emotion, voice }: TtsInput, model: string) {
  const { style } = prosody.emotions[emotion];
  return {
    model,
    input: [
      {
        type: 'user_input',
        content: [
          {
            type: 'text',
            text,
            // Style as metadata, not a "Say cheerfully:" prefix, which 3.x models may read aloud.
            annotations: style ? [{ type: 'speech_metadata', style }] : [],
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice: prosody.geminiVoices[voice] }] },
  };
}

type GeminiPart = { type?: string; data?: unknown };
type GeminiStep = { type?: string; content?: GeminiPart[] };

/** Last audio block of the model output; unary responses are a complete WAV file. */
export function parseGeminiTtsResponse(body: unknown): Uint8Array<ArrayBuffer> {
  const steps = (body as { steps?: GeminiStep[] } | null)?.steps ?? [];
  const audio = steps
    .filter((s) => s.type === 'model_output')
    .flatMap((s) => s.content ?? [])
    .filter((c) => c.type === 'audio' && typeof c.data === 'string')
    .at(-1);
  if (!audio || !(audio.data as string)) throw new Error('Gemini TTS tanpa audio');
  return Uint8Array.from(atob(audio.data as string), (c) => c.charCodeAt(0));
}

async function callGeminiTts(
  input: TtsInput,
  env: Env,
  key: string,
  fetchImpl: typeof fetch,
): Promise<Audio> {
  const base = env.LLM_BASE_URL || DEFAULT_GEMINI_BASE_URL;
  const res = await fetchImpl(`${base}/interactions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(buildGeminiTtsRequest(input, env.TTS_MODEL || DEFAULT_TTS_MODEL)),
    signal: AbortSignal.timeout(Number(env.TTS_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS),
  });
  if (!res.ok) throw new ProviderError('Gemini TTS', res.status);
  return { body: parseGeminiTtsResponse(await res.json()), type: 'audio/wav' };
}

// --- Azure Speech (REST + SSML) ---

const XML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};
const escapeXml = (s: string) => s.replace(/[&<>"']/g, (c) => XML_ESCAPES[c] ?? c);
const signedPct = (n: number) => `${n >= 0 ? '+' : ''}${n}%`;

/** SSML with the emotion's pitch/rate from prosody.json; the text is escaped (no tag injection). */
export function buildSsml(text: string, emotion: Emotion, voice: string): string {
  const { pitchPct, ratePct } = prosody.emotions[emotion];
  return (
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="id-ID">` +
    `<voice name="${escapeXml(voice)}">` +
    `<prosody pitch="${signedPct(pitchPct)}" rate="${signedPct(ratePct)}">${escapeXml(text)}</prosody>` +
    `</voice></speak>`
  );
}

async function callAzureTts(
  input: TtsInput,
  env: Env,
  key: string,
  fetchImpl: typeof fetch,
): Promise<Audio> {
  const region = env.AZURE_SPEECH_REGION || DEFAULT_REGION;
  const res = await fetchImpl(
    `https://${encodeURIComponent(region)}.tts.speech.microsoft.com/cognitiveservices/v1`,
    {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': key,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'User-Agent': 'isyaratku',
      },
      body: buildSsml(input.text, input.emotion, prosody.azureVoices[input.voice]),
      signal: AbortSignal.timeout(Number(env.TTS_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS),
    },
  );
  if (!res.ok) throw new ProviderError('Azure', res.status);
  return { body: await res.arrayBuffer(), type: 'audio/mpeg' };
}

// --- Handler ---

export function createTtsHandler({ env, fetchImpl = fetch, now = Date.now }: TtsDeps) {
  const limited = createRateLimiter(RATE_LIMIT, RATE_WINDOW_MS, now);

  return async function handle(request: Request): Promise<Response> {
    if (request.method !== 'POST') return json({ error: 'Gunakan POST' }, 405);
    if (limited(clientIp(request))) {
      return json({ error: 'Terlalu banyak permintaan, coba lagi sebentar' }, 429);
    }

    let input: TtsInput;
    try {
      input = validateTtsInput(await request.json());
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : 'Input tidak valid' }, 400);
    }

    const gemini = env.LLM_API_KEY;
    const azure = env.AZURE_SPEECH_KEY;
    if (!gemini && !azure) {
      return json(
        { error: 'Suara AI belum dikonfigurasi (LLM_API_KEY / AZURE_SPEECH_KEY kosong)' },
        503,
      );
    }
    try {
      const audio = gemini
        ? await callGeminiTts(input, env, gemini, fetchImpl)
        : await callAzureTts(input, env, azure as string, fetchImpl);
      return new Response(audio.body, {
        status: 200,
        headers: { 'content-type': audio.type, 'cache-control': 'no-store' },
      });
    } catch (err) {
      // Log server-side only; provider errors may echo request details.
      console.error('TTS provider failed', err instanceof Error ? err.message : err);
      const quota = err instanceof ProviderError && err.status === 429;
      return json({ error: 'Layanan suara gagal' }, quota ? 429 : 502);
    }
  };
}

// Vercel function entry. `process` exists on the server only; the app's tsconfig has DOM types.
const serverEnv = (globalThis as { process?: { env: Env } }).process?.env ?? {};
const handler = createTtsHandler({ env: serverEnv });
export const POST = (request: Request) => handler(request);
