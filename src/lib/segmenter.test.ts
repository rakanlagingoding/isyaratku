import { describe, expect, it } from 'vitest';
import type { FeatureVector, Prediction } from '../types';
import { FEATURE_LENGTH } from './features';
import { fingerspellToWord, Segmenter, WordSegmenter } from './segmenter';

/** A frame marker: a letter with a confidence, or null for "no hand in view". */
type Step = [label: string, confidence: number] | null;

/**
 * Drive a Segmenter with one step every `dt` ms. Hand frames carry their step index in feature 63,
 * so the fake predictor can look up which letter the "model" sees.
 */
function run(steps: Step[], dt = 100, seg?: Segmenter, startT = 0) {
  const script = new Map<number, Prediction>();
  const predict = (f: FeatureVector): Prediction => {
    const p = script.get(f[63] ?? -1);
    if (!p) throw new Error('predict called for a frame without a hand');
    return p;
  };
  const s = seg ?? new Segmenter(predict);
  const accepted: string[] = [];
  const words: string[] = [];
  const glosses: string[] = [];
  const sentences: string[][] = [];
  s.on('letter', (e) => {
    if (e.holdProgress >= 1) accepted.push(e.label);
  });
  s.on('word', (e) => words.push(e.letters));
  s.on('gloss', (g) => glosses.push(g));
  s.on('sentenceEnd', (g) => sentences.push(g));
  steps.forEach((step, i) => {
    const f = new Float32Array(FEATURE_LENGTH);
    if (step) {
      const id = startT + i + 1;
      f[63] = id;
      script.set(id, { label: step[0], confidence: step[1] });
    }
    s.push(f, startT + i * dt);
  });
  return { s, accepted, words, glosses, sentences };
}

const hold = (label: string, ms: number, conf = 0.9): Step[] =>
  Array.from({ length: ms / 100 + 1 }, () => [label, conf] as Step);
const gap = (ms: number): Step[] => Array.from({ length: ms / 100 }, () => null);

describe('Segmenter (fingerspelling)', () => {
  it('accepts a letter held steadily for 500 ms', () => {
    const r = run(hold('R', 600));
    expect(r.words).toEqual(['R']);
  });

  it('ignores a letter below the confidence threshold', () => {
    const r = run(hold('R', 1000, 0.7));
    expect(r.words).toEqual([]);
  });

  it('restarts the hold on a noisy frame without adding a letter', () => {
    const steps: Step[] = [...hold('R', 200), ['B', 0.9], ...hold('R', 600)];
    const r = run(steps);
    expect(r.words).toEqual(['R']);
  });

  it('does not double an accepted letter after one noisy frame', () => {
    const r = run([...hold('R', 600), ['B', 0.9], ...hold('R', 600)]);
    expect(r.words).toEqual(['R']);
  });

  it('does not double an accepted letter after a one-frame hand dropout', () => {
    const r = run([...hold('R', 600), null, ...hold('R', 600)]);
    expect(r.words).toEqual(['R']);
  });

  it('a low-confidence frame of another letter does not release the accepted letter', () => {
    const r = run([...hold('R', 600), ['B', 0.4], ['B', 0.4], ['B', 0.4], ...hold('R', 600)]);
    expect(r.words).toEqual(['R']);
  });

  it('closes the word after a 1000 ms pause', () => {
    const r = run([...hold('R', 600), ...hold('A', 600), ...gap(1100)]);
    expect(r.glosses).toEqual(['FS:RA']);
  });

  it('accepts the same letter twice only after a release', () => {
    expect(run(hold('N', 1500)).words).toEqual(['N']);
    const r = run([...hold('N', 600), ...gap(200), ...hold('N', 600)]);
    expect(r.words.at(-1)).toBe('NN');
  });

  it('ends the sentence once after 2500 ms without hands following a gloss', () => {
    const r = run([...hold('R', 600), ...hold('A', 600), ...gap(3000)]);
    expect(r.sentences).toEqual([['FS:RA']]);
  });

  it('does not end a sentence when no gloss was made', () => {
    expect(run(gap(5000)).sentences).toEqual([]);
  });

  it('caps a word at 20 letters', () => {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXY'.split('');
    const steps = letters.flatMap((l) => hold(l, 600));
    const r = run([...steps, ...gap(1100)]);
    expect(r.glosses).toEqual(['FS:ABCDEFGHIJKLMNOPQRST']);
  });

  it('forgets everything on reset, so time spent paused fires nothing', () => {
    const r = run(hold('R', 600));
    r.s.reset();
    const after = run(gap(3000), 100, r.s, 10_000);
    expect(after.glosses).toEqual([]);
    expect(after.sentences).toEqual([]);
  });
});

