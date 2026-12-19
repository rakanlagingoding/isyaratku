/** Frames-per-second meter over a sliding time window. */
export class FpsMeter {
  private readonly windowMs: number;
  private stamps: number[] = [];

  constructor(windowMs = 1000) {
    this.windowMs = windowMs;
  }

  /** Record a frame at time `now` (ms) and return the current FPS. */
  tick(now: number): number {
    this.stamps.push(now);
    const cutoff = now - this.windowMs;
    while (this.stamps.length > 0 && (this.stamps[0] ?? 0) <= cutoff) this.stamps.shift();
    return (this.stamps.length * 1000) / this.windowMs;
  }

  reset(): void {
    this.stamps = [];
  }
}

/**
 * Average FPS per minute since `start`, for the metric table (PROGRESS: FPS minute 1 vs minute 5;
 * a drop shows thermal throttling). Only samples taken while signing should be added.
 */
export class MinuteFps {
  private readonly start: number;
  private sums = new Map<number, { total: number; n: number }>();

  constructor(start: number) {
    this.start = start;
  }

  add(now: number, fps: number): void {
    const minute = Math.floor((now - this.start) / 60_000) + 1;
    const s = this.sums.get(minute) ?? { total: 0, n: 0 };
    s.total += fps;
    s.n += 1;
    this.sums.set(minute, s);
  }

  /** Average FPS in minute `minute` (1-based); null = no samples yet. */
  average(minute: number): number | null {
    const s = this.sums.get(minute);
    return s ? s.total / s.n : null;
  }
}
