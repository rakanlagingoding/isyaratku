import { useEffect, useRef } from 'react';
import type { ChatMessage } from '../types';

type Props = { messages: ChatMessage[] };

/** F8 chat bubbles: signer (sign → voice) on the right, speaker (voice → text) on the left. */
export default function ChatHistory({ messages }: Props) {
  const endRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' }); // jsdom has no scrollIntoView
  }, [messages.length]);

  if (messages.length === 0) {
    return (
      <div role="log" aria-live="polite" className="py-4 text-center text-base text-slate-400">
        Belum ada percakapan.
      </div>
    );
  }
  return (
    <ol role="log" aria-live="polite" className="flex flex-col gap-2">
      {messages.map((m, i) => {
        const signer = m.from === 'signer';
        return (
          <li
            key={m.id}
            ref={i === messages.length - 1 ? endRef : undefined}
            className={`max-w-[85%] rounded-2xl px-4 py-2 ${
              signer ? 'self-end bg-sky-600 text-white' : 'self-start bg-slate-700 text-white'
            }`}
          >
            <span className="block text-xs text-slate-200">{signer ? 'Isyarat' : 'Suara'}</span>
            <span className="block text-2xl font-semibold">{m.text}</span>
          </li>
        );
      })}
    </ol>
  );
}
