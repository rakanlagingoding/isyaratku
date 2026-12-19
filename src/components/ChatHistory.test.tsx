import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ChatHistory from './ChatHistory';
import type { ChatMessage } from '../types';

const msg = (from: ChatMessage['from'], text: string, id: string): ChatMessage => ({
  id,
  from,
  text,
  createdAt: '2026-11-30T10:00:00.000Z',
});

describe('ChatHistory (F8)', () => {
  it('renders a bubble per message, labelled by who said it', () => {
    render(
      <ChatHistory
        messages={[msg('signer', 'Saya sudah makan.', '1'), msg('speaker', 'oke', '2')]}
      />,
    );
    expect(screen.getByRole('log')).toBeInTheDocument();
    expect(screen.getByText('Saya sudah makan.')).toBeInTheDocument();
    expect(screen.getByText('oke')).toBeInTheDocument();
    expect(screen.getByText('Isyarat')).toBeInTheDocument();
    expect(screen.getByText('Suara')).toBeInTheDocument();
  });

  it('shows an empty state', () => {
    render(<ChatHistory messages={[]} />);
    expect(screen.getByText('Belum ada percakapan.')).toBeInTheDocument();
  });
});
