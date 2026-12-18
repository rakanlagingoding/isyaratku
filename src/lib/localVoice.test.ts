import { beforeEach, describe, expect, it } from 'vitest';
import {
  MODEL_BASE,
  MODEL_BYTES,
  MODEL_FILES,
  VOICE_CACHE,
  checkLocalVoice,
  downloadLocalVoice,
  localVoiceStore,
  prepareLocalVoice,
  removeLocalVoice,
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
    hasWebGpu: async () => opts.webGpu ?? true,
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

  it('is not offered without WebGPU', async () => {
    await checkLocalVoice(fakeDeps({ webGpu: false }).deps);
    expect(localVoiceStore.getState().status).toBe('unsupported');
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
