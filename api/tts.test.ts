import { describe, expect, it, vi } from 'vitest';
import { buildGeminiTtsRequest, buildSsml, createTtsHandler, parseGeminiTtsResponse } from './tts';

const post = (body: unknown, ip = '1.1.1.1') =>
  new Request('http://app.test/api/tts', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  });

const azureEnv = { AZURE_SPEECH_KEY: 'azure-key', AZURE_SPEECH_REGION: 'southeastasia' };
const geminiEnv = { LLM_API_KEY: 'gemini-key', AZURE_SPEECH_KEY: 'azure-key' };
const mp3 = () => Promise.resolve(new Response(new Uint8Array([0x49, 0x44, 0x33])));
const WAV = new Uint8Array([0x52, 0x49, 0x46, 0x46]); // "RIFF"
const geminiReply = (data = btoa('RIFF')) =>
  new Response(
    JSON.stringify({
      steps: [
        { type: 'user_input', content: [{ type: 'text', text: 'x' }] },
        { type: 'model_output', content: [{ type: 'audio', data }] },
      ],
    }),
  );
const lastCall = (fetchImpl: ReturnType<typeof vi.fn>) =>
  fetchImpl.mock.calls.at(-1) as unknown as [string, RequestInit];

describe('buildSsml', () => {
  it('applies the emotion prosody from prosody.json', () => {
    const ssml = buildSsml('Halo', 'senang', 'id-ID-GadisNeural');
    expect(ssml).toContain('xml:lang="id-ID"');
    expect(ssml).toContain('<voice name="id-ID-GadisNeural">');
    expect(ssml).toContain('<prosody pitch="+8%" rate="+5%">Halo</prosody>');
    expect(buildSsml('Halo', 'sedih', 'v')).toContain('pitch="-8%" rate="-12%"');
  });

  it('escapes the text so it cannot inject SSML tags', () => {
    const ssml = buildSsml('a < b & "c" </prosody><break/>', 'netral', 'v');
    expect(ssml).not.toContain('<break/>');
    expect(ssml).toContain('a &lt; b &amp; &quot;c&quot; &lt;/prosody&gt;&lt;break/&gt;');
  });
});

describe('Gemini TTS request/response', () => {
  it('maps voice gender to a Gemini voice and emotion to a style annotation', () => {
    const req = buildGeminiTtsRequest(
      { text: 'Halo', emotion: 'senang', voice: 'laki-laki' },
      'gemini-test-tts',
    );
    expect(req.model).toBe('gemini-test-tts');
    expect(req.response_format).toEqual({ type: 'audio' });
    expect(req.generation_config.speech_config).toEqual([{ voice: 'Charon' }]);
    expect(req.input[0]?.content[0]).toEqual({
      type: 'text',
      text: 'Halo',
      annotations: [{ type: 'speech_metadata', style: 'cheerful and friendly' }],
    });
  });

  it('sends no style for a neutral sentence (default delivery)', () => {
    const req = buildGeminiTtsRequest({ text: 'Halo', emotion: 'netral', voice: 'perempuan' }, 'm');
    expect(req.input[0]?.content[0]?.annotations).toEqual([]);
    expect(req.generation_config.speech_config).toEqual([{ voice: 'Kore' }]);
  });

  it('decodes the last audio block of the model output', async () => {
    expect(parseGeminiTtsResponse(await geminiReply().json())).toEqual(WAV);
    expect(() => parseGeminiTtsResponse({ steps: [] })).toThrow();
    expect(() => parseGeminiTtsResponse(null)).toThrow();
  });
});

