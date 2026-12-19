import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MODEL_BASE,
  MODEL_BYTES,
  MODEL_FILES,
  VOICE_CACHE,
  checkLocalVoice,
  LOAD_STRIKES,
  downloadLocalVoice,
  ensureLocalVoice,
  isPhone,
  localVoiceStore,
  prepareLocalVoice,
  removeLocalVoice,
  retryLocalVoice,
  supertonicVoice,
} from './localVoice';

/** In-memory Cache Storage with one cache; enough for what localVoice.ts uses. */
function fakeDeps(opts: { webGpu?: boolean; sizes?: Record<string, number> } = {}) {
  const store = new Map<string, Response>();
  const cache = {
    match: async (url: string) => store.get(url)?.clone(),
    put: async (url: string, res: Response) => {
      store.set(url, new Response(await res.arrayBuffer())); // consumes the stream like a real cache
    },
    delete: async (url: string) => store.delete(url),
  };
  const fetched: string[] = [];
  const deps = {
    caches: { open: async () => cache, delete: async () => store.clear() !== undefined },
    fetchImpl: async (url: string) => {
      fetched.push(url);
      const path = url.slice(MODEL_BASE.length);
      const bytes = opts.sizes?.[path] ?? MODEL_FILES.find((f) => f.path === path)!.bytes;
      return new Response(new Uint8Array(bytes));
    },
    canRun: async () => opts.webGpu ?? true,
  } as unknown as Parameters<typeof checkLocalVoice>[0]; // fakes implement only what is used
  return { deps, store, fetched };
}

beforeEach(() => localVoiceStore.setState({ status: 'checking', received: 0, error: undefined }));

describe('localVoice', () => {
  it('pins the model revision and names the cache after it', () => {
    expect(MODEL_BASE).toMatch(/\/resolve\/[0-9a-f]{40}\/$/);
    expect(VOICE_CACHE).toBe(`isyaratku-voice-${MODEL_BASE.split('/').at(-2)!.slice(0, 8)}`);
    expect(Math.round(MODEL_BYTES / 1e6)).toBe(202); // shown to the user before the download
  });

  it('maps the Settings voice to a Supertonic voice', () => {
    expect(supertonicVoice('perempuan')).toBe('F1');
    expect(supertonicVoice('laki-laki')).toBe('M1');
  });

  it('is not offered where it cannot run, and frees an earlier download', async () => {
    const { deps, store } = fakeDeps({ webGpu: false });
    store.set(MODEL_BASE + 'onnx/tts.json', new Response('x'));
    await checkLocalVoice(deps);
    expect(localVoiceStore.getState().status).toBe('unsupported');
    expect(store.size).toBe(0);
  });

  it('treats phones and tablets as too small for the model', () => {
    const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) CriOS/130';
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605';
    expect(isPhone({ userAgent: ios, maxTouchPoints: 5 })).toBe(true);
    expect(isPhone({ userAgent: 'Mozilla/5.0 (Linux; Android 15)', maxTouchPoints: 5 })).toBe(true);
    expect(isPhone({ userAgent: mac, maxTouchPoints: 5 })).toBe(true); // iPad
    expect(isPhone({ userAgent: mac, maxTouchPoints: 0 })).toBe(false);
    expect(isPhone({ userAgent: 'Windows NT 10.0', maxTouchPoints: 10 })).toBe(false);
  });

  it('downloads every file once, then reports it as downloaded', async () => {
    const { deps, fetched } = fakeDeps();
    await checkLocalVoice(deps);
    expect(localVoiceStore.getState().status).toBe('absent');
    await downloadLocalVoice(deps);
    expect(localVoiceStore.getState().status).toBe('downloaded');
    expect(fetched).toHaveLength(MODEL_FILES.length);
    localVoiceStore.setState({ status: 'checking' });
    await checkLocalVoice(deps);
    expect(localVoiceStore.getState().status).toBe('downloaded');
  });

  it('refuses a cut-off file, keeps the good ones, and resumes on retry', async () => {
    const sizes = { 'onnx/vocoder.onnx': 1000 };
    const { deps, store, fetched } = fakeDeps({ sizes });
    await checkLocalVoice(deps);
    await downloadLocalVoice(deps);
    expect(localVoiceStore.getState()).toMatchObject({ status: 'error' });
    expect(localVoiceStore.getState().error).toMatch(/vocoder/);
    expect(store.has(MODEL_BASE + 'onnx/vocoder.onnx')).toBe(false);
    delete (sizes as Record<string, number>)['onnx/vocoder.onnx'];
    fetched.length = 0;
    await downloadLocalVoice(deps);
    expect(localVoiceStore.getState().status).toBe('downloaded');
    expect(fetched).toEqual([
      MODEL_BASE + 'onnx/vocoder.onnx',
      MODEL_BASE + 'onnx/vector_estimator.onnx',
    ]);
  });

  it('prepare checks the device first when Settings was never opened', async () => {
    // Node has no Cache Storage, so the check ends in 'unsupported' and no worker is started.
    prepareLocalVoice();
    await new Promise((r) => setTimeout(r, 0));
    expect(localVoiceStore.getState().status).toBe('unsupported');
  });

  it('removing the download frees the cache', async () => {
    const { deps, store } = fakeDeps();
    await checkLocalVoice(deps);
    await downloadLocalVoice(deps);
    await removeLocalVoice(deps);
    expect(store.size).toBe(0);
    expect(localVoiceStore.getState().status).toBe('absent');
  });
});

