import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import MicButton from './MicButton';

const setup = (props: Partial<Parameters<typeof MicButton>[0]> = {}) => {
  const onStart = vi.fn();
  const onStop = vi.fn();
  const all = { supported: true, listening: false, onStart, onStop, ...props };
  const view = render(<MicButton {...all} />);
  return { onStart, onStop, view, all };
};

describe('MicButton (F8 hold to talk)', () => {
  it('starts on press and stops on release', () => {
    const { onStart, onStop, view, all } = setup();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Tahan untuk bicara' }));
    expect(onStart).toHaveBeenCalledOnce();
    view.rerender(<MicButton {...all} listening />);
    const button = screen.getByRole('button', { name: 'Mendengarkan…' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    fireEvent.pointerUp(button);
    expect(onStop).toHaveBeenCalledOnce();
  });

  it('stops when the pointer is cancelled or leaves', () => {
    const { onStop } = setup({ listening: true });
    const button = screen.getByRole('button');
    fireEvent.pointerCancel(button);
    fireEvent.pointerLeave(button);
    expect(onStop).toHaveBeenCalledTimes(2);
  });

  it('does nothing on release while idle', () => {
    const { onStop } = setup();
    fireEvent.pointerUp(screen.getByRole('button'));
    expect(onStop).not.toHaveBeenCalled();
  });

  it('can be held with the keyboard', () => {
    const { onStart, onStop, view, all } = setup();
    const button = screen.getByRole('button');
    fireEvent.keyDown(button, { key: ' ' });
    fireEvent.keyDown(button, { key: ' ', repeat: true });
    expect(onStart).toHaveBeenCalledOnce();
    view.rerender(<MicButton {...all} listening />);
    fireEvent.keyUp(screen.getByRole('button'), { key: ' ' });
    expect(onStop).toHaveBeenCalledOnce();
  });

  it('is unavailable without speech recognition and says why', () => {
    const { onStart } = setup({ supported: false });
    const button = screen.getByRole('button');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText(/tidak mendukung pengenalan suara/)).toBeInTheDocument();
    fireEvent.pointerDown(button);
    expect(onStart).not.toHaveBeenCalled();
  });
});
