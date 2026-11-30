// Hand speed from raw landmarks, used to find the pause between two signs (DECISIONS #51).
// The model's features are normalized per hand, so moving the whole hand is invisible there;
// the image-space landmarks keep it.

import type { HandFrame, Point3 } from '../types';

/**
 * Below this speed (image heights per second, mean over the 21 points) a hand counts as still.
 * shortcut: a fixed guess for a smoothed hand held in place; tune it with the Mode debug readout.
 */
export const STILL_SPEED = 0.25;

function meanShift(a: Point3[], b: Point3[], aspect: number): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const p = a[i];
    const q = b[i];
    if (!p || !q) continue;
    sum += Math.hypot((p.x - q.x) * aspect, p.y - q.y); // x scaled so both axes use image height
  }
  return sum / a.length;
}

/** Tracks the speed of the fastest hand between consecutive frames. */
export class HandMotion {
  private prev: HandFrame | null = null;

  /**
   * Speed of the fastest hand since the previous frame. A hand that just appeared or disappeared
   * is movement (Infinity); no hands at all = 0.
   */
  update(frame: HandFrame, aspect: number): number {
    const prev = this.prev;
    this.prev = frame;
    if (!frame.left && !frame.right) return 0;
    if (!prev) return Infinity;
    const dt = (frame.timestamp - prev.timestamp) / 1000;
    if (dt <= 0) return 0;
    let speed = 0;
    for (const side of ['left', 'right'] as const) {
      const a = frame[side];
      const b = prev[side];
      if (!a && !b) continue;
      if (!a || !b) return Infinity;
      speed = Math.max(speed, meanShift(a, b, aspect) / dt);
    }
    return speed;
  }

  reset(): void {
    this.prev = null;
  }
}
