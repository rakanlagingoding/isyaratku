// Realtime segmentation (PRD F4). `Segmenter`: fingerspelling — stable letters become words, words
// become `FS:<LETTERS>` glosses (DECISIONS #5). `WordSegmenter`: signs from 30-frame windows.
// Pure TypeScript, no React. All timing comes from the `t` passed to push(), so it is testable.

import type { FeatureVector, Prediction } from '../types';
import { hasHand } from './features';
import { STILL_SPEED } from './motion';
import vocab from '../data/vocab.json';

export type LetterPredictor = (f: FeatureVector) => Prediction;

export type SegmenterOptions = {
  /** Minimum confidence for a letter frame to count (PRD F4 default 0.8). */
  threshold?: number;
  /** A letter must stay the same this long before it is accepted. */
  letterHoldMs?: number;
  /** A pause this long closes the current word. */
  wordGapMs?: number;
  /** This long without hands after a gloss ends the sentence (longer than wordGapMs, DECISIONS #30). */
  sentenceGapMs?: number;
  /** Longest fingerspelled word (`^FS:[A-Z]{1,20}$`). */
  maxLetters?: number;
  /**
   * How long a "release" must last before the same letter can be accepted again: no hand for this
   * long, or another confident letter held this long. Single noisy frames never release.
   */
  releaseMs?: number;
};

export type SegmenterEvents = {
  /** Every frame with a hand: the letter the model sees and how far its hold is (1 = accepted now). */
  letter: { label: string; confidence: number; holdProgress: number };
  /** The word being spelled changed. */
  word: { letters: string };
  /** A word was closed into a gloss, e.g. `FS:RAKAN`. */
  gloss: string;
  /** The sentence ended; payload = glosses made since the last sentence. */
  sentenceEnd: string[];
};

/** Typed event emitter shared by both segmenters. */
class Emitter<E> {
  private readonly listeners: { [K in keyof E]?: Set<(payload: E[K]) => void> } = {};

  on<K extends keyof E>(event: K, cb: (payload: E[K]) => void): () => void {
    const set = (this.listeners[event] ??= new Set());
    set.add(cb);
    return () => set.delete(cb);
  }

  protected emit<K extends keyof E>(event: K, payload: E[K]): void {
    this.listeners[event]?.forEach((cb) => cb(payload));
  }
}

const DEFAULTS: Required<SegmenterOptions> = {
  threshold: 0.8,
  letterHoldMs: 500,
  wordGapMs: 1000,
  sentenceGapMs: 2500,
  maxLetters: 20,
  releaseMs: 200,
};

const FS = vocab.fingerspellPrefix;

export class Segmenter extends Emitter<SegmenterEvents> implements GlossSegmenter {
  private readonly predict: LetterPredictor;
  private readonly opts: Required<SegmenterOptions>;

  private holdLabel: string | null = null;
  private holdStart = 0;
  /** Last accepted letter; the same letter needs a release (no hand / other letter) to repeat. */
  private blocked: string | null = null;
  private letters = '';
  private lastSignalT = -Infinity; // last frame with a confident letter
  private lastHandT = -Infinity; // last frame with any hand
  private sentence: string[] = [];

  constructor(predict: LetterPredictor, opts: SegmenterOptions = {}) {
    super();
    this.predict = predict;
    this.opts = { ...DEFAULTS, ...opts };
  }

  reset(): void {
    this.holdLabel = null;
    this.blocked = null;
    this.letters = '';
    this.lastSignalT = -Infinity;
    this.lastHandT = -Infinity;
    this.sentence = [];
  }

  /**
   * Continue after a pause: glosses already on screen (chips) belong to the open sentence, and the
   * sentence gap is measured from `t` (performance.now() at resume), not from before the pause.
   */
  resume(pendingGlosses: ReadonlyArray<string>, t: number): void {
    this.reset();
    this.sentence = [...pendingGlosses];
    this.lastHandT = t;
  }

