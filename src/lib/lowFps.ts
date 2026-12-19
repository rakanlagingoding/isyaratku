// Power-saving steps when the phone cannot keep up (PRD §10): if detection stays below LOW_FPS for
// LOW_FPS_MS, first lower the camera to 480×360, then run the face every LOW_FPS_FACE_EVERY detections.
// Steps never undo within a session: going back up would make a struggling phone oscillate.

export const LOW_FPS = 12;
export const LOW_FPS_MS = 3000;
export const LOW_FPS_FACE_EVERY = 5;
/** Samples further apart than this mean detection was stopped (hidden tab), not slow. */
const SAMPLE_GAP_MS = 1000;

/** 0 = normal, 1 = camera 480×360, 2 = also face every LOW_FPS_FACE_EVERY detections. */
export type SaveLevel = 0 | 1 | 2;

export class LowFpsGuard {
  level: SaveLevel = 0;
  private lowSince: number | null = null;
  private lastAt = -Infinity;

  /**
   * Feed the current detection FPS. `active` = the detector is fed at full rate; the idle rate
   * without a hand (DECISIONS #45) is slow by design and never counts. Returns true when the level rose.
   */
  update(fps: number, active: boolean, now: number): boolean {
    if (now - this.lastAt > SAMPLE_GAP_MS) this.lowSince = null;
    this.lastAt = now;
    if (this.level === 2 || !active || fps >= LOW_FPS) {
      this.lowSince = null;
      return false;
    }
    if (this.lowSince === null) {
      this.lowSince = now;
      return false;
    }
    if (now - this.lowSince < LOW_FPS_MS) return false;
    this.level = (this.level + 1) as SaveLevel;
    this.lowSince = null; // the next step needs another LOW_FPS_MS, so the previous one can take effect
    return true;
  }
}
