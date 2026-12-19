import { beforeEach, describe, expect, it, vi } from 'vitest';

const signal = new AbortController().signal;
let voice: typeof import('./serverVoice');
beforeEach(async () => {
  vi.resetModules(); // the warm state is per module
  voice = await import('./serverVoice');
});

describe('serverVoice', () => {
  it('is ready after warming up, and only for a while', async () => {
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    expect(voice.isServerVoiceReady()).toBe(false);
    await Promise.all([voice.warmServerVoice(f), voice.warmServerVoice(f)]);
    expect(f).toHaveBeenCalledTimes(1);
    expect(voice.isServerVoiceReady()).toBe(true);
    expect(voice.isServerVoiceReady(Date.now() + voice.WARM_MS)).toBe(false);
  });

  it('stays cold when offline', async () => {
    await voice.warmServerVoice(vi.fn().mockRejectedValue(new Error('offline')));
    expect(voice.isServerVoiceReady()).toBe(false);
  });

  it('sends only text, voice and speed; a failure makes it cold again', async () => {
    const f = vi.fn<typeof fetch>(async () => new Response('wav'));
    await voice.synthServer('Halo.', 'perempuan', 1.05, signal, f);
    expect(JSON.parse(f.mock.calls[0]![1]!.body as string)).toEqual({
      text: 'Halo.',
      voice: 'perempuan',
      speed: 1.05,
    });
    expect(voice.isServerVoiceReady()).toBe(true);
    const bad = vi.fn(async () => new Response('', { status: 502 }));
    await expect(voice.synthServer('Halo.', 'perempuan', 1, signal, bad)).rejects.toThrow('502');
    expect(voice.isServerVoiceReady()).toBe(false);
  });
});
