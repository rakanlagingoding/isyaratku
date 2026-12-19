import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LearnPage from './LearnPage';
import vocab from '../data/vocab.json';

const hand = [Array(63).fill(0)];
const clips = Object.fromEntries(
  vocab.signs.map((s) => [
    s,
    { source: 'mendeley', body: [Array(14).fill(0)], hands: [null, hand] },
  ]),
);
const ok = () => Promise.resolve(new Response(JSON.stringify({ fps: 15, scale: 200, clips })));

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('LearnPage', () => {
  it('lists every camera sign and shows the chosen one with its source', async () => {
    vi.stubGlobal('fetch', vi.fn(ok));
    render(<LearnPage />);
    expect(screen.getAllByRole('listitem')).toHaveLength(vocab.signs.length - 1);
    fireEvent.click(screen.getByRole('button', { name: 'terima kasih' }));
    expect(
      await screen.findByRole('img', { name: 'Peragaan isyarat terima kasih' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/CC BY 4.0/)).toBeInTheDocument();
  });

  it('offers a retry when the clips cannot be loaded', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('offline')).mockImplementation(ok);
    vi.stubGlobal('fetch', fetchMock);
    render(<LearnPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Coba lagi' }));
    expect(await screen.findByRole('img')).toBeInTheDocument();
  });
});
