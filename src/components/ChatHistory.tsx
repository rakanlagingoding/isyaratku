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
      <div role="log" aria-live="polite" className="py-4 text-center text-base text-sub">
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
            className={`appear max-w-[85%] rounded-[22px] px-4 py-2 ${
              signer
                ? 'origin-bottom-right self-end bg-tint text-white'
                : 'origin-bottom-left self-start bg-fill'
            }`}
          >
            <span className={`block text-xs ${signer ? 'text-white' : 'text-sub'}`}>
              {signer ? 'Isyarat' : 'Suara'}
            </span>
            <span className="block text-2xl font-semibold">{m.text}</span>
          </li>
        );
      })}
    </ol>
  );
}
