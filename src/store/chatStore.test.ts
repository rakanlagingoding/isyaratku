import { beforeEach, describe, expect, it } from 'vitest';
import { useChatStore } from './chatStore';

const store = () => useChatStore.getState();

beforeEach(() => useChatStore.setState({ messages: [] }));

describe('chatStore', () => {
  it('adds messages in order with an id and a timestamp', () => {
    store().add('signer', 'Saya sudah makan.');
    store().add('speaker', ' oke ');
    const { messages } = store();
    expect(messages.map((m) => [m.from, m.text])).toEqual([
      ['signer', 'Saya sudah makan.'],
      ['speaker', 'oke'],
    ]);
    expect(messages[0]?.id).not.toBe(messages[1]?.id);
    expect(Number.isNaN(Date.parse(messages[0]?.createdAt ?? ''))).toBe(false);
  });

  it('ignores blank text', () => {
    store().add('speaker', '   ');
    expect(store().messages).toHaveLength(0);
  });

  it('clear empties the history', () => {
    store().add('signer', 'Halo.');
    store().clear();
    expect(store().messages).toEqual([]);
  });
});
