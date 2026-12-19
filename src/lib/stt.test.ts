import { describe, expect, it, vi } from 'vitest';
import {
  isListeningSupported,
  startListening,
  stopListening,
  type RecognitionLike,
  type SttEnv,
} from './stt';

type ResultList = RecognitionLike['onresult'] extends ((e: infer E) => void) | null ? E : never;

class FakeRecognition implements RecognitionLike {
  static instances: FakeRecognition[] = [];
  lang = '';
  interimResults = false;
  continuous = true;
  onresult: RecognitionLike['onresult'] = null;
  onerror: RecognitionLike['onerror'] = null;
  onend: RecognitionLike['onend'] = null;
  calls: string[] = [];
  constructor() {
    FakeRecognition.instances.push(this);
  }
  start() {
    this.calls.push('start');
  }
  stop() {
    this.calls.push('stop');
  }
  abort() {
    this.calls.push('abort');
  }
  emitResult(results: Array<[string, boolean]>) {
    const list = results.map(([transcript, isFinal]) =>
      Object.assign([{ transcript }], { isFinal }),
    );
    this.onresult?.({ results: list } as unknown as ResultList);
  }
  emitError(error: string) {
    this.onerror?.({ error });
  }
  emitEnd() {
    this.onend?.();
  }
}

const env = (): SttEnv => ({ Recognition: FakeRecognition });
const last = () => FakeRecognition.instances.at(-1) as FakeRecognition;

describe('stt', () => {
  it('is supported only with a Recognition constructor', () => {
    expect(isListeningSupported({})).toBe(false);
    expect(isListeningSupported(env())).toBe(true);
  });

  it('configures id-ID with interim results, one utterance per hold', () => {
    expect(startListening(vi.fn(), vi.fn(), {}, env())).toBe(true);
    expect(last()).toMatchObject({ lang: 'id-ID', interimResults: true, continuous: false });
    expect(last().calls).toEqual(['start']);
  });

  it('reports partial text, then the final text once at the end', () => {
    const onPartial = vi.fn();
    const onFinal = vi.fn();
    const onEnd = vi.fn();
    startListening(onPartial, onFinal, { onEnd }, env());
    last().emitResult([['saya', false]]);
    expect(onPartial).toHaveBeenLastCalledWith('saya');
    last().emitResult([['saya mau', true]]);
    expect(onPartial).toHaveBeenLastCalledWith('saya mau');
    expect(onFinal).not.toHaveBeenCalled();
    last().emitEnd();
    expect(onFinal).toHaveBeenCalledExactlyOnceWith('saya mau');
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it('gives no final and no error when nothing was heard', () => {
    const onFinal = vi.fn();
    const onError = vi.fn();
    const onEnd = vi.fn();
    startListening(vi.fn(), onFinal, { onError, onEnd }, env());
    last().emitError('no-speech');
    last().emitEnd();
    expect(onFinal).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it.each([
    ['not-allowed', 'not-allowed'],
    ['service-not-allowed', 'not-allowed'],
    ['network', 'network'],
    ['audio-capture', 'failed'],
  ])('maps error %s to %s', (code, expected) => {
    const onError = vi.fn();
    startListening(vi.fn(), vi.fn(), { onError }, env());
    last().emitError(code);
    expect(onError).toHaveBeenCalledExactlyOnceWith(expected);
  });

  it('a restart aborts the previous session without firing its handlers', () => {
    const e = env();
    const onEndA = vi.fn();
    startListening(vi.fn(), vi.fn(), { onEnd: onEndA }, e);
    const a = last();
    startListening(vi.fn(), vi.fn(), {}, e);
    expect(a.calls).toContain('abort');
    a.emitEnd();
    expect(onEndA).not.toHaveBeenCalled();
  });

  it('returns false and reports failed when start() throws', () => {
    class Broken extends FakeRecognition {
      override start(): void {
        throw new Error('busy');
      }
    }
    const onError = vi.fn();
    expect(startListening(vi.fn(), vi.fn(), { onError }, { Recognition: Broken })).toBe(false);
    expect(onError).toHaveBeenCalledWith('failed');
  });

  it('stopListening calls stop(), and does nothing before a start', () => {
    const e = env();
    expect(() => stopListening(e)).not.toThrow();
    startListening(vi.fn(), vi.fn(), {}, e);
    stopListening(e);
    expect(last().calls).toEqual(['start', 'stop']);
  });
});
