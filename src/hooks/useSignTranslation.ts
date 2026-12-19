import { useCallback, useEffect, useRef, useState } from 'react';
import { loadModels, type Classifier } from '../lib/classifier';
import { toFeatures } from '../lib/features';
import { Segmenter, WordSegmenter, type GlossSegmenter } from '../lib/segmenter';
import {
  CALIBRATION_MAX_MS,
  CALIBRATION_MS,
  FaceTracker,
  calibrateFace,
  toEmotion,
  type Blendshapes,
} from '../lib/emotion';
import { HandMotion, STILL_SPEED } from '../lib/motion';
import { ensureLocalVoice } from '../lib/localVoice';
import { isSpeechSupported, speak, stopSpeaking, unlockSpeech } from '../lib/speech';
import { translateModeB } from '../lib/translator/modeB';
import { useSessionStore } from '../store/sessionStore';
import { useSettingsStore, wantsLocalVoice } from '../store/settingsStore';
import type { Emotion, HandFrame, Prediction } from '../types';
import vocab from '../data/vocab.json';

const IDLE = vocab.signs.at(-1); // vocab.json: `_IDLE` is the last sign class

/** "Kalibrasi wajah netral" (PRD F13): idle, collecting for CALIBRATION_MS, saved, or no face seen. */
export type CalibrationState = 'idle' | 'running' | 'done' | 'failed';

/** Last sign -> voice start, in ms (PRD §2 target ≤ 2 s); Mode debug shows it for the metric table. */
export type LatencyStats = { last: number; avg: number; n: number };

/**
 * The sign pipeline shared by Terjemah (F7) and Percakapan (F8): letters or signs -> chips ->
 * sentence (Mode A, or Mode B with fallback) -> voice. The face (F13) makes the sentence a question
 * (R9) and sets the voice tone. `onSentence` runs with each finished sentence, before it is spoken.
 */
