import { describe, expect, it, vi } from 'vitest';
import { createSpeakHandler, validateSpeakInput } from './speak';

const good = { text: 'Saya Tuli.', voice: 'laki-laki', speed: 1.05 };
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('http://x/api/speak', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

describe('/api/speak', () => {
  it('returns WAV and loads the model once', async () => {
    const synth = vi.fn(async () => new ArrayBuffer(8));
    const load = vi.fn(async () => synth);
    const handle = createSpeakHandler(load);
    expect((await handle(new Request('http://x/api/speak'))).status).toBe(204);
    const res = await handle(post(good));
    expect(res.headers.get('content-type')).toBe('audio/wav');
    expect((await res.arrayBuffer()).byteLength).toBe(8);
    expect(synth).toHaveBeenCalledWith('Saya Tuli.', 'laki-laki', 1.05);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it.each([
    { ...good, text: ' ' },
    { ...good, text: 'a'.repeat(301) },
    { ...good, voice: 'M2' },
    { ...good, speed: 9 },
    { ...good, speed: '1' },
    null,
  ])('rejects bad input %#', (body) => {
    expect(() => validateSpeakInput(body)).toThrow('tidak valid');
  });

  it('answers 502 without the sentence in the log, then loads again', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(async () => new ArrayBuffer(8));
    const handle = createSpeakHandler(load);
    expect((await handle(post(good))).status).toBe(502);
    expect(JSON.stringify(log.mock.calls)).not.toContain('Tuli');
    expect((await handle(post(good))).status).toBe(200);
    log.mockRestore();
  });

  it('refuses requests sent by other websites', async () => {
    const load = vi.fn(async () => async () => new ArrayBuffer(8));
    const handle = createSpeakHandler(load);
    const crossSite = { 'sec-fetch-site': 'cross-site' };
    expect((await handle(post(good, crossSite))).status).toBe(403);
    expect((await handle(post(good, { 'content-type': 'text/plain' }))).status).toBe(403);
    expect((await handle(new Request('http://x/api/speak', { headers: crossSite }))).status).toBe(
      403,
    );
    expect(load).not.toHaveBeenCalled();
    expect((await handle(post(good, { 'sec-fetch-site': 'same-origin' }))).status).toBe(200);
  });

  it('limits each IP', async () => {
    const handle = createSpeakHandler(
      async () => async () => new ArrayBuffer(8),
      () => 0,
    );
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await handle(post(good))).status;
    expect(last).toBe(429);
  });
});
