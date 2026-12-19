import { describe, expect, it } from 'vitest';
import { HandMotion } from './motion';
import type { HandFrame, Point3 } from '../types';

const hand = (x: number, y = 0.5): Point3[] => Array.from({ length: 21 }, () => ({ x, y, z: 0 }));
const frame = (
  timestamp: number,
  left: Point3[] | null,
  right: Point3[] | null = null,
): HandFrame => ({
  timestamp,
  left,
  right,
});

describe('HandMotion', () => {
  it('measures image heights per second, x scaled by the aspect ratio', () => {
    const m = new HandMotion();
    m.update(frame(0, hand(0.5)), 1);
    expect(m.update(frame(100, hand(0.5, 0.6)), 1)).toBeCloseTo(1); // 0.1 in 0.1 s
    expect(m.update(frame(200, hand(0.6, 0.6)), 2)).toBeCloseTo(2); // 0.1 × aspect 2 in 0.1 s
  });

  it('a still hand has speed 0; no hands is 0', () => {
    const m = new HandMotion();
    m.update(frame(0, hand(0.5)), 1);
    expect(m.update(frame(50, hand(0.5)), 1)).toBe(0);
    expect(m.update(frame(100, null), 1)).toBe(0);
  });

  it('a hand appearing or disappearing counts as movement', () => {
    const m = new HandMotion();
    expect(m.update(frame(0, hand(0.5)), 1)).toBe(Infinity); // first frame
    expect(m.update(frame(50, hand(0.5), hand(0.2)), 1)).toBe(Infinity);
    expect(m.update(frame(100, null, hand(0.2)), 1)).toBe(Infinity);
  });

  it('reports the faster of two hands', () => {
    const m = new HandMotion();
    m.update(frame(0, hand(0.5), hand(0.2)), 1);
    expect(m.update(frame(100, hand(0.5), hand(0.25)), 1)).toBeCloseTo(0.5);
  });
});