export function useSignTranslation(
  /** `muted`: the microphone is listening, so a sentence is shown but not spoken. */
  opts: { onSentence?: (text: string) => void; muted?: boolean } = {},
) {
  const [classifier, setClassifier] = useState<Classifier | null>(null);
  const segmenterRef = useRef<GlossSegmenter | null>(null);
  const onSentenceRef = useRef(opts.onSentence);
  const mode = useSessionStore((s) => s.mode);
  const running = useSessionStore((s) => s.running);
  const threshold = useSettingsStore((s) => s.threshold);
  const [speechOk] = useState(() => isSpeechSupported());
  const [face] = useState(() => new FaceTracker());
  const [classifyMs, setClassifyMs] = useState(0); // Mode debug only
  const [latency, setLatency] = useState<LatencyStats | null>(null);
  const [motion] = useState(() => new HandMotion());
  const [speed, setSpeed] = useState(0); // Mode debug only: hand speed, to tune STILL_SPEED
  const speedShownAt = useRef(0);
  /** Last signing activity: a moving hand (Kata) or an accepted letter (Abjad). */
  const lastActivityAt = useRef(0);
  /** End of the open sentence's last sign, for the latency metric. 0 = none yet. */
  const signEndAt = useRef(0);
  const mutedRef = useRef(false);
  const voiceAsked = useRef(false);
  /** Bumped by Hapus and by leaving the page: a Mode B reply from before that is dropped. */
  const generation = useRef(0);
  const [calibration, setCalibration] = useState<CalibrationState>('idle');
  const calibrationSamples = useRef<Blendshapes[] | null>(null); // non-null while calibrating
  const calibrationTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    onSentenceRef.current = opts.onSentence;
    mutedRef.current = opts.muted ?? false;
  }, [opts.onSentence, opts.muted]);

  useEffect(
    () => () => {
      generation.current++;
      useSessionStore.setState({ translating: false });
    },
    [],
  );

  useEffect(() => () => clearTimeout(calibrationTimer.current), []);

  useEffect(() => {
    let disposed = false;
    let loaded: Classifier | null = null;
    void loadModels().then((c) => {
      if (disposed) return c.dispose();
      loaded = c;
      setClassifier(c);
    });
    return () => {
      disposed = true;
      loaded?.dispose();
    };
  }, []);

  const say = useCallback((text: string, emotion: Emotion, onStart?: () => void) => {
    if (mutedRef.current) return; // the microphone would pick up the app's own voice
    const { setSpeaking } = useSessionStore.getState();
    const { voice, speechProvider: provider } = useSettingsStore.getState();
    if (speak(text, { emotion, voice, provider, onStart, onEnd: () => setSpeaking(false) })) {
      setSpeaking(true);
    }
  }, []);

  useEffect(() => {
    if (!classifier) return;
    const s = useSessionStore.getState();
    const offs: Array<() => void> = [];
    let seg: GlossSegmenter;
    // Mode debug: average model time per prediction, shown at most twice a second.
    let avgMs = 0;
    let shownAt = 0;
    const timed =
      <A>(predict: (input: A) => Prediction) =>
      (input: A): Prediction => {
        const t0 = performance.now();
        const p = predict(input);
        if (!useSettingsStore.getState().debug) return p;
        const ms = performance.now() - t0;
        avgMs = avgMs === 0 ? ms : avgMs * 0.9 + ms * 0.1;
        if (t0 - shownAt > 500) {
          shownAt = t0;
          setClassifyMs(avgMs);
        }
        return p;
      };
    if (mode === 'letters') {
      const letters = new Segmenter(
        timed((f) => classifier.predictLetter(f)),
        { threshold },
      );
      offs.push(
        letters.on('letter', ({ label, confidence }) => s.setActive({ label, confidence })),
        letters.on('word', ({ letters: spelled }) => {
          if (spelled) lastActivityAt.current = performance.now();
          s.setWordBuffer(spelled);
        }),
      );
      seg = letters;
    } else {
      // Decide each sign when the hands rest, not mid-movement (DECISIONS #51).
      const words = new WordSegmenter(
        timed((w) => classifier.predictSign(w)),
        { threshold, commitOn: 'pause' },
      );
      offs.push(words.on('sign', (p) => s.setActive(p.label === IDLE ? null : p)));
      seg = words;
    }
    const finish = (text: string, emotion: Emotion, signEnd: number) => {
      onSentenceRef.current?.(text);
      say(text, emotion, () => {
        if (signEnd === 0) return; // sentence from chips of an earlier mode: no sign time
        const ms = performance.now() - signEnd;
        setLatency((p) => {
          const n = (p?.n ?? 0) + 1;
          return { last: ms, n, avg: ((p?.avg ?? 0) * (n - 1) + ms) / n };
        });
      });
    };
    offs.push(
      seg.on('gloss', (gloss) => {
        s.addGloss(gloss);
        if (mode === 'signs') s.setActive(null);
        signEndAt.current = lastActivityAt.current;
        navigator.vibrate?.(50);
      }),
      seg.on('sentenceEnd', () => {
        // Use the chips, not the event payload: the user may have removed some.
        const summary = face.summary(performance.now());
        face.reset();
        const signEnd = signEndAt.current;
        signEndAt.current = 0;
        if (useSettingsStore.getState().translator === 'llm') {
          const glosses = s.beginTranslation();
          if (glosses.length === 0) return;
          const asked = generation.current;
          void translateModeB(glosses, summary).then(({ sentence: text, fallback }) => {
            if (asked !== generation.current) return;
            s.endTranslation(text, summary, fallback, glosses);
            finish(text, summary.emotion, signEnd);
          });
          return;
        }
        const text = s.takeSentence(summary);
        if (text) finish(text, summary.emotion, signEnd);
      }),
    );
    // Switching mode (or threshold) while running: chips stay part of the open sentence.
    if (s.running) seg.resume(s.glosses, performance.now());
    s.setWordBuffer(''); // a new segmenter has no letters of a half-spelled word
    segmenterRef.current = seg;
    return () => {
      offs.forEach((off) => off());
      segmenterRef.current = null;
    };
  }, [classifier, mode, threshold, say, face]);

  const onFrame = useCallback(
    (frame: HandFrame, aspect: number) => {
      if (!voiceAsked.current) {
        // First frame = the hand model is in; only now start the 202 MB voice download.
        voiceAsked.current = true;
        void ensureLocalVoice(wantsLocalVoice);
      }
      const handSpeed = motion.update(frame, aspect);
      if (useSettingsStore.getState().debug && frame.timestamp - speedShownAt.current > 250) {
        speedShownAt.current = frame.timestamp;
        setSpeed(handSpeed);
      }
      const seg = segmenterRef.current;
      const session = useSessionStore.getState();
      if (!seg || !session.running) return;
      const moving = (frame.left || frame.right) && handSpeed >= STILL_SPEED;
      if (session.mode === 'signs' && moving) lastActivityAt.current = frame.timestamp;
      seg.push(toFeatures(frame, aspect), frame.timestamp, handSpeed);
    },
    [motion],
  );

  const onFace = useCallback(
    (blendshapes: Blendshapes | null, t: number) => {
      if (blendshapes) calibrationSamples.current?.push(blendshapes); // raw scores: the baseline
      const s = useSessionStore.getState();
      const signal = blendshapes
        ? toEmotion(blendshapes, useSettingsStore.getState().faceBaseline)
        : null;
      // The live label (face box) updates even before Mulai; only a running sentence collects.
      const next = signal?.emotion ?? null;
      if (next !== s.emotion) s.setEmotion(next); // avoid a re-render on every face frame
      if (s.running) face.push(signal, t);
    },
    [face],
  );

  /** Look at a neutral face for CALIBRATION_MS, then save it as this person's baseline. */
  const startCalibration = useCallback(() => {
    clearTimeout(calibrationTimer.current);
    calibrationSamples.current = [];
    setCalibration('running');
    const startedAt = performance.now();
    const finish = () => {
      const baseline = calibrateFace(calibrationSamples.current ?? []);
      if (!baseline && performance.now() - startedAt < CALIBRATION_MAX_MS) {
        calibrationTimer.current = setTimeout(finish, 500);
        return;
      }
      calibrationSamples.current = null;
      if (baseline) useSettingsStore.getState().setFaceBaseline(baseline);
      setCalibration(baseline ? 'done' : 'failed');
    };
    calibrationTimer.current = setTimeout(finish, CALIBRATION_MS);
  }, []);

  const toggleRunning = () => {
    const s = useSessionStore.getState();
    if (running) {
      s.pause();
      segmenterRef.current?.reset();
    } else {
      // Chips made before the pause stay part of the sentence and are spoken at its end.
      segmenterRef.current?.resume(s.glosses, performance.now());
      // Inside the tap: lets the sentence-end speech play on iOS (and starts loading the local voice).
      unlockSpeech(undefined, useSettingsStore.getState().speechProvider);
      s.start();
    }
  };

  const clearAll = () => {
    generation.current++;
    useSessionStore.getState().clear();
    segmenterRef.current?.reset();
    face.reset();
    stopSpeaking();
  };

  return {
    classifier,
    onFrame,
    onFace,
    toggleRunning,
    clearAll,
    say,
    speechOk,
    threshold,
    classifyMs,
    latency,
    speed,
    calibration,
    startCalibration,
    mock: classifier?.status(mode) === 'mock',
    signsReady: classifier?.status('signs') === 'model',
  };
}
