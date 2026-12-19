import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { localVoiceStore } from '../lib/localVoice';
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

describe('SettingsPage voice (F11, DECISIONS #60)', () => {
  afterEach(() => act(() => localVoiceStore.setState({ status: 'checking' })));

  it('offers the local voice first and the phone voice second, with no AI voice', () => {
    localVoiceStore.setState({ status: 'ready' });
    render(<SettingsPage />);
    expect(screen.getByRole('radio', { name: /Suara IsyaratKu/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Suara HP/ })).not.toBeChecked();
    expect(screen.queryByText(/Suara AI/)).toBeNull();
  });

  it('says the sentence goes to our server on a device without the model', () => {
    localVoiceStore.setState({ status: 'unsupported' });
    render(<SettingsPage />);
    expect(screen.getByRole('radio', { name: /Suara IsyaratKu/ })).toBeChecked();
    expect(screen.getByText(/dikirim ke server IsyaratKu/)).toBeInTheDocument();
  });
});