describe('Segmenter.resume (after a pause)', () => {
  it('speaks chips made before the pause once the hands rest again', () => {
    const r = run([...hold('R', 600), ...hold('A', 600), ...gap(1100)]);
    r.s.reset();
    r.s.resume(['FS:RA'], 10_000);
    const after = run(gap(3000), 100, r.s, 10_000);
    expect(after.sentences).toEqual([['FS:RA']]);
  });

  it('does not end the sentence before the full gap has passed since resuming', () => {
    const r = run(gap(100));
    r.s.resume(['FS:RA'], 10_000);
    const after = run(gap(2000), 100, r.s, 10_000);
    expect(after.sentences).toEqual([]);
  });
});

describe('fingerspellToWord', () => {
  it('writes fingerspelled glosses as capitalized words', () => {
    expect(fingerspellToWord('FS:RAKAN')).toBe('Rakan');
    expect(fingerspellToWord('TERIMA-KASIH')).toBe('terima kasih');
  });
});

/** Drive a WordSegmenter one frame every `dt` ms; the fake model "sees" the step's prediction. */
// Module-level so a segmenter reused across runWords calls (resume, reset) sees the new script.
let current: Prediction | null = null;
let windows: number[] = [];
const predictWindow = (w: ReadonlyArray<FeatureVector>): Prediction => {
  if (!current) throw new Error('predict called for a frame without a hand');
  windows.push(w.length);
  return current;
};

function runWords(steps: Step[], dt = 50, seg?: WordSegmenter, startT = 0) {
  windows = [];
  // fps 20 = one window frame per 50 ms step, so the counts below are frame counts.
  const s = seg ?? new WordSegmenter(predictWindow, { fps: 20 });
  const glosses: string[] = [];
  const sentences: string[][] = [];
  const signs: string[] = [];
  s.on('sign', (e) => signs.push(e.label));
  s.on('gloss', (g) => glosses.push(g));
  s.on('sentenceEnd', (g) => sentences.push(g));
  steps.forEach((step, i) => {
    const f = new Float32Array(FEATURE_LENGTH);
    if (step) f[0] = 1;
    current = step ? { label: step[0], confidence: step[1] } : null;
    s.push(f, startT + i * dt);
  });
  return { s, glosses, sentences, signs, windows: [...windows] };
}

const frames = (label: string, n: number, conf = 0.9): Step[] =>
  Array.from({ length: n }, () => [label, conf] as Step);
const noHand = (n: number): Step[] => Array.from({ length: n }, () => null);

