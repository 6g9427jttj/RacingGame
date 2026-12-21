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

export const lerp = (a, b, t) => a + (b - a) * t;

/** Positive modulo (JavaScript's % keeps the sign of the dividend). */
export const mod = (n, m) => ((n % m) + m) % m;

/** Small deterministic random generator (mulberry32): the same seed always gives the same sequence. */
export function createRng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
