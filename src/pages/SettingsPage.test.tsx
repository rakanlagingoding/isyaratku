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

describe('SettingsPage face expression (F11, F13)', () => {
  it('switches face expression on and off', () => {
    useSettingsStore.getState().setFaceEnabled(true);
    render(<SettingsPage />);
    const toggle = screen.getByRole('checkbox', { name: /Ekspresi wajah/ });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(useSettingsStore.getState().faceEnabled).toBe(false);
    useSettingsStore.getState().setFaceEnabled(true);
  });

  it('shows the calibration status and can clear it', () => {
    useSettingsStore.getState().setFaceBaseline({ browInnerUp: 0.3 });
    render(<SettingsPage />);
    expect(screen.getByText(/Sudah dikalibrasi/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hapus kalibrasi' }));
    expect(useSettingsStore.getState().faceBaseline).toBeNull();
    expect(screen.getByText(/Belum dikalibrasi/)).toBeInTheDocument();
  });
});
