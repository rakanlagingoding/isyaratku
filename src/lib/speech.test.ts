import { describe, expect, it, vi } from 'vitest';
import {
  LOCAL_VOICE_TIMEOUT_MS,
  isSpeechSupported,
  localSpeed,
  pickVoice,
  prosodyFor,
  speak,
  unlockSpeech,
  stopSpeaking,
  type SpeechEnv,
} from './speech';

class FakeUtterance {
  text: string;
  lang = '';
  pitch = 1;
  rate = 1;
  volume = 1;
  voice: unknown = null;
  constructor(text: string) {
    this.text = text;
  }
}

function fakeEnv(voices: Array<{ lang: string; name: string }> = []) {
  const calls: string[] = [];
  const spoken: FakeUtterance[] = [];
  const synth = {
    speak: vi.fn((u: FakeUtterance) => {
      calls.push('speak');
      spoken.push(u);
    }),
    cancel: vi.fn(() => calls.push('cancel')),
    getVoices: vi.fn(() => voices),
  };
  const env = {
    synth,
    Utterance: FakeUtterance,
  } as unknown as SpeechEnv; // fake objects only implement what speech.ts uses
  return { env, synth, calls, spoken };
}

describe('prosodyFor', () => {
  it('maps prosody.json percentages to Web Speech pitch and rate', () => {
    expect(prosodyFor('netral')).toEqual({ pitch: 1, rate: 1 });
    const sad = prosodyFor('sedih');
    expect(sad.pitch).toBeCloseTo(0.92);
    expect(sad.rate).toBeCloseTo(0.88);
  });
});

describe('pickVoice', () => {
  it('prefers an exact id-ID voice, then any Indonesian voice', () => {
    const idId = { lang: 'id-ID', name: 'Google Bahasa Indonesia' };
    expect(pickVoice([{ lang: 'en-US', name: 'en' }, { lang: 'id_ID', name: 'x' }, idId])).toBe(
      idId,
    );
    const loose = { lang: 'id_ID', name: 'x' };
    expect(pickVoice([{ lang: 'en-US', name: 'en' }, loose])).toBe(loose);
  });

  it('prefers a natural/online voice over a plain one', () => {
    const plain = { lang: 'id-ID', name: 'Google Bahasa Indonesia' };
    const natural = { lang: 'id-ID', name: 'Microsoft Gadis Online (Natural) - Indonesian' };
    expect(pickVoice([plain, natural])).toBe(natural);
    const network = { lang: 'id-ID', name: 'id-id-x-idd-network', localService: false };
    const local = { lang: 'id-ID', name: 'id-id-x-idd-local', localService: true };
    expect(pickVoice([local, network])).toBe(network);
  });

  it('matches the chosen gender by voice name', () => {
    const gadis = { lang: 'id-ID', name: 'Microsoft Gadis Online (Natural)' };
    const ardi = { lang: 'id-ID', name: 'Microsoft Ardi Online (Natural)' };
    const damayanti = { lang: 'id-ID', name: 'Damayanti' };
    expect(pickVoice([gadis, ardi], 'laki-laki')).toBe(ardi);
    expect(pickVoice([ardi, gadis], 'perempuan')).toBe(gadis);
    expect(pickVoice([ardi, damayanti], 'perempuan')).toBe(damayanti);
    // No voice of that gender: still the best-quality voice.
    expect(pickVoice([damayanti, gadis], 'laki-laki')).toBe(gadis);
  });

  it('returns null when no Indonesian voice exists', () => {
    expect(pickVoice([{ lang: 'en-US', name: 'en' }])).toBeNull();
  });
});