describe('WordSegmenter (signs)', () => {
  it('predicts only once 30 frames are buffered, then every 2 frames', () => {
    expect(runWords(frames('_IDLE', 29)).windows).toEqual([]);
    expect(runWords(frames('_IDLE', 30)).windows).toEqual([30]);
    expect(runWords(frames('_IDLE', 33)).windows).toEqual([30, 30]);
  });

  it('accepts a sign after 3 consecutive confident predictions, once', () => {
    // Predictions at frames 30, 32, 34 -> accepted on the third; holding it longer adds nothing.
    expect(runWords(frames('MAKAN', 33)).glosses).toEqual([]);
    expect(runWords(frames('MAKAN', 34)).glosses).toEqual(['MAKAN']);
    expect(runWords(frames('MAKAN', 60)).glosses).toEqual(['MAKAN']);
  });

  it('ignores predictions below the confidence threshold', () => {
    expect(runWords(frames('MAKAN', 60, 0.7)).glosses).toEqual([]);
  });

  it('needs the 3 predictions to be consecutive', () => {
    const steps = [...frames('MAKAN', 32), ...frames('MINUM', 2), ...frames('MAKAN', 3)];
    expect(runWords(steps).glosses).toEqual([]);
  });

  it('accepts a different sign once 600 ms have passed since the previous gloss', () => {
    // SAYA accepted at t = 1650. MAKAN is stable from t = 1950 but waits until t >= 2250 (frame 46).
    expect(runWords([...frames('SAYA', 34), ...frames('MAKAN', 11)]).glosses).toEqual(['SAYA']);
    const steps = [...frames('SAYA', 34), ...frames('MAKAN', 12)];
    expect(runWords(steps).glosses).toEqual(['SAYA', 'MAKAN']);
  });

  it('repeats the same sign only after an _IDLE pause', () => {
    const noPause = [...frames('MAKAN', 34), ...frames('MINUM', 2), ...frames('MAKAN', 6)];
    expect(runWords(noPause).glosses).toEqual(['MAKAN']);
    const withIdle = [...frames('MAKAN', 34), ...frames('_IDLE', 2), ...frames('MAKAN', 12)];
    expect(runWords(withIdle).glosses).toEqual(['MAKAN', 'MAKAN']);
  });

  it('never accepts _IDLE as a gloss', () => {
    expect(runWords(frames('_IDLE', 60)).glosses).toEqual([]);
  });

  it('reports every prediction for the UI', () => {
    expect(runWords(frames('MAKAN', 32)).signs).toEqual(['MAKAN', 'MAKAN']);
  });

  it('ends the sentence after 1000 ms without a hand', () => {
    // 50 ms per frame: 20 no-hand frames reach 1000 ms after the last hand frame only at the 20th.
    const r = runWords([...frames('SAYA', 34), ...frames('MAKAN', 12), ...noHand(20)]);
    expect(r.sentences).toEqual([['SAYA', 'MAKAN']]);
    expect(runWords([...frames('SAYA', 34), ...noHand(19)]).sentences).toEqual([]);
  });

  it('ends the sentence after 1000 ms of _IDLE', () => {
    const r = runWords([...frames('SAYA', 34), ...frames('_IDLE', 24)]);
    expect(r.sentences).toEqual([['SAYA']]);
  });

  it('does not end an empty sentence', () => {
    expect(runWords([...frames('_IDLE', 40), ...noHand(40)]).sentences).toEqual([]);
  });

  it('allows the same sign again in the next sentence', () => {
    const r = runWords([...frames('SAYA', 34), ...noHand(20), ...frames('SAYA', 34)]);
    expect(r.glosses).toEqual(['SAYA', 'SAYA']);
  });

  it('resume keeps pending glosses in the open sentence', () => {
    const first = runWords(frames('SAYA', 34));
    first.s.resume(['SAYA'], 10_000);
    const r = runWords([...frames('MAKAN', 34), ...noHand(20)], 50, first.s, 10_000);
    expect(r.sentences).toEqual([['SAYA', 'MAKAN']]);
  });

  it('samples the window at 15 fps by default, like the training data', () => {
    // A 31 FPS camera (32 ms per frame): 30 window frames must span ~2 s, as in training,
    // so the first prediction comes ~1.93 s in (29 periods of 66.7 ms), not after 30 frames (~1 s).
    let firstAt = -1;
    let t = 0;
    const seg = new WordSegmenter(() => ({ label: '_IDLE', confidence: 1 }));
    seg.on('sign', () => (firstAt = t));
    for (; t < 3000 && firstAt < 0; t += 32) {
      const f = new Float32Array(FEATURE_LENGTH);
      f[0] = 1;
      seg.push(f, t);
    }
    expect(firstAt).toBeGreaterThanOrEqual(1900);
    expect(firstAt).toBeLessThanOrEqual(2000);
  });

  it('keeps every frame when the camera is slower than 15 fps', () => {
    const seg = new WordSegmenter(predictWindow);
    expect(runWords(frames('_IDLE', 30), 100, seg).windows).toEqual([30]);
  });

  it('reset drops the buffered frames and the open sentence', () => {
    const r = runWords(frames('SAYA', 34));
    r.s.reset();
    const after = runWords([...frames('MAKAN', 29), ...noHand(30)], 50, r.s, 10_000);
    expect(after.windows).toEqual([]);
    expect(after.sentences).toEqual([]);
  });
});

