import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import TranslationText from './TranslationText';

describe('TranslationText (F7)', () => {
  it('underlines only the words the translator added', () => {
    const { container } = render(
      <TranslationText
        sentence="Mereka sudah pulang ke rumah."
        glosses={['MEREKA', 'PULANG', 'RUMAH', 'SUDAH']}
      />,
    );
    expect([...container.querySelectorAll('u')].map((u) => u.textContent)).toEqual(['ke']);
    expect(container.querySelector('p')).toHaveTextContent('Mereka sudah pulang ke rumah.');
    expect(screen.getByText(/kata tambahan penerjemah/)).toBeInTheDocument();
  });

  it('shows no underline and no legend when nothing was added', () => {
    const { container } = render(
      <TranslationText sentence="Saya sudah makan." glosses={['SAYA', 'MAKAN', 'SUDAH']} />,
    );
    expect(container.querySelector('u')).toBeNull();
    expect(screen.queryByText(/kata tambahan penerjemah/)).toBeNull();
  });

  it('shows the plain sentence when the source glosses are unknown', () => {
    const { container } = render(<TranslationText sentence="Halo." glosses={[]} />);
    expect(container.querySelector('u')).toBeNull();
    expect(container).toHaveTextContent('Halo.');
  });
});
