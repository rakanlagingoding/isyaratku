// The same Supertonic voice, made by our own server (api/speak.ts) and played here, for devices that
// cannot hold the model (DECISIONS #62). Nothing is downloaded except one small WAV per sentence.

import type { VoiceGender } from '../types';

/** An idle server instance is shut down; after this long without a reply, warm it up again first. */
export const WARM_MS = 4 * 60_000;
/** Measured 4.4 s for 12 words and 6.4 s for 20; longer waits feel broken, so the phone voice speaks. */
export const SERVER_VOICE_TIMEOUT_MS = 10_000;

let warmUntil = 0;
let warming = false;

export const isServerVoiceReady = (now = Date.now()) => now < warmUntil;

/** Loads the model on the server. The phone voice speaks until this is done. */
export async function warmServerVoice(fetchImpl: typeof fetch = fetch): Promise<void> {
  if (warming || isServerVoiceReady()) return;
  warming = true;
  try {
    const res = await fetchImpl('/api/speak');
    if (res.ok) warmUntil = Date.now() + WARM_MS;
  } catch {
    // Offline: stays cold, so the phone voice is used; the next sentence tries again.
  } finally {
    warming = false;
  }
}

/** WAV audio for `text`. Throws on failure or abort; the caller then uses the phone voice. */
export async function synthServer(
  text: string,
  voice: VoiceGender,
  speed: number,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<Blob> {
  try {
    const res = await fetchImpl('/api/speak', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, voice, speed }),
      signal,
    });
    if (!res.ok) throw new Error(`speak HTTP ${res.status}`);
    const wav = await res.blob();
    warmUntil = Date.now() + WARM_MS;
    return wav;
  } catch (err) {
    // Cold after a failure or timeout, so later sentences do not wait too. A sentence replaced by a
    // newer one is also aborted, but says nothing about the server.
    const timedOut = (signal.reason as Error | undefined)?.name === 'TimeoutError';
    if (!signal.aborted || timedOut) warmUntil = 0;
    throw err;
  }
}
