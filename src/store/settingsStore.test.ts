import { describe, expect, it } from 'vitest';
import { THRESHOLD_DEFAULT, useSettingsStore } from './settingsStore';

const store = () => useSettingsStore.getState();

describe('settingsStore threshold (F11)', () => {
  it('defaults to the PRD value', () => {
    expect(store().threshold).toBe(THRESHOLD_DEFAULT);
  });

  it('keeps the threshold inside 0.5–0.95', () => {
    store().setThreshold(0.7);
    expect(store().threshold).toBe(0.7);
    store().setThreshold(0.2);
    expect(store().threshold).toBe(0.5);
    store().setThreshold(1);
    expect(store().threshold).toBe(0.95);
    store().setThreshold(Number.NaN);
    expect(store().threshold).toBe(THRESHOLD_DEFAULT);
  });
});

describe('settingsStore face (F11, F13)', () => {
  it('turns face expression on by default and can switch it off', () => {
    expect(store().faceEnabled).toBe(true);
    store().setFaceEnabled(false);
    expect(store().faceEnabled).toBe(false);
    store().setFaceEnabled(true);
  });

  it('stores and clears the neutral-face calibration', () => {
    expect(store().faceBaseline).toBeNull();
    store().setFaceBaseline({ browInnerUp: 0.3 });
    expect(store().faceBaseline).toEqual({ browInnerUp: 0.3 });
    store().setFaceBaseline(null);
    expect(store().faceBaseline).toBeNull();
  });
});
