// The steering choices offered on the main menu. Pure logic (no DOM).

export const HANDLINGS = Object.freeze({
  direct: Object.freeze({ title: 'Direct', hint: 'Tilt to move across the road. Hold the tilt through bends.' }),
  classic: Object.freeze({ title: 'Classic', hint: 'Tilt turns the wheel. Tilt back to straighten the car.' }),
});

export const SENSITIVITIES = Object.freeze([
  Object.freeze({ title: 'Low', value: 0.75 }),
  Object.freeze({ title: 'Normal', value: 1 }),
  Object.freeze({ title: 'High', value: 1.35 }),
]);

export const nextHandling = (handling) => (handling === 'direct' ? 'classic' : 'direct');

/** The name of a tilt sensitivity; 'Custom' for one set in the tilt lab that is none of the three. */
export function sensitivityName(value) {
  return SENSITIVITIES.find((level) => Math.abs(level.value - value) < 0.01)?.title ?? 'Custom';
}

/** The level after the current one, going round (a custom value goes to Normal). */
export function nextSensitivity(value) {
  const index = SENSITIVITIES.findIndex((level) => Math.abs(level.value - value) < 0.01);
  return index < 0 ? 1 : SENSITIVITIES[(index + 1) % SENSITIVITIES.length].value;
}