describe('api/tts with Gemini (LLM_API_KEY set)', () => {
  it('prefers Gemini, sends the key in a header and returns WAV', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(geminiReply()));
    const handle = createTtsHandler({ env: geminiEnv, fetchImpl });
    const res = await handle(
      post({ text: 'Saya sudah makan.', emotion: 'sedih', voice: 'perempuan' }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/wav');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(WAV);
    const [url, init] = lastCall(fetchImpl);
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
    expect(url).not.toContain('gemini-key');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('gemini-key');
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe('gemini-3.8-flash-tts');
    expect(body.generation_config.speech_config).toEqual([{ voice: 'Kore' }]);
    expect(body.input[0].content[0].annotations[0].style).toBe('sad and slow');
  });

  it('passes a provider quota error on as 429 so the client can pause the AI voice', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(new Response('quota for gemini-key', { status: 429 })),
    );
    const res = await createTtsHandler({ env: geminiEnv, fetchImpl })(post({ text: 'Halo' }));
    expect(res.status).toBe(429);
    expect(await res.text()).not.toContain('gemini-key');
  });

  it('uses TTS_MODEL when set', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(geminiReply()));
    const handle = createTtsHandler({ env: { ...geminiEnv, TTS_MODEL: 'other-tts' }, fetchImpl });
    await handle(post({ text: 'Halo' }));
    expect(JSON.parse(lastCall(fetchImpl)[1].body as string).model).toBe('other-tts');
  });

  it('answers 502 when Gemini fails or returns no audio, without leaking the key', async () => {
    const failing = createTtsHandler({
      env: geminiEnv,
      fetchImpl: () => Promise.resolve(new Response('error for gemini-key', { status: 500 })),
    });
    const res = await failing(post({ text: 'Halo' }));
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('gemini-key');
    const empty = createTtsHandler({
      env: geminiEnv,
      fetchImpl: () => Promise.resolve(new Response(JSON.stringify({ steps: [] }))),
    });
    expect((await empty(post({ text: 'Halo' }))).status).toBe(502);
  });
});

describe('api/tts with Azure (only AZURE_SPEECH_KEY set)', () => {
  it('asks Azure with the server key and returns MP3', async () => {
    const fetchImpl = vi.fn(mp3);
    const handle = createTtsHandler({ env: azureEnv, fetchImpl });
    const res = await handle(post({ text: 'Saya sudah makan.', emotion: 'senang' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([0x49, 0x44, 0x33]));
    const [url, init] = lastCall(fetchImpl);
    expect(url).toBe('https://southeastasia.tts.speech.microsoft.com/cognitiveservices/v1');
    expect(url).not.toContain('azure-key');
    expect((init.headers as Record<string, string>)['Ocp-Apim-Subscription-Key']).toBe('azure-key');
    expect(init.body).toContain('id-ID-GadisNeural'); // default voice: perempuan
    expect(init.body).toContain('pitch="+8%"');
  });

  it('maps laki-laki to the Ardi voice', async () => {
    const fetchImpl = vi.fn(mp3);
    const handle = createTtsHandler({ env: azureEnv, fetchImpl });
    await handle(post({ text: 'Halo', voice: 'laki-laki' }));
    expect(lastCall(fetchImpl)[1].body).toContain('id-ID-ArdiNeural');
  });

  it('answers 502 when Azure fails, without leaking details', async () => {
    const handle = createTtsHandler({
      env: azureEnv,
      fetchImpl: () => Promise.resolve(new Response('bad key azure-key', { status: 401 })),
    });
    const res = await handle(post({ text: 'Halo' }));
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('azure-key');
  });
});

describe('api/tts common', () => {
  it('rejects invalid input with 400 without calling a provider', async () => {
    const fetchImpl = vi.fn();
    const handle = createTtsHandler({ env: geminiEnv, fetchImpl });
    for (const body of [
      {},
      { text: '   ' },
      { text: 'x'.repeat(301) },
      { text: 'Halo', emotion: 'bingung' },
      { text: 'Halo', voice: 'id-ID-GadisNeural' }, // provider voice names are not accepted
      { text: 'Halo', voice: 'Kore' },
    ]) {
      expect((await handle(post(body))).status).toBe(400);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('only accepts POST', async () => {
    const handle = createTtsHandler({ env: geminiEnv, fetchImpl: vi.fn() });
    expect((await handle(new Request('http://app.test/api/tts'))).status).toBe(405);
  });

  it('answers 503 when no key is configured (client falls back to Web Speech)', async () => {
    const handle = createTtsHandler({ env: {}, fetchImpl: vi.fn() });
    expect((await handle(post({ text: 'Halo' }))).status).toBe(503);
  });

  it('limits each IP to 30 requests per minute', async () => {
    const handle = createTtsHandler({ env: azureEnv, fetchImpl: mp3, now: () => 0 });
    for (let i = 0; i < 30; i++) expect((await handle(post({ text: 'Halo' }))).status).toBe(200);
    expect((await handle(post({ text: 'Halo' }))).status).toBe(429);
  });
});