describe('ensureLocalVoice (default voice, DECISIONS #60)', () => {
  const status = () => localVoiceStore.getState().status;
  const workers: FakeWorker[] = [];
  class FakeWorker {
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onerror: ((e: { message: string }) => void) | null = null;
    postMessage = vi.fn();
    terminate = vi.fn();
    constructor() {
      workers.push(this);
    }
  }

  beforeEach(() => {
    workers.length = 0;
    localStorage.clear();
    vi.stubGlobal('Worker', FakeWorker);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('checks, downloads and loads the model with no user action', async () => {
    const { deps, fetched } = fakeDeps();
    await ensureLocalVoice(() => true, deps);
    expect(fetched).toHaveLength(MODEL_FILES.length);
    expect(status()).toBe('loading');
    workers[0]?.onmessage?.({ data: { type: 'ready' } });
    expect(status()).toBe('ready');
  });

  it('downloads once when two pages ask at the same time', async () => {
    const { deps, fetched } = fakeDeps();
    await Promise.all([ensureLocalVoice(() => true, deps), ensureLocalVoice(() => true, deps)]);
    expect(fetched).toHaveLength(MODEL_FILES.length);
    expect(workers).toHaveLength(1);
  });

  it('downloads nothing when the phone voice is chosen', async () => {
    const { deps, fetched } = fakeDeps();
    await ensureLocalVoice(() => false, deps);
    expect(fetched).toHaveLength(0);
    expect(status()).toBe('absent');
  });

  it('stops the download when the phone voice is chosen, then resumes', async () => {
    const { deps, fetched } = fakeDeps();
    await ensureLocalVoice(() => fetched.length < 3, deps);
    expect(status()).toBe('absent');
    expect(workers).toHaveLength(0);
    expect(fetched).toHaveLength(3);
    await ensureLocalVoice(() => true, deps);
    expect(fetched).toHaveLength(MODEL_FILES.length + 1); // only the stopped file is fetched twice
    expect(status()).toBe('loading');
  });

  it('stops loading by itself after two loads that killed the page, until "Coba lagi"', async () => {
    const { deps } = fakeDeps();
    for (let visit = 0; visit < 2; visit++) {
      localVoiceStore.setState({ status: 'checking' }); // a new visit; the last one never got "ready"
      await ensureLocalVoice(() => true, deps);
      expect(status()).toBe('loading');
    }
    localVoiceStore.setState({ status: 'checking' });
    await ensureLocalVoice(() => true, deps);
    expect(status()).toBe('error');
    expect(workers).toHaveLength(2);
    await retryLocalVoice(() => true, deps);
    expect(status()).toBe('loading');
    workers[2]?.onmessage?.({ data: { type: 'ready' } });
    expect(localStorage.getItem(LOAD_STRIKES)).toBeNull();
  });
});
