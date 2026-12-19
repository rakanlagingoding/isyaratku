import { describe, expect, it, vi } from 'vitest';
import { createTranslateHandler } from './translate';

const geminiReply = (sentence: string) =>
  new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ sentence }) }] } }],
    }),
  );

const post = (body: unknown, ip = '1.1.1.1') =>
  new Request('http://app.test/api/translate', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  });

const env = { LLM_API_KEY: 'test-key', LLM_MODEL: 'gemini-test' };

describe('api/translate', () => {
  it('asks Gemini with the server key and returns the sentence', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(geminiReply('Saya sudah makan.')));
    const handle = createTranslateHandler({ env, fetchImpl });
    const res = await handle(post({ glosses: ['SAYA', 'MAKAN', 'SUDAH'] }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sentence: 'Saya sudah makan.' });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/models/gemini-test:generateContent');
    expect(url).not.toContain('test-key'); // key goes in a header, never in the URL
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
  });

  it('rejects invalid input with 400 without calling the LLM', async () => {
    const fetchImpl = vi.fn();
    const handle = createTranslateHandler({ env, fetchImpl });
    const res = await handle(post({ glosses: ['bukan gloss'] }));
    expect(res.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('refuses requests sent by other websites', async () => {
    const fetchImpl = vi.fn();
    const request = post({ glosses: ['SAYA'] });
    request.headers.set('sec-fetch-site', 'cross-site');
    expect((await createTranslateHandler({ env, fetchImpl })(request)).status).toBe(403);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('only accepts POST', async () => {
    const handle = createTranslateHandler({ env, fetchImpl: vi.fn() });
    expect((await handle(new Request('http://app.test/api/translate'))).status).toBe(405);
  });

  it('answers 503 when no API key is configured (client falls back to Mode A)', async () => {
    const handle = createTranslateHandler({ env: {}, fetchImpl: vi.fn() });
    expect((await handle(post({ glosses: ['SAYA'] }))).status).toBe(503);
  });

  it('answers 502 when Gemini fails or replies nonsense, without leaking details', async () => {
    const failing = createTranslateHandler({
      env,
      fetchImpl: () =>
        Promise.resolve(new Response('quota exceeded for key test-key', { status: 429 })),
    });
    const res = await failing(post({ glosses: ['SAYA'] }));
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('test-key');
    const nonsense = createTranslateHandler({
      env,
      fetchImpl: () => Promise.resolve(geminiReply('')),
    });
    expect((await nonsense(post({ glosses: ['SAYA'] }))).status).toBe(502);
  });

  describe('backup when Gemini is slow or fails', () => {
    const groqReply = (sentence: string) =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify({ sentence }) } }] }),
      );
    const withGroq = { ...env, GROQ_API_KEY: 'groq-key' };
    const isGroq = (url: unknown) => String(url).includes('api.groq.com');
    /** Like a real fetch that never answers: rejects only when aborted. */
    const hang = (init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        const abort = () => reject(new Error('aborted'));
        if (init?.signal?.aborted) abort();
        init?.signal?.addEventListener('abort', abort);
      });

    it('does not call Groq while Gemini answers', async () => {
      const fetchImpl = vi.fn(() => Promise.resolve(geminiReply('Saya.')));
      const handle = createTranslateHandler({ env: withGroq, fetchImpl });
      expect((await handle(post({ glosses: ['SAYA'] }))).status).toBe(200);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it('asks Groq at once when Gemini fails', async () => {
      const fetchImpl = vi.fn((url: unknown) =>
        Promise.resolve(isGroq(url) ? groqReply('Saya.') : new Response('', { status: 503 })),
      );
      const handle = createTranslateHandler({ env: withGroq, fetchImpl });
      const started = Date.now();
      const res = await handle(post({ glosses: ['SAYA'] }));
      expect(await res.json()).toEqual({ sentence: 'Saya.' });
      expect(Date.now() - started).toBeLessThan(1000);
      const [, init] = fetchImpl.mock.calls[1] as unknown as [string, RequestInit];
      expect((init.headers as Record<string, string>).authorization).toBe('Bearer groq-key');
    });

    it('asks Groq when Gemini is slow and cancels Gemini', async () => {
      let geminiSignal: AbortSignal | null | undefined;
      const handle = createTranslateHandler({
        env: withGroq,
        fetchImpl: (url, init) => {
          if (isGroq(url)) return Promise.resolve(groqReply('Saya.'));
          geminiSignal = init?.signal;
          return hang(init);
        },
      });
      expect((await handle(post({ glosses: ['SAYA'] }))).status).toBe(200);
      expect(geminiSignal?.aborted).toBe(true);
    });

    it('works with only a Groq key', async () => {
      const handle = createTranslateHandler({
        env: { GROQ_API_KEY: 'groq-key' },
        fetchImpl: () => Promise.resolve(groqReply('Saya.')),
      });
      expect((await handle(post({ glosses: ['SAYA'] }))).status).toBe(200);
    });

    it('gives up at LLM_TIMEOUT_MS when both hang', async () => {
      const handle = createTranslateHandler({
        env: { ...withGroq, LLM_TIMEOUT_MS: '50' },
        fetchImpl: (_, init) => hang(init),
      });
      expect((await handle(post({ glosses: ['SAYA'] }))).status).toBe(502);
    });
  });

  it('limits each IP to 30 requests per minute', async () => {
    let t = 0;
    const handle = createTranslateHandler({
      env,
      fetchImpl: () => Promise.resolve(geminiReply('Saya.')),
      now: () => t,
    });
    for (let i = 0; i < 30; i++)
      expect((await handle(post({ glosses: ['SAYA'] }))).status).toBe(200);
    expect((await handle(post({ glosses: ['SAYA'] }))).status).toBe(429);
    expect((await handle(post({ glosses: ['SAYA'] }, '2.2.2.2'))).status).toBe(200); // other IP
    t = 60_001;
    expect((await handle(post({ glosses: ['SAYA'] }))).status).toBe(200); // new window
  });
});