describe('speak', () => {
  it('cancels the previous utterance, then speaks in id-ID with neutral prosody', () => {
    const voice = { lang: 'id-ID', name: 'id' };
    const { env, calls, spoken } = fakeEnv([voice]);
    expect(speak('Rakan', {}, env)).toBe(true);
    expect(calls).toEqual(['cancel', 'speak']);
    expect(spoken[0]).toMatchObject({ text: 'Rakan', lang: 'id-ID', pitch: 1, rate: 1, voice });
  });

  it('still speaks with the default voice when no voices are loaded yet', () => {
    const { env, spoken } = fakeEnv([]);
    expect(speak('Rakan', {}, env)).toBe(true);
    expect(spoken[0]?.voice).toBeNull();
  });

  it('uses the voice gender for Web Speech too', () => {
    const gadis = { lang: 'id-ID', name: 'Microsoft Gadis Online (Natural)' };
    const ardi = { lang: 'id-ID', name: 'Microsoft Ardi Online (Natural)' };
    const { env, spoken } = fakeEnv([gadis, ardi]);
    speak('Halo', { voice: 'laki-laki' }, env);
    expect(spoken[0]?.voice).toBe(ardi);
  });

  it('applies the emotion prosody', () => {
    const { env, spoken } = fakeEnv();
    speak('Halo', { emotion: 'senang' }, env);
    expect(spoken[0]?.pitch).toBeCloseTo(1.08);
    expect(spoken[0]?.rate).toBeCloseTo(1.05);
  });

  it('does nothing for blank text or without speech support', () => {
    const { env, synth } = fakeEnv();
    expect(speak('   ', {}, env)).toBe(false);
    expect(synth.speak).not.toHaveBeenCalled();
    expect(speak('Rakan', {}, {})).toBe(false);
    expect(isSpeechSupported({})).toBe(false);
    expect(isSpeechSupported(env)).toBe(true);
  });
});

describe('speak onEnd', () => {
  it('calls onEnd when the utterance finishes or fails', () => {
    const { env, spoken } = fakeEnv();
    let ended = 0;
    speak('Rakan', { onEnd: () => ended++ }, env);
    const u = spoken[0] as unknown as { onend: () => void; onerror: () => void };
    u.onend();
    u.onerror();
    expect(ended).toBe(2);
  });

  it('calls onStart when the utterance starts', () => {
    const { env, spoken } = fakeEnv();
    let started = 0;
    speak('Rakan', { onStart: () => started++ }, env);
    (spoken[0] as unknown as { onstart: () => void }).onstart();
    expect(started).toBe(1);
  });
});

describe('stopSpeaking', () => {
  it('cancels speech', () => {
    const { env, synth } = fakeEnv();
    stopSpeaking(env);
    expect(synth.cancel).toHaveBeenCalled();
  });
});

describe('unlockSpeech', () => {
  it('speaks a silent utterance (iOS only allows speech after one started from a tap)', () => {
    const { env, spoken } = fakeEnv();
    unlockSpeech(env);
    expect(spoken).toHaveLength(1);
    expect(spoken[0]?.volume).toBe(0);
  });

  it('does nothing without speech support', () => {
    expect(() => unlockSpeech({})).not.toThrow();
  });
});