  push(f: FeatureVector, t: number): void {
    if (hasHand(f)) {
      this.lastHandT = t;
      this.onHand(this.predict(f), t);
    } else {
      this.holdLabel = null;
      // lastHandT is still the previous hand frame here: release only after a real pause.
      if (this.blocked && t - this.lastHandT >= this.opts.releaseMs) this.blocked = null;
    }
    this.checkGaps(t);
  }

  private onHand({ label, confidence }: Prediction, t: number): void {
    const { threshold, letterHoldMs, maxLetters, releaseMs } = this.opts;
    if (confidence < threshold) {
      this.holdLabel = null;
      this.emit('letter', { label, confidence, holdProgress: 0 });
      return;
    }
    this.lastSignalT = t;
    if (label !== this.holdLabel) {
      this.holdLabel = label;
      this.holdStart = t;
    }
    if (this.blocked && label !== this.blocked && t - this.holdStart >= releaseMs) {
      this.blocked = null; // another letter has been held steadily: the previous one is released
    }
    if (label === this.blocked) {
      this.emit('letter', { label, confidence, holdProgress: 0 });
      return;
    }
    const held = t - this.holdStart;
    if (held >= letterHoldMs) {
      this.blocked = label;
      if (this.letters.length < maxLetters) {
        this.letters += label;
        this.emit('word', { letters: this.letters });
      }
      this.emit('letter', { label, confidence, holdProgress: 1 });
    } else {
      this.emit('letter', { label, confidence, holdProgress: held / letterHoldMs });
    }
  }

  private checkGaps(t: number): void {
    const { wordGapMs, sentenceGapMs } = this.opts;
    if (this.letters && t - this.lastSignalT >= wordGapMs) {
      const gloss = FS + this.letters;
      this.letters = '';
      this.sentence.push(gloss);
      this.emit('word', { letters: '' });
      this.emit('gloss', gloss);
    }
    if (this.sentence.length > 0 && !this.letters && t - this.lastHandT >= sentenceGapMs) {
      const glosses = this.sentence;
      this.sentence = [];
      this.emit('sentenceEnd', glosses);
    }
  }
}

/** What the Translate page needs from either segmenter. */
export interface GlossSegmenter {
  on(event: 'gloss', cb: (gloss: string) => void): () => void;
  on(event: 'sentenceEnd', cb: (glosses: string[]) => void): () => void;
  /** `speed`: hand speed from `HandMotion` (only the word segmenter's pause mode uses it). */
  push(f: FeatureVector, t: number, speed?: number): void;
  reset(): void;
  resume(pendingGlosses: ReadonlyArray<string>, t: number): void;
}

export type SignPredictor = (window: ReadonlyArray<FeatureVector>) => Prediction;

export type WordSegmenterOptions = {
  /** Minimum confidence for a prediction to count (PRD F4 default 0.8). */
  threshold?: number;
  /** Frames per prediction window (the signs model input). */
  window?: number;
  /** Predict every this many frames once the window is full. */
  stride?: number;
  /** Consecutive confident predictions of one sign needed to accept it. */
  stableCount?: number;
  /** No hand or `_IDLE` this long after a gloss ends the sentence (PRD F4: 1000 ms). */
  sentenceGapMs?: number;
  /**
   * Window frame rate. Must match `TARGET_FPS` in training/train_signs.ipynb: the model learned
   * 30 frames ≈ 2 s per sign, so a 30 FPS camera would show it only half a sign (DECISIONS #37).
   */
  fps?: number;
  /** A new gloss needs this long since the previous one: drops guesses made mid-transition. */
  minGlossGapMs?: number;
  /**
   * When a sign becomes a gloss (DECISIONS #51). 'stable': after `stableCount` confident predictions
   * in a row, mid-movement. 'pause': confident predictions are votes; the sign is decided once the
   * hands rest (still for `holdMs`, gone, or `_IDLE`), so signers pause briefly between words.
   */
  commitOn?: 'stable' | 'pause';
  /** Pause mode: hand speed below this counts as still (see `STILL_SPEED`). */
  stillSpeed?: number;
  /** Pause mode: how long the hands stay still to end a sign. */
  holdMs?: number;
  /** Pause mode: confident votes the winner needs. */
  minVotes?: number;
  /** Pause mode: share of all votes the winner needs; a split vote gives no gloss. */
  minShare?: number;
  /**
   * Pause mode: window frames of movement since the last sign before votes count, so the window is
   * mostly the new sign and not the end of the previous one.
   */
  minMoveFrames?: number;
};

