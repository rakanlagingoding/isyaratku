// Types for the parts of helper.js (copied Supertonic web helper) that IsyaratKu uses.
import type { InferenceSession } from 'onnxruntime-web/webgpu';

export class UnicodeProcessor {
  constructor(indexer: unknown);
}

export class Style {
  private constructor();
}

export class TextToSpeech {
  constructor(
    cfgs: unknown,
    textProcessor: UnicodeProcessor,
    dpOrt: InferenceSession,
    textEncOrt: InferenceSession,
    vectorEstOrt: InferenceSession,
    vocoderOrt: InferenceSession,
  );
  readonly sampleRate: number;
  call(
    text: string,
    lang: string,
    style: Style,
    totalStep: number,
    speed?: number,
  ): Promise<{ wav: number[]; duration: number[] }>;
}

/** Fetches each voice style JSON (any URL, e.g. a blob: URL). */
export function loadVoiceStyle(voiceStylePaths: string[]): Promise<Style>;

/** 16-bit PCM WAV file bytes. */
export function writeWavFile(audioData: number[], sampleRate: number): ArrayBuffer;
