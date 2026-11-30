// How often camera frames go to the hand detector (DECISIONS #45). Running as fast as the display
// wastes GPU/CPU: the sign model samples only 15 fps (DECISIONS #37), and a phone that works flat out
// heats up and throttles after a few minutes. With no hand in view the rate drops further.

/** Active rate: above the 15 fps sign window so rAF jitter never starves it. */
export const DETECT_FPS = 20;
/** Rate after IDLE_AFTER_MS without a hand: still fast enough to notice a hand within ~0.2 s. */
export const IDLE_FPS = 5;
/** Longer than the sign sentence gap (1 s), so idling never cuts a sentence short. */
export const IDLE_AFTER_MS = 1500;

/** Minimum time between two frames sent to the detector. */
export function detectIntervalMs(lastHandAt: number, now: number): number {
  return now - lastHandAt >= IDLE_AFTER_MS ? 1000 / IDLE_FPS : 1000 / DETECT_FPS;
}
