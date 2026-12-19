// POST /api/translate — Mode B (PRD F5): glosses + face signal -> sentence via Google Gemini,
// with gpt-oss on Groq as backup when Gemini is slow or fails (DECISIONS #57).
// The API keys are read from the server environment (.env locally, Vercel env in production) and
// never reach the browser. Only glosses, an emotion label and a flag are accepted (CLAUDE.md).
// Runs as a Vercel function (`POST` export) and inside `vite dev`/`vite preview` (vite.config.ts).

import {
  buildGeminiRequest,
  buildGroqRequest,
  parseGeminiResponse,
  parseGroqResponse,
  validateTranslateInput,
  type TranslateInput,
} from '../src/lib/translator/llm.js';
import { clientIp, createRateLimiter, isCrossSite } from './_rateLimit.js';

type Env = Record<string, string | undefined>;

export type TranslateDeps = {
  env: Env;
  fetchImpl?: typeof fetch;
  now?: () => number;
};

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
// Pinned, not `-latest`: that alias moved to 3.5-flash-lite, which mostly exceeds 4 s (DECISIONS #57).
const DEFAULT_MODEL = 'gemini-3.1-flash-lite';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
// 20b is weaker on hard sentences at the same speed and quota (DECISIONS #57).
const GROQ_MODEL = 'openai/gpt-oss-120b';
const BACKUP_DELAY_MS = 1500;
const DEFAULT_TIMEOUT_MS = 4000; // whole request, backup included; the client waits 5 s
const RATE_LIMIT = 30; // requests per IP per window (PRD §10)
const RATE_WINDOW_MS = 60_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

export function createTranslateHandler({ env, fetchImpl = fetch, now = Date.now }: TranslateDeps) {
  const limited = createRateLimiter(RATE_LIMIT, RATE_WINDOW_MS, now);

  return async function handle(request: Request): Promise<Response> {
    if (request.method !== 'POST') return json({ error: 'Gunakan POST' }, 405);
    if (isCrossSite(request)) return json({ error: 'Hanya untuk aplikasi IsyaratKu' }, 403);
    if (limited(clientIp(request)))
      return json({ error: 'Terlalu banyak permintaan, coba lagi sebentar' }, 429);

    let input;
    try {
      input = validateTranslateInput(await request.json());
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : 'Input tidak valid' }, 400);
    }

    if (!env.LLM_API_KEY && !env.GROQ_API_KEY) {
      return json({ error: 'Mode B belum dikonfigurasi (LLM_API_KEY / GROQ_API_KEY kosong)' }, 503);
    }
    try {
      return json({ sentence: await translate(input, env, fetchImpl) });
    } catch (err) {
      // Log server-side only; provider errors may echo request details.
      const errors: unknown[] = err instanceof AggregateError ? err.errors : [err];
      console.error(
        'LLM failed',
        errors.map((e) => (e instanceof Error ? e.message : e)).join(' | '),
      );
      return json({ error: 'Layanan LLM gagal' }, 502);
    }
  };
}

const timeoutSignal = (env: Env) =>
  AbortSignal.timeout(Number(env.LLM_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS);

/**
 * Gemini first; the backup starts after BACKUP_DELAY_MS, or at once when Gemini fails. The first
 * valid sentence wins and the other request is cancelled.
 */
async function translate(input: TranslateInput, env: Env, fetchImpl: typeof fetch) {
  const settled = new AbortController();
  const signal = AbortSignal.any([settled.signal, timeoutSignal(env)]);
  const callBackup = env.GROQ_API_KEY ? callGroq : callGemini;

  const primary = callGemini(input, env, fetchImpl, signal);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const backupDue = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, BACKUP_DELAY_MS);
    primary.catch(() => resolve());
  });
  try {
    return await Promise.any([
      primary,
      backupDue.then(() => callBackup(input, env, fetchImpl, signal)),
    ]);
  } finally {
    clearTimeout(timer);
    settled.abort();
  }
}

/** One Gemini call (also used by eval/run_eval.mjs). Throws on HTTP errors, timeouts, bad replies. */
export async function callGemini(
  input: TranslateInput,
  env: Env,
  fetchImpl: typeof fetch = fetch,
  signal: AbortSignal = timeoutSignal(env),
): Promise<string> {
  const key = env.LLM_API_KEY;
  if (!key) throw new Error('LLM_API_KEY kosong');
  const base = env.LLM_BASE_URL || DEFAULT_BASE_URL;
  const model = env.LLM_MODEL || DEFAULT_MODEL;
  const res = await fetchImpl(`${base}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(buildGeminiRequest(input)),
    signal,
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  return parseGeminiResponse(await res.json());
}

async function callGroq(
  input: TranslateInput,
  env: Env,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<string> {
  const res = await fetchImpl(GROQ_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${env.GROQ_API_KEY}` },
    body: JSON.stringify(buildGroqRequest(input, GROQ_MODEL)),
    signal,
  });
  if (!res.ok) throw new Error(`Groq HTTP ${res.status}`);
  return parseGroqResponse(await res.json());
}

// Vercel function entry. `process` exists on the server only; the app's tsconfig has DOM types.
const serverEnv = (globalThis as { process?: { env: Env } }).process?.env ?? {};
const handler = createTranslateHandler({ env: serverEnv });
export const POST = (request: Request) => handler(request);
