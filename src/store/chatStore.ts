import { create } from 'zustand';
import type { ChatMessage } from '../types';

// F8 conversation history. In memory only: kept while switching pages, gone on reload ("selama sesi").
type ChatState = {
  messages: ChatMessage[];
  add: (from: ChatMessage['from'], text: string) => void;
  clear: () => void;
};

export const useChatStore = create<ChatState>()((set) => ({
  messages: [],
  add: (from, text) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const message: ChatMessage = {
      id: crypto.randomUUID(),
      from,
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    set((s) => ({ messages: [...s.messages, message] }));
  },
  clear: () => set({ messages: [] }),
}));