export type WordSegmenterEvents = {
  /** Every prediction: what the model sees now (for the confidence hint). */
  sign: Prediction;
  /** A sign was accepted as a gloss. */
  gloss: string;
  /** The sentence ended; payload = glosses made since the last sentence. */
  sentenceEnd: string[];
};

const WORD_DEFAULTS: Required<WordSegmenterOptions> = {
  threshold: 0.8,
  window: 30,
  stride: 2,
  stableCount: 3,
  sentenceGapMs: 1000,
  fps: 15,
  minGlossGapMs: 600,
  commitOn: 'stable',
  stillSpeed: STILL_SPEED,
  holdMs: 350,
  minVotes: 3,
  minShare: 0.6,
  minMoveFrames: 12,
};

// vocab.json: `_IDLE` is the last sign class (see `_signsSource`).
const IDLE = vocab.signs.at(-1) ?? '';

export class WordSegmenter extends Emitter<WordSegmenterEvents> implements GlossSegmenter {
  private readonly predict: SignPredictor;
  private readonly opts: Required<WordSegmenterOptions>;

  private frames: FeatureVector[] = [];
  private framesSeen = 0;
  private lastLabel: string | null = null; // latest prediction, carried between strides
  private streakLabel: string | null = null;
  private streak = 0;
  /** Last accepted gloss; the same sign needs an `_IDLE` prediction in between to repeat. */
  private lastGloss: string | null = null;
  private lastGlossT = -Infinity;
  private lastActiveT = -Infinity; // last frame with a hand that is not `_IDLE`
  private nextFrameDue = -Infinity; // time the next window frame is due (fps sampling)
  private sentence: string[] = [];
  // Pause mode.
  private votes = new Map<string, number>();
  private voteTotal = 0;
  private stillSince: number | null = null;
  private moveFrames = 0;
  private idleStreak = 0;
  private wasAway = false;

  constructor(predict: SignPredictor, opts: WordSegmenterOptions = {}) {
    super();
    this.predict = predict;
    this.opts = { ...WORD_DEFAULTS, ...opts };
  }

  reset(): void {
    this.frames = [];
    this.framesSeen = 0;
    this.lastLabel = null;
    this.streakLabel = null;
    this.streak = 0;
    this.lastGloss = null;
    this.lastGlossT = -Infinity;
    this.lastActiveT = -Infinity;
    this.nextFrameDue = -Infinity;
    this.sentence = [];
    this.clearVotes();
    this.stillSince = null;
    this.idleStreak = 0;
    this.wasAway = false;
  }

  /** Same contract as `Segmenter.resume`. */
  resume(pendingGlosses: ReadonlyArray<string>, t: number): void {
    this.reset();
    this.sentence = [...pendingGlosses];
    this.lastActiveT = t;
  }

  push(f: FeatureVector, t: number, speed = Infinity): void {
    const { window, stride } = this.opts;
    const hand = hasHand(f);
    const still = !hand || speed < this.opts.stillSpeed;
    if (this.takeWindowFrame(t)) {
      this.frames.push(f);
      if (this.frames.length > window) this.frames.shift();
      this.framesSeen++;
      if (!still) this.moveFrames++;
      // Only frames with a hand are classified; a hand-less frame is a pause, handled by time.
      if (hand && this.frames.length === window && (this.framesSeen - window) % stride === 0) {
        this.onPrediction(this.predict(this.frames), t);
      }
    }
    if (hand && this.lastLabel !== IDLE) this.lastActiveT = t;
    if (this.opts.commitOn === 'pause') this.checkPause(hand, still, t);

    if (this.sentence.length > 0 && t - this.lastActiveT >= this.opts.sentenceGapMs) {
      const glosses = this.sentence;
      this.sentence = [];
      this.lastGloss = null; // a new sentence may start with the same sign
      this.streak = 0;
      this.emit('sentenceEnd', glosses);
    }
  }

