import { useCallback, useEffect, useRef, useState } from 'react';
import { loadModels, type Classifier } from '../lib/classifier';
import { toFeatures } from '../lib/features';
import { Segmenter, WordSegmenter, type GlossSegmenter } from '../lib/segmenter';
import {
  CALIBRATION_MS,
  FaceTracker,
  calibrateFace,
  toEmotion,
  type Blendshapes,
} from '../lib/emotion';
import { isSpeechSupported, speak, stopSpeaking, unlockSpeech } from '../lib/speech';
import { translateModeB } from '../lib/translator/modeB';
import { useSessionStore } from '../store/sessionStore';
import { useSettingsStore } from '../store/settingsStore';
import type { Emotion, HandFrame, Prediction } from '../types';
import vocab from '../data/vocab.json';

const IDLE = vocab.signs.at(-1); // vocab.json: `_IDLE` is the last sign class

/** "Kalibrasi wajah netral" (PRD F13): idle, collecting for CALIBRATION_MS, saved, or no face seen. */
export type CalibrationState = 'idle' | 'running' | 'done' | 'failed';

/**
 * The sign pipeline shared by Terjemah (F7) and Percakapan (F8): letters or signs -> chips ->
 * sentence (Mode A, or Mode B with fallback) -> voice. The face (F13) makes the sentence a question
 * (R9) and sets the voice tone. `onSentence` runs with each finished sentence, before it is spoken.
 */
export function useSignTranslation(opts: { onSentence?: (text: string) => void } = {}) {
  const [classifier, setClassifier] = useState<Classifier | null>(null);
  const segmenterRef = useRef<GlossSegmenter | null>(null);
  const onSentenceRef = useRef(opts.onSentence);
  const mode = useSessionStore((s) => s.mode);
  const running = useSessionStore((s) => s.running);
  const threshold = useSettingsStore((s) => s.threshold);
  const [speechOk] = useState(() => isSpeechSupported());
  const [face] = useState(() => new FaceTracker());
  const [classifyMs, setClassifyMs] = useState(0); // Mode debug only
  const [calibration, setCalibration] = useState<CalibrationState>('idle');
  const calibrationSamples = useRef<Blendshapes[] | null>(null); // non-null while calibrating
  const calibrationTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    onSentenceRef.current = opts.onSentence;
  }, [opts.onSentence]);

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

  const say = useCallback((text: string, emotion: Emotion) => {
    const { setSpeaking } = useSessionStore.getState();
    const { voice, speechProvider: provider } = useSettingsStore.getState();
    if (speak(text, { emotion, voice, provider, onEnd: () => setSpeaking(false) })) {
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
        letters.on('word', ({ letters: spelled }) => s.setWordBuffer(spelled)),
      );
      seg = letters;
    } else {
      const words = new WordSegmenter(
        timed((w) => classifier.predictSign(w)),
        { threshold },
      );
      offs.push(words.on('sign', (p) => s.setActive(p.label === IDLE ? null : p)));
      seg = words;
    }
    const finish = (text: string, emotion: Emotion) => {
      onSentenceRef.current?.(text);
      say(text, emotion);
    };
    offs.push(
      seg.on('gloss', (gloss) => {
        s.addGloss(gloss);
        navigator.vibrate?.(50);
      }),
      seg.on('sentenceEnd', () => {
        // Use the chips, not the event payload: the user may have removed some.
        const summary = face.summary(performance.now());
        face.reset();
        if (useSettingsStore.getState().translator === 'llm') {
          const glosses = s.beginTranslation();
          if (glosses.length === 0) return;
          void translateModeB(glosses, summary).then(({ sentence: text, fallback }) => {
            s.endTranslation(text, summary, fallback, glosses);
            finish(text, summary.emotion);
          });
          return;
        }
        const text = s.takeSentence(summary);
        if (text) finish(text, summary.emotion);
      }),
    );
    // Switching mode (or threshold) while running: chips stay part of the open sentence.
    if (s.running) seg.resume(s.glosses, performance.now());
    segmenterRef.current = seg;
    return () => {
      offs.forEach((off) => off());
      segmenterRef.current = null;
    };
  }, [classifier, mode, threshold, say, face]);

  const onFrame = useCallback((frame: HandFrame, aspect: number) => {
    const seg = segmenterRef.current;
    if (!seg || !useSessionStore.getState().running) return;
    seg.push(toFeatures(frame, aspect), frame.timestamp);
  }, []);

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
    calibrationTimer.current = setTimeout(() => {
      const baseline = calibrateFace(calibrationSamples.current ?? []);
      calibrationSamples.current = null;
      if (baseline) useSettingsStore.getState().setFaceBaseline(baseline);
      setCalibration(baseline ? 'done' : 'failed');
    }, CALIBRATION_MS);
  }, []);

  const toggleRunning = () => {
    const s = useSessionStore.getState();
    if (running) {
      s.pause();
      segmenterRef.current?.reset();
    } else {
      // Chips made before the pause stay part of the sentence and are spoken at its end.
      segmenterRef.current?.resume(s.glosses, performance.now());
      unlockSpeech(); // inside the tap: lets the sentence-end speech play on iOS
      s.start();
    }
  };

  const clearAll = () => {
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
    calibration,
    startCalibration,
    mock: classifier?.status(mode) === 'mock',
    signsReady: classifier?.status('signs') === 'model',
  };
}
