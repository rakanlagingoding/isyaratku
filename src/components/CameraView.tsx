import { useEffect, useRef, useState } from 'react';
import {
  CameraError,
  LOW_VIDEO_CONSTRAINTS,
  cameraErrorMessage,
  openCamera,
  stopStream,
  type CameraErrorKind,
} from '../lib/camera';
import { DETECT_FPS, detectIntervalMs } from '../lib/detectRate';
import { drawFaceBox, drawHands, handCount, toHandFrame, type FaceBox } from '../lib/landmarks';
import { FpsMeter, MinuteFps } from '../lib/fps';
import { LOW_FPS_FACE_EVERY, LowFpsGuard, type SaveLevel } from '../lib/lowFps';
import { webglRendererName } from '../lib/delegate';
import { delegateCacheKey, loadCachedDelegate, saveCachedDelegate } from '../lib/delegateCache';
import { HandSmoother, tweenHands } from '../lib/smoothing';
import { useSettingsStore } from '../store/settingsStore';
import type { FromWorker, LoadStage, ToWorker } from '../workers/protocol';
import type { HandFrame } from '../types';
import type { Blendshapes } from '../lib/emotion';

type Status = 'starting' | 'loading-model' | 'running' | 'error';

type DebugStats = {
  fps: number;
  detectMs: number;
  delegate: string;
  resolution: string;
  loadInfo: string;
  /** Frame rate the detector is fed at now: active or idle (DECISIONS #45). */
  targetFps: number;
  /** Power-saving step on a slow phone (PRD §10). */
  saveLevel: SaveLevel;
  /** Average FPS while signing in minute 1 and minute 5, for the metric table. */
  fpsMin1: number | null;
  fpsMin5: number | null;
};

type Props = {
  /**
   * Called once per detection with One-Euro-smoothed landmarks and the video aspect ratio
   * (width / height), which `toFeatures` needs to make x and y comparable (DECISIONS #19).
   */
  onFrame?: (frame: HandFrame, aspect: number) => void;
  /** Face blendshapes every few frames (F13); null = no face in view. */
  onFace?: (blendshapes: Blendshapes | null, timestamp: number) => void;
  /** Load the face landmarker (Pengaturan > Ekspresi wajah); changing it restarts the detector. */
  face?: boolean;
  /** Emotion label drawn on the face box (F7 `EmotionBadge`); empty = box only. */
  faceLabel?: string;
};

const STAGE_TEXT: Record<LoadStage, string> = {
  download: 'Mengunduh model deteksi tangan…',
  init: 'Menyiapkan detektor… (pertama kali bisa sampai ±10 detik)',
  calibrate: 'Menyesuaikan dengan perangkat…',
};

/**
 * Longest side of the frame sent to the detector (DECISIONS #51). MediaPipe shrinks the frame to
 * 192 px for palm detection anyway; a smaller bitmap is cheaper to create, transfer and upload.
 * shortcut: fixed size, a far hand gets fewer pixels; raise it if far hands are missed.
 */
const DETECT_LONG_SIDE = 384;

/** The detector runs in a module worker; without Worker support the camera page cannot work. */
const WORKER_SUPPORTED = typeof Worker !== 'undefined';

const formatMs = (ms: number | null) => (ms === null ? 'gagal' : `${ms.toFixed(0)}ms`);
const formatSec = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const formatFps = (fps: number | null) => (fps === null ? '–' : fps.toFixed(0));