describe('speak with the local voice', () => {
  function localEnv(ready: boolean, synthLocal: (signal: AbortSignal) => Promise<Blob>) {
    const base = fakeEnv([{ lang: 'id-ID', name: 'id' }]);
    const audio = {
      src: '',
      play: vi.fn(() => Promise.resolve()),
      pause: vi.fn(),
      onended: null as null | (() => void),
      onerror: null as null | (() => void),
    };
    const local = {
      ready: () => ready,
      prepare: vi.fn(),
      synth: vi.fn((_t: string, _v: string, _s: number, signal: AbortSignal) => synthLocal(signal)),
    };
    const env = {
      ...base.env,
      audio,
      objectUrl: { create: () => 'blob:1', revoke: () => {} },
      state: {},
      local,
    } as unknown as SpeechEnv; // fakes implement only what speech.ts uses
    return { ...base, env, audio, local };
  }
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const wav = () => Promise.resolve(new Blob([new Uint8Array([1])], { type: 'audio/wav' }));

  it('emotion changes the speed only, from the same rate as Web Speech', () => {
    expect(localSpeed('netral')).toBeCloseTo(1.05 * prosodyFor('netral').rate);
    expect(localSpeed('marah')).toBeGreaterThan(localSpeed('sedih'));
  });

  it('plays the on-device audio with the chosen voice, and is the default source', async () => {
    const { env, audio, local, spoken } = localEnv(true, wav);
    let started = 0;
    expect(speak('Halo', { voice: 'laki-laki', onStart: () => started++ }, env)).toBe(true);
    await flush();
    expect(local.synth).toHaveBeenCalledWith(
      'Halo',
      'laki-laki',
      localSpeed('netral'),
      expect.anything(),
    );
    expect(audio.play).toHaveBeenCalled();
    expect(started).toBe(1);
    expect(spoken).toHaveLength(0);
  });

  it('uses the phone voice and starts loading while the model is not ready', () => {
    const { env, local, spoken } = localEnv(false, wav);
    speak('Halo', { provider: 'lokal' }, env);
    expect(local.prepare).toHaveBeenCalled();
    expect(local.synth).not.toHaveBeenCalled();
    expect(spoken[0]?.text).toBe('Halo');
  });

  it('falls back to the phone voice when the model fails', async () => {
    const { env, spoken } = localEnv(true, () => Promise.reject(new Error('gpu lost')));
    speak('Halo', { provider: 'lokal' }, env);
    await flush();
    expect(spoken[0]?.text).toBe('Halo');
  });

  it('falls back to the phone voice after the local voice timeout', async () => {
    vi.useFakeTimers();
    try {
      const hanging = (signal: AbortSignal) =>
        new Promise<Blob>((_, reject) =>
          signal.addEventListener('abort', () => reject(new Error('aborted'))),
        );
      const { env, spoken } = localEnv(true, hanging);
      speak('Halo', { provider: 'lokal' }, env);
      await vi.advanceTimersByTimeAsync(LOCAL_VOICE_TIMEOUT_MS - 1);
      expect(spoken).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(1);
      expect(spoken[0]?.text).toBe('Halo');
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses the phone voice when asked to', () => {
    const { env, local, spoken } = localEnv(true, wav);
    speak('Halo', { provider: 'webspeech' }, env);
    expect(local.synth).not.toHaveBeenCalled();
    expect(spoken[0]?.text).toBe('Halo');
  });

  it('falls back when play() is blocked (no unlock on iOS)', async () => {
    const { env, audio, spoken } = localEnv(true, wav);
    audio.play.mockImplementation(() => Promise.reject(new Error('NotAllowedError')));
    speak('Halo', {}, env);
    await flush();
    expect(spoken[0]?.text).toBe('Halo');
  });

  it('a newer sentence or stopSpeaking cancels the pending one without a fallback', async () => {
    const { env, audio, spoken } = localEnv(
      true,
      () => new Promise((_, reject) => setTimeout(() => reject(new Error('aborted')), 0)),
    );
    let ended = 0;
    speak('Lama', { onEnd: () => ended++ }, env);
    stopSpeaking(env);
    await flush();
    expect(spoken).toHaveLength(0);
    expect(ended).toBe(0);
    expect(audio.pause).toHaveBeenCalled();
  });

  it('unlockSpeech also primes the shared audio element', () => {
    const { env, audio } = localEnv(true, wav);
    unlockSpeech(env);
    expect(audio.src).toMatch(/^data:audio\/wav/);
    expect(audio.play).toHaveBeenCalled();
  });

  it('unlockSpeech starts loading the model only when the local voice is chosen', () => {
    const chosen = localEnv(false, wav);
    unlockSpeech(chosen.env, 'lokal');
    expect(chosen.local.prepare).toHaveBeenCalled();
    const other = localEnv(false, wav);
    unlockSpeech(other.env, 'webspeech');
    expect(other.local.prepare).not.toHaveBeenCalled();
  });
});
