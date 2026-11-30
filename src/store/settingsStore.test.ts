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
