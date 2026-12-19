// Where the Supertonic 3 voice model lives. Shared by the browser (localVoice.ts) and api/speak.ts.

/** Pinned, so the files never change under us. */
export const MODEL_REVISION = 'e79b16d25508550032e0c376e7658957aef681c0';
export const MODEL_BASE = `https://huggingface.co/huwaiza/supertonic-3-fp16-onnx/resolve/${MODEL_REVISION}/`;

/** Every file the model needs, with its exact size (checked after download). */
export const MODEL_FILES = [
  { path: 'onnx/tts.json', bytes: 8253 },
  { path: 'onnx/unicode_indexer.json', bytes: 277676 },
  { path: 'voice_styles/F1.json', bytes: 292046 },
  { path: 'voice_styles/M1.json', bytes: 291748 },
  { path: 'onnx/duration_predictor.onnx', bytes: 3700147 },
  { path: 'onnx/text_encoder.onnx', bytes: 18426612 },
  { path: 'onnx/vocoder.onnx', bytes: 50747682 },
  { path: 'onnx/vector_estimator.onnx', bytes: 128373769 },
] as const;

/** Denoising steps: the Supertonic web demo default; fewer is faster but rougher. */
export const TOTAL_STEP = 8;