export default function CameraView({ onFrame, onFace, face = false, faceLabel = '' }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onFrameRef = useRef(onFrame);
  const onFaceRef = useRef(onFace);
  const faceLabelRef = useRef(faceLabel);
  const [status, setStatus] = useState<Status>(WORKER_SUPPORTED ? 'starting' : 'error');
  const [stage, setStage] = useState<LoadStage>('download');
  const [errorKind, setErrorKind] = useState<CameraErrorKind | 'model'>(
    WORKER_SUPPORTED ? 'unknown' : 'unsupported',
  );
  const [attempt, setAttempt] = useState(0);
  const [errorDetail, setErrorDetail] = useState('');
  const [stats, setStats] = useState<DebugStats>({
    fps: 0,
    detectMs: 0,
    delegate: '-',
    resolution: '-',
    loadInfo: '',
    targetFps: 0,
    saveLevel: 0,
    fpsMin1: null,
    fpsMin5: null,
  });
  const [hands, setHands] = useState(0);
  const debug = useSettingsStore((s) => s.debug);
  // Renderer name is part of the delegate cache key; computed once per mount.
  const [renderer] = useState(() => webglRendererName());

  useEffect(() => {
    onFrameRef.current = onFrame;
    onFaceRef.current = onFace;
    faceLabelRef.current = faceLabel;
  }, [onFrame, onFace, faceLabel]);

  useEffect(() => {
    if (!WORKER_SUPPORTED) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    // Camera and detector load in parallel; status is derived from both.
    let cameraReady = false;
    let detectorReady = false;
    let failed = false;
    const updateStatus = () => {
      if (cancelled || failed) return;
      setStatus(
        cameraReady && detectorReady ? 'running' : cameraReady ? 'loading-model' : 'starting',
      );
    };
    const fail = (kind: CameraErrorKind | 'model', detail = '') => {
      if (cancelled) return;
      failed = true;
      setErrorKind(kind);
      setErrorDetail(detail);
      setStatus('error');
    };

    // Frame pipeline state.
    let acceptingFrames = false; // worker asked for frames (calibrating or ready)
    let frameInFlight = false; // at most one frame at a time -> always the newest frame
    let lastVideoTime = -1;
    let lastSentAt = -Infinity;
    let lastHandAt = 0; // reset when the detector is ready, so the first seconds are not idle

    // Rendering state.
    const smoother = new HandSmoother();
    let target: HandFrame | null = null; // latest smoothed detection
    let faceBox: FaceBox | null = null; // latest face box (face runs every few frames)
    let display: HandFrame | null = null; // what is drawn, tweened toward target
    let lastRender = performance.now();

    // Debug stats.
    const meter = new FpsMeter();
    let delegateText = '-';
    let loadInfo = '';
    let detectMsAvg = 0;
    let lastUiUpdate = 0;
    let minutes: MinuteFps | null = null; // starts when the detector is ready

    // Slow phone: lower the camera, then the face cadence (PRD §10).
    const guard = new LowFpsGuard();
    const saveLoad = (level: SaveLevel) => {
      console.info('Low FPS: power-saving step', { level });
      if (level === 1) {
        stream
          ?.getVideoTracks()[0]
          ?.applyConstraints(LOW_VIDEO_CONSTRAINTS)
          .catch((err: unknown) => console.warn('Camera resolution not lowered', err));
      } else {
        const msg: ToWorker = { type: 'faceEvery', n: LOW_FPS_FACE_EVERY };
        worker.postMessage(msg);
      }
    };

    const cacheKey = delegateCacheKey(renderer, navigator.userAgent);
    const mountedAt = performance.now();
    let cameraMs: number | null = null; // includes the permission prompt on first visit
    let firstResultMs: number | null = null;

    // Start the detector immediately so the model downloads while the camera opens.
    const worker = new Worker(new URL('../workers/handDetector.worker.ts', import.meta.url), {
      type: 'module',
    });

    let resizeOk = true; // false once the browser rejects resize options (then send full frames)
    const grab = (video: HTMLVideoElement): Promise<ImageBitmap> => {
      const scale = Math.min(1, DETECT_LONG_SIDE / Math.max(video.videoWidth, video.videoHeight));
      if (!resizeOk || scale >= 1) return createImageBitmap(video);
      const opts: ImageBitmapOptions = {
        resizeWidth: Math.round(video.videoWidth * scale),
        resizeHeight: Math.round(video.videoHeight * scale),
        resizeQuality: 'low',
      };
      return createImageBitmap(video, opts).catch(() =>
        // Full size works but resized failed: the option is the problem, stop using it.
        createImageBitmap(video).then((bitmap) => {
          resizeOk = false;
          console.warn('createImageBitmap resize unsupported; sending full frames');
          return bitmap;
        }),
      );
    };

    const sendFrame = (video: HTMLVideoElement) => {
      frameInFlight = true;
      lastVideoTime = video.currentTime;
      const timestamp = performance.now();
      grab(video)
        .then((bitmap) => {
          if (cancelled) return bitmap.close();
          const msg: ToWorker = { type: 'frame', bitmap, timestamp };
          worker.postMessage(msg, [bitmap]);
        })
        .catch(() => {
          frameInFlight = false; // e.g. video not ready yet; retry next display frame
        });
    };

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;

      // Calibration is a benchmark: unthrottled. After that, rate-limit (DECISIONS #45).
      const interval = detectorReady ? detectIntervalMs(lastHandAt, now) : 0;
      if (
        acceptingFrames &&
        !frameInFlight &&
        video.currentTime !== lastVideoTime &&
        now - lastSentAt >= interval
      ) {
        lastSentAt = now;
        sendFrame(video);
      }

      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      const dt = now - lastRender;
      lastRender = now;
      if (target) {
        display = tweenHands(display, target, dt);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          drawHands(ctx, display, canvas.width, canvas.height);
          if (faceBox) drawFaceBox(ctx, faceBox, faceLabelRef.current, canvas.width, canvas.height);
        }
      }
    };

    worker.onmessage = (event: MessageEvent<FromWorker>) => {
      const msg = event.data;
      switch (msg.type) {
        case 'progress':
          if (!cancelled) setStage(msg.stage);
          break;
        case 'calibrating':
          acceptingFrames = true;
          frameInFlight = false;
          break;
        case 'skipped':
          frameInFlight = false;
          break;
        case 'ready': {
          frameInFlight = false;
          acceptingFrames = true;
          detectorReady = true;
          lastHandAt = performance.now();
          minutes = new MinuteFps(lastHandAt);
          if (!msg.cached) saveCachedDelegate(cacheKey, msg.delegate);
          const { GPU, CPU } = msg.benchmarkMs;
          if (msg.cached) {
            delegateText = `${msg.delegate} (tersimpan)`;
          } else {
            const cpuPart = CPU === null && msg.delegate === 'GPU' ? '' : ` / CPU ${formatMs(CPU)}`;
            delegateText = `${msg.delegate} (GPU ${formatMs(GPU)}${cpuPart})`;
          }
          const t = msg.timings;
          loadInfo = [
            cameraMs === null ? null : `kamera ${formatSec(cameraMs)}`,
            `unduh ${formatSec(t.downloadMs)}`,
            `siap ${formatSec(t.initMs)}`,
            msg.cached ? null : `kalibrasi ${formatSec(t.calibrateMs)}`,
          ]
            .filter(Boolean)
            .join(' · ');
          updateStatus();
          break;
        }
        case 'result': {
          frameInFlight = false;
          if (firstResultMs === null) {
            // The metric users feel: page open -> first hand detection.
            firstResultMs = performance.now() - mountedAt;
            loadInfo = `deteksi pertama ${formatSec(firstResultMs)} · ${loadInfo}`;
            console.info('First detection', { firstResultMs });
          }
          const frame = smoother.apply(toHandFrame(msg, msg.timestamp));
          target = frame;
          const handsNow = handCount(frame);
          if (handsNow > 0) lastHandAt = msg.timestamp;
          const v = videoRef.current;
          const aspect = v && v.videoHeight > 0 ? v.videoWidth / v.videoHeight : 1;
          onFrameRef.current?.(frame, aspect);
          if (msg.faceBox !== undefined) faceBox = msg.faceBox;
          if (msg.blendshapes !== undefined) onFaceRef.current?.(msg.blendshapes, msg.timestamp);

          detectMsAvg = detectMsAvg === 0 ? msg.detectMs : detectMsAvg * 0.9 + msg.detectMs * 0.1;
          const fps = meter.tick(msg.timestamp);
          const active = detectIntervalMs(lastHandAt, msg.timestamp) === 1000 / DETECT_FPS;
          if (active) minutes?.add(msg.timestamp, fps);
          if (guard.update(fps, active, msg.timestamp)) saveLoad(guard.level);
          if (msg.timestamp - lastUiUpdate > 250 && !cancelled) {
            // Throttle React updates; the canvas itself is drawn every display frame.
            lastUiUpdate = msg.timestamp;
            const video = videoRef.current;
            setHands(handsNow);
            setStats({
              targetFps: Math.round(1000 / detectIntervalMs(lastHandAt, msg.timestamp)),
              fps,
              detectMs: detectMsAvg,
              delegate: delegateText,
              resolution: video
                ? `${video.videoWidth}×${video.videoHeight}${resizeOk ? ` → ${DETECT_LONG_SIDE}` : ''}`
                : '-',
              loadInfo,
              saveLevel: guard.level,
              fpsMin1: minutes?.average(1) ?? null,
              fpsMin5: minutes?.average(5) ?? null,
            });
          }
          break;
        }
        case 'error':
          fail('model', msg.message);
          break;
      }
    };
    worker.onerror = (event) => {
      console.error('Hand detector worker crashed', event);
      fail('model', `worker: ${event.message || 'gagal dijalankan'}`);
    };
    const init: ToWorker = { type: 'init', preferred: loadCachedDelegate(cacheKey), face };
    worker.postMessage(init);

    const startCamera = async () => {
      try {
        stream = await openCamera();
        if (cancelled) return stopStream(stream);
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        if (cancelled) return;
        cameraReady = true;
        cameraMs = performance.now() - mountedAt;
        console.info('Camera ready', { cameraMs });
        updateStatus();
        rafId = requestAnimationFrame(loop);
      } catch (err) {
        if (cancelled) return;
        console.error('Camera failed to open', err);
        fail(err instanceof CameraError ? err.kind : 'unknown');
      }
    };

    void startCamera();

    // Hidden tab / locked screen: stop detecting and mute the camera; keep worker and model loaded
    // so coming back is instant (DECISIONS #45).
    const onVisibility = () => {
      const hidden = document.visibilityState === 'hidden';
      stream?.getVideoTracks().forEach((t) => (t.enabled = !hidden));
      cancelAnimationFrame(rafId);
      if (!hidden && cameraReady && !cancelled) rafId = requestAnimationFrame(loop);
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      cancelAnimationFrame(rafId);
      stopStream(stream);
      const close: ToWorker = { type: 'close' };
      worker.postMessage(close);
      worker.terminate();
    };
  }, [attempt, renderer, face]);

  const errorText =
    errorKind === 'model'
      ? 'Model deteksi tangan gagal dimuat. Periksa koneksi internet, lalu coba lagi.'
      : cameraErrorMessage(errorKind);

  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      {/* Video and overlay are mirrored together so the user sees a selfie view. */}
      <video
        ref={videoRef}
        className="absolute inset-0 h-full w-full -scale-x-100 object-cover"
        playsInline
        muted
        autoPlay
      />
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full -scale-x-100 object-cover"
        aria-hidden="true"
      />

      {status === 'running' && (
        <div className="absolute top-3 left-3 rounded-full bg-black/60 px-3 py-1 text-sm text-white">
          {hands === 0 ? 'Tangan tidak terlihat' : `${hands} tangan terdeteksi`}
        </div>
      )}

      {debug && status === 'running' && (
        <div className="absolute top-3 right-3 rounded bg-black/70 px-2 py-1 text-right font-mono text-sm leading-tight text-lime-300">
          <div>
            {stats.fps.toFixed(0)} FPS deteksi (target {stats.targetFps})
          </div>
          <div>deteksi {stats.detectMs.toFixed(0)} ms</div>
          <div>
            menit 1: {formatFps(stats.fpsMin1)} · menit 5: {formatFps(stats.fpsMin5)}
          </div>
          {stats.saveLevel > 0 && (
            <div className="text-amber-300">
              hemat: kamera 480×360{stats.saveLevel === 2 ? ` · wajah /${LOW_FPS_FACE_EVERY}` : ''}
            </div>
          )}
          <div>{stats.delegate}</div>
          <div>{stats.resolution}</div>
          <div className="text-xs text-slate-300">{stats.loadInfo}</div>
          <div className="max-w-56 truncate text-xs text-slate-300">{renderer}</div>
        </div>
      )}

      {(status === 'starting' || status === 'loading-model') && (
        <div
          role="status"
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 p-6 text-center text-lg text-white"
        >
          {status === 'starting' ? 'Membuka kamera…' : STAGE_TEXT[stage]}
          {status === 'starting' && (
            <span className="text-base text-slate-300">
              Video hanya diproses di HP ini dan tidak dikirim ke mana pun.
            </span>
          )}
        </div>
      )}

      {status === 'error' && (
        <div
          role="alert"
          className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-slate-900 p-6 text-center"
        >
          <p className="text-lg text-white">{errorText}</p>
          {/* Technical cause, so a phone user can report it (no console on iOS without a Mac). */}
          {errorDetail && (
            <p className="max-w-full font-mono text-sm break-words text-slate-400">{errorDetail}</p>
          )}
          <button
            type="button"
            onClick={() => {
              setStatus('starting');
              setAttempt((n) => n + 1);
            }}
            className="min-h-12 rounded-xl bg-sky-500 px-6 text-lg font-semibold text-slate-950 active:bg-sky-400"
          >
            Coba lagi
          </button>
        </div>
      )}
    </div>
  );
}
