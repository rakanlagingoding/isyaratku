import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ConfidenceHint from './ConfidenceHint';

describe('ConfidenceHint', () => {
  it('asks to hold steadier below the threshold', () => {
    render(<ConfidenceHint label="R" confidence={0.58} threshold={0.8} />);
    expect(screen.getByText('58% — tahan lebih stabil')).toBeInTheDocument();
  });

  it('is not a live region: it changes every frame and would flood screen readers', () => {
    const { container } = render(<ConfidenceHint label="R" confidence={0.58} threshold={0.8} />);
    expect(container.querySelector('[aria-live]')).toBeNull();
  });

  it('shows the letter and confidence at or above the threshold', () => {
    render(<ConfidenceHint label="R" confidence={0.92} threshold={0.8} />);
    expect(screen.getByText('R 92%')).toBeInTheDocument();
  });

  it('word mode: asks to pause once confident, so the word gets locked', () => {
    render(<ConfidenceHint label="MAKAN" confidence={0.92} threshold={0.8} pause />);
    expect(screen.getByText('MAKAN 92% — berhenti sejenak')).toBeInTheDocument();
  });

  it('word mode: asks for a clearer sign below the threshold', () => {
    render(<ConfidenceHint label="MAKAN" confidence={0.58} threshold={0.8} pause />);
    expect(screen.getByText('58% — peragakan lebih jelas')).toBeInTheDocument();
  });
});
