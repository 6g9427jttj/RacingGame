// Small math helpers shared across modules.

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Wraps any angle in degrees into the range [-180, 180). */
export function wrap180(angle) {
  return ((((angle + 180) % 360) + 360) % 360) - 180;
}

/** Moves `current` toward `target` by at most `maxDelta` (never overshoots). */
export function approach(current, target, maxDelta) {
  if (current < target) return Math.min(target, current + maxDelta);
  return Math.max(target, current - maxDelta);
}
