/** Original festival scenery at the existing English Bay show centre.
 * Stage metres, +X audience right, +Z toward the beach, sea level y=0.1.
 * The two-part silhouette follows the 2016 VocalEye barge visit. */
export const BARGE: [number, number] = [-123.1514, 49.2822];
export const BARGE_YAW = 2.3;
export const BARGE_LENGTH = 122;
export const BARGE_WIDTH = 15.24;
export const DECK_Y = 2.35;
export const PAD_X = [-48, -36, -24, -12, 0, 12, 24, 36, 48] as const;
export const PAD_Y = 3.05;

/** Score x describes the desired spread in the sky. Snap a separate
 * origin to the deck, including all low effects and custom sequences. */
export function deckMark(x: number) {
  const half = (PAD_X.length - 1) / 2;
  return Math.round(half + half * Math.max(-1, Math.min(1, x / 215)));
}
