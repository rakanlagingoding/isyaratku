import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import SettingsPage from './SettingsPage';
import { THRESHOLD_DEFAULT, useSettingsStore } from '../store/settingsStore';

beforeEach(() => useSettingsStore.getState().setThreshold(THRESHOLD_DEFAULT));

describe('SettingsPage threshold (F11)', () => {
  it('sets the confidence threshold within 50–95%', () => {
    render(<SettingsPage />);
    const slider = screen.getByRole('slider', { name: /Ambang keyakinan/ });
    expect(slider).toHaveAttribute('min', '0.5');
    expect(slider).toHaveAttribute('max', '0.95');
    expect(screen.getByText('80%')).toBeInTheDocument();
    fireEvent.change(slider, { target: { value: '0.65' } });
    expect(useSettingsStore.getState().threshold).toBe(0.65);
    expect(screen.getByText('65%')).toBeInTheDocument();
  });
});
