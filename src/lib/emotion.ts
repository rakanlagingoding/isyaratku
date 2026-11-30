// Face blendshapes -> emotion (PRD F13). Fixed thresholds from emotion.json, no trained model
// (DECISIONS #24). Pure TypeScript; timing comes from the `t` passed in, so it is testable.

import config from '../data/emotion.json';
import type { Emotion } from '../types';

/** MediaPipe FaceLandmarker blendshape scores (0..1) by category name, e.g. `mouthSmileLeft`. */
export type Blendshapes = Readonly<Record<string, number>>;

/** One face frame: its emotion and the raw brow score that decides `isQuestion`. */
export type FaceSignal = { emotion: Emotion; browInnerUp: number };

/** Summary of the face over one sentence. */
export type SentenceFace = { emotion: Emotion; isQuestion: boolean };

type Rule = { avg: string[]; gte: number };
const RULES = config.rules as Record<Exclude<Emotion, 'netral'>, Rule>;
const ORDER = config.order as Emotion[];
const QUESTION_GTE = RULES.bertanya.gte;

/** Per-person resting scores from "Kalibrasi wajah netral" (PRD F13), by blendshape name. */
export type FaceBaseline = Readonly<Record<string, number>>;

/** ~0.7 s of face frames at the current rate (face every 3rd detection, DECISIONS #45). */
export const MIN_CALIBRATION_SAMPLES = 5;
/** "Kalibrasi wajah netral" looks at the face this long (PRD F13: 2 seconds). */
export const CALIBRATION_MS = 2000;
/** Longest wait when 2 s gave too few face samples (no hand in view = slow detection, #45). */
export const CALIBRATION_MAX_MS = 6000;
/** Blendshapes the rules read; calibration and normalization only touch these. */
const RULE_NAMES = [...new Set(Object.values(RULES).flatMap((r) => r.avg))];

/**
 * A score relative to the person's resting face: 0 at their baseline, 1 at the maximum.
 * Without a baseline this is the raw score, so uncalibrated behaviour is unchanged.
 */
const score = (b: Blendshapes, name: string, baseline?: FaceBaseline | null) => {
  const v = b[name] ?? 0;
  const base = baseline?.[name] ?? 0;
  if (base <= 0) return v;
  if (base >= 1) return 0;
  return Math.min(1, Math.max(0, (v - base) / (1 - base)));
};

const average = (b: Blendshapes, names: string[], baseline?: FaceBaseline | null) =>
  names.reduce((sum, n) => sum + score(b, n, baseline), 0) / names.length;

/** First rule in `emotion.json` order whose average reaches its threshold wins. */
export function toEmotion(b: Blendshapes, baseline?: FaceBaseline | null): FaceSignal {
  const browInnerUp = score(b, 'browInnerUp', baseline);
  for (const emotion of ORDER) {
    if (emotion === 'netral') break;
    const rule = RULES[emotion];
    if (average(b, rule.avg, baseline) >= rule.gte) return { emotion, browInnerUp };
  }
  return { emotion: 'netral', browInnerUp };
}

/** Mean of each rule blendshape over neutral-face frames; null when too few frames had a face. */
export function calibrateFace(samples: readonly Blendshapes[]): FaceBaseline | null {
  if (samples.length < MIN_CALIBRATION_SAMPLES) return null;
  return Object.fromEntries(
    RULE_NAMES.map((n) => [n, samples.reduce((sum, b) => sum + (b[n] ?? 0), 0) / samples.length]),
  );
}

/** Collects face frames of the open sentence; `summary` is read when the sentence ends. */
export class FaceTracker {
  private counts = new Map<Emotion, number>();
  private total = 0;
  /** Face frames of the last `questionWindowMs`, for isQuestion. */
  private recent: { t: number; up: boolean }[] = [];

  /** `null` = no face in this frame; it is not counted. */
  push(signal: FaceSignal | null, t: number): void {
    if (!signal) return;
    this.counts.set(signal.emotion, (this.counts.get(signal.emotion) ?? 0) + 1);
    this.total++;
    this.recent.push({ t, up: signal.browInnerUp >= QUESTION_GTE });
    this.prune(t);
  }

  summary(t: number): SentenceFace {
    const { minShareNonNeutral, questionMinShare } = config.sentence;
    let emotion: Emotion = 'netral';
    let best = 0;
    for (const e of ORDER) {
      const n = this.counts.get(e) ?? 0;
      if (e !== 'netral' && n > best && n / this.total >= minShareNonNeutral) {
        emotion = e;
        best = n;
      }
    }
    this.prune(t);
    const up = this.recent.filter((r) => r.up).length;
    const isQuestion = this.recent.length > 0 && up / this.recent.length >= questionMinShare;
    return { emotion, isQuestion };
  }

  reset(): void {
    this.counts.clear();
    this.total = 0;
    this.recent = [];
  }

  private prune(t: number): void {
    const from = t - config.sentence.questionWindowMs;
    while (this.recent.length > 0 && (this.recent[0]?.t ?? t) < from) this.recent.shift();
  }
}