  /**
   * Sample camera frames down to `fps`. Half a period of slack keeps every 2nd frame of a 31 FPS
   * camera (~15.5 fps) instead of every 3rd; a camera slower than `fps` keeps every frame.
   */
  private takeWindowFrame(t: number): boolean {
    const period = 1000 / this.opts.fps;
    if (t < this.nextFrameDue - period / 2) return false;
    // After a stall (or the first frame), restart the schedule from now instead of catching up.
    this.nextFrameDue = (t >= this.nextFrameDue + period ? t : this.nextFrameDue) + period;
    return true;
  }

  /**
   * Pause mode: decide the sign once the hands rest. Hands gone for `holdMs` or `_IDLE` twice in a
   * row decide at once; hands held still decide when `minVotes` votes are in. A fresh sign then needs
   * new movement. One lost-tracking frame or one `_IDLE` guess mid-movement is not a rest.
   */
  private checkPause(hand: boolean, still: boolean, t: number): void {
    this.stillSince = still ? (this.stillSince ?? t) : null;
    const held = this.stillSince !== null && t - this.stillSince >= this.opts.holdMs;
    const away = this.idleStreak >= 2 || (held && !hand);
    const arrived = away && !this.wasAway;
    this.wasAway = away;
    if (this.voteTotal > 0 && (away || (held && this.voteTotal >= this.opts.minVotes))) {
      this.commitVotes(t);
    } else if (arrived) {
      this.moveFrames = 0; // once: movement after this belongs to the next sign
    }
  }

  private commitVotes(t: number): void {
    let best = '';
    let n = 0;
    for (const [label, count] of this.votes) if (count > n) [best, n] = [label, count];
    const ok = n >= this.opts.minVotes && n / this.voteTotal >= this.opts.minShare;
    this.clearVotes();
    if (!ok) return;
    this.lastGloss = best;
    this.lastGlossT = t;
    this.sentence.push(best);
    this.emit('gloss', best);
  }

  private clearVotes(): void {
    this.votes.clear();
    this.voteTotal = 0;
    this.moveFrames = 0;
  }

  private onPrediction(p: Prediction, t: number): void {
    const { threshold, stableCount, minGlossGapMs } = this.opts;
    this.lastLabel = p.label;
    this.emit('sign', p);
    const sureIdle = p.label === IDLE && p.confidence >= threshold;
    this.idleStreak = sureIdle ? this.idleStreak + 1 : 0;
    if (this.opts.commitOn === 'pause') {
      // Votes only once the window holds enough new movement; the pause decides (checkPause).
      if (
        p.label !== IDLE &&
        p.confidence >= threshold &&
        this.moveFrames >= this.opts.minMoveFrames
      ) {
        this.votes.set(p.label, (this.votes.get(p.label) ?? 0) + 1);
        this.voteTotal++;
      }
      return;
    }
    if (p.label === IDLE) {
      this.lastGloss = null; // the pause that allows repeating a sign
      this.streak = 0;
      return;
    }
    if (p.confidence < threshold) {
      this.streak = 0;
      return;
    }
    this.streak = p.label === this.streakLabel ? this.streak + 1 : 1;
    this.streakLabel = p.label;
    // `>=`, not `===`: a sign that stays stable through the gap is accepted when the gap ends.
    if (
      this.streak >= stableCount &&
      p.label !== this.lastGloss &&
      t - this.lastGlossT >= minGlossGapMs
    ) {
      this.lastGloss = p.label;
      this.lastGlossT = t;
      this.sentence.push(p.label);
      this.emit('gloss', p.label);
    }
  }
}

/** `FS:RAKAN` → "Rakan"; other glosses → lower case words ("TERIMA-KASIH" → "terima kasih"). */
export function fingerspellToWord(gloss: string): string {
  if (gloss.startsWith(FS)) {
    const word = gloss.slice(FS.length).toLowerCase();
    return word.charAt(0).toUpperCase() + word.slice(1);
  }
  return gloss.toLowerCase().replace(/-/g, ' ');
}
