import { describe, expect, it } from 'vitest';
import { LOW_FPS_MS, LowFpsGuard } from './lowFps';

/** Feed `fps` every 100 ms from `from` to `to` (inclusive); returns the times the level rose. */
function feed(guard: LowFpsGuard, fps: number, from: number, to: number, active = true) {
  const rises: number[] = [];
  for (let t = from; t <= to; t += 100) if (guard.update(fps, active, t)) rises.push(t);
  return rises;
}

describe('LowFpsGuard', () => {
  it('stays normal while FPS is at least 12', () => {
    const guard = new LowFpsGuard();
    expect(feed(guard, 12, 0, 10_000)).toEqual([]);
    expect(guard.level).toBe(0);
  });

  it('lowers the camera after 3 s below 12, then the face after 3 s more', () => {
    const guard = new LowFpsGuard();
    expect(feed(guard, 8, 0, LOW_FPS_MS)).toEqual([LOW_FPS_MS]);
    expect(guard.level).toBe(1);
    expect(feed(guard, 8, LOW_FPS_MS + 100, 2 * LOW_FPS_MS + 100)).toEqual([2 * LOW_FPS_MS + 100]);
    expect(guard.level).toBe(2);
    expect(feed(guard, 1, 7000, 20_000)).toEqual([]); // no level past 2
  });

  it('a recovery inside the 3 s restarts the count', () => {
    const guard = new LowFpsGuard();
    feed(guard, 8, 0, 2900);
    guard.update(15, true, 3000);
    expect(feed(guard, 8, 3100, 6000)).toEqual([]);
    expect(guard.level).toBe(0);
  });

  it('does not count a pause in the samples (hidden tab) as low time', () => {
    const guard = new LowFpsGuard();
    guard.update(8, true, 0);
    expect(guard.update(1, true, 60_000)).toBe(false);
    expect(guard.level).toBe(0);
  });

  it('ignores the idle rate without a hand', () => {
    const guard = new LowFpsGuard();
    expect(feed(guard, 5, 0, 10_000, false)).toEqual([]);
    expect(guard.level).toBe(0);
  });
});
