import { describe, expect, it } from 'vitest';
import { DETECT_FPS, IDLE_AFTER_MS, IDLE_FPS, detectIntervalMs } from './detectRate';

describe('detectIntervalMs', () => {
  it('runs at the active rate while a hand was seen recently', () => {
    expect(detectIntervalMs(1000, 1000)).toBe(1000 / DETECT_FPS);
    expect(detectIntervalMs(1000, 1000 + IDLE_AFTER_MS - 1)).toBe(1000 / DETECT_FPS);
  });

  it('drops to the idle rate once no hand was seen for IDLE_AFTER_MS', () => {
    expect(detectIntervalMs(1000, 1000 + IDLE_AFTER_MS)).toBe(1000 / IDLE_FPS);
  });

  it('keeps enough frames for the 15 fps sign window (DECISIONS #37)', () => {
    expect(DETECT_FPS).toBeGreaterThan(15);
    expect(IDLE_FPS).toBeLessThan(DETECT_FPS);
  });
});