describe('WordSegmenter pause mode (commit when the hands rest)', () => {
  type Move = [label: string, conf: number, speed: number] | null; // null = no hand
  const MOVING = 1;
  const STILL = 0;

  function runPause(steps: Move[]) {
    let cur: Prediction | null = null;
    const s = new WordSegmenter(
      () => {
        if (!cur) throw new Error('predict called for a frame without a hand');
        return cur;
      },
      { fps: 20, commitOn: 'pause' }, // 1 window frame per 50 ms step
    );
    const glosses: string[] = [];
    const sentences: string[][] = [];
    s.on('gloss', (g) => glosses.push(g));
    s.on('sentenceEnd', (g) => sentences.push(g));
    steps.forEach((step, i) => {
      const f = new Float32Array(FEATURE_LENGTH);
      if (step) f[0] = 1;
      cur = step ? { label: step[0], confidence: step[1] } : null;
      s.push(f, i * 50, step ? step[2] : 0);
    });
    return { glosses, sentences };
  }
  const move = (label: string, n: number, conf = 0.9): Move[] =>
    Array.from({ length: n }, () => [label, conf, MOVING] as Move);
  const hold = (label: string, n: number, conf = 0.9): Move[] =>
    Array.from({ length: n }, () => [label, conf, STILL] as Move);
  const gone = (n: number): Move[] => Array.from({ length: n }, () => null);

  it('waits for the pause: no gloss while the hands keep moving', () => {
    expect(runPause(move('MAKAN', 60)).glosses).toEqual([]);
  });

  it('accepts the sign once the hands are still for 350 ms', () => {
    // 350 ms = 7 steps of 50 ms; the 8th still frame is the first at or past 350 ms.
    expect(runPause([...move('MAKAN', 40), ...hold('MAKAN', 7)]).glosses).toEqual([]);
    expect(runPause([...move('MAKAN', 40), ...hold('MAKAN', 8)]).glosses).toEqual(['MAKAN']);
  });

  it('accepts the sign when the hands drop out of view', () => {
    const r = runPause([...move('MAKAN', 40), ...gone(25)]);
    expect(r.glosses).toEqual(['MAKAN']);
    expect(r.sentences).toEqual([['MAKAN']]);
  });

  it('gives no gloss when the votes are split', () => {
    // Votes every 2nd frame from frame 30: AIR 30-36 + 42 = 5, MALAM 38, 40, 44, 46 = 4 -> 56% < 60%.
    const split = [...move('AIR', 36), ...move('MALAM', 4), ...move('AIR', 2), ...move('MALAM', 4)];
    expect(runPause([...split, ...gone(8)]).glosses).toEqual([]);
  });

  it('a one-frame tracking dropout does not end the sign', () => {
    expect(runPause([...move('MAKAN', 40), ...gone(1), ...move('MAKAN', 6)]).glosses).toEqual([]);
  });

  it('a single _IDLE prediction mid-movement does not end the sign', () => {
    const steps = [...move('MAKAN', 40), ...move('_IDLE', 2), ...move('MAKAN', 6)];
    expect(runPause(steps).glosses).toEqual([]);
  });

  it('two _IDLE predictions in a row end the sign', () => {
    expect(runPause([...move('MAKAN', 40), ...move('_IDLE', 4)]).glosses).toEqual(['MAKAN']);
  });

  it('waits for enough votes when confidence only arrives during the pause', () => {
    const steps = [...move('MAKAN', 40, 0.5), ...hold('MAKAN', 8, 0.5), ...hold('MAKAN', 8)];
    expect(runPause(steps).glosses).toEqual(['MAKAN']);
  });

  it('a low-confidence _IDLE guess mid-movement does not end the sign', () => {
    const steps = [...move('MAKAN', 40), ...move('_IDLE', 4, 0.4), ...move('MAKAN', 4)];
    expect(runPause(steps).glosses).toEqual([]);
  });

  it('counts movement made while the model still says _IDLE at the start of a sign', () => {
    const r = runPause([
      ...move('SAYA', 40),
      ...hold('SAYA', 8),
      ...move('_IDLE', 14),
      ...move('MAKAN', 8),
      ...hold('MAKAN', 8),
    ]);
    expect(r.glosses).toEqual(['SAYA', 'MAKAN']);
  });

  it('ignores predictions below the threshold', () => {
    expect(runPause([...move('MAKAN', 40, 0.5), ...hold('MAKAN', 10, 0.5)]).glosses).toEqual([]);
  });

  it('needs new movement before the next sign, so one long hold gives one gloss', () => {
    const r = runPause([...move('MAKAN', 40), ...hold('MAKAN', 40)]);
    expect(r.glosses).toEqual(['MAKAN']);
  });

  it('two signs separated by a short pause become two glosses, the same sign twice too', () => {
    const r = runPause([
      ...move('SAYA', 40),
      ...hold('SAYA', 8),
      ...move('MAKAN', 20),
      ...hold('MAKAN', 8),
      ...move('MAKAN', 20),
      ...hold('MAKAN', 8),
    ]);
    expect(r.glosses).toEqual(['SAYA', 'MAKAN', 'MAKAN']);
  });

  it('does not vote until the window holds 12 frames of new movement', () => {
    // After SAYA, only 10 moving frames of MAKAN: the pause decides nothing.
    const r = runPause([
      ...move('SAYA', 40),
      ...hold('SAYA', 8),
      ...move('MAKAN', 10),
      ...hold('MAKAN', 8),
    ]);
    expect(r.glosses).toEqual(['SAYA']);
  });
});
