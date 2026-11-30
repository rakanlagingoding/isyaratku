import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ModeToggle from './ModeToggle';

describe('ModeToggle', () => {
  it('shows the current mode and switches', () => {
    const onChange = vi.fn();
    render(<ModeToggle mode="letters" signsReady onChange={onChange} />);
    expect(screen.getByRole('radio', { name: 'Abjad' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('radio', { name: 'Kata' }));
    expect(onChange).toHaveBeenCalledWith('signs');
  });

  it('keeps Kata focusable but unavailable without the signs model', () => {
    const onChange = vi.fn();
    render(<ModeToggle mode="letters" signsReady={false} onChange={onChange} />);
    const kata = screen.getByRole('radio', { name: /Model kata belum ada/ });
    expect(kata).toHaveAttribute('aria-disabled', 'true');
    expect(kata).not.toBeDisabled();
    fireEvent.click(kata);
    expect(onChange).not.toHaveBeenCalled();
  });
});
