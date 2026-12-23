// Driving feel settings. One object holds every number that shapes how the car drives; the car reads
// it live, the tuning panel edits it, and only the values you changed are remembered on the device.

import { storage } from '../core/storage.js';
import { CAR_DEFAULTS } from './car.js';
import { ChaseCameraDefaults } from './camera.js';

export const TUNING_DEFAULTS = Object.freeze({
  ...CAR_DEFAULTS,
  cameraLag: ChaseCameraDefaults.lag,
  cameraYawLag: ChaseCameraDefaults.yawLag,
  viewFollow: ChaseCameraDefaults.follow, // how much of the car's turning the view takes over
});

const KEY = 'car.tuning';

export function loadTuning() {
  const saved = storage.get(KEY, {}) ?? {};
  const tuning = { ...TUNING_DEFAULTS };
  for (const [key, fallback] of Object.entries(TUNING_DEFAULTS)) {
    if (typeof saved[key] === typeof fallback && (typeof fallback !== 'number' || Number.isFinite(saved[key]))) {
      tuning[key] = saved[key];
    }
  }
  return tuning;
}

/** Remembers only what differs from the defaults, so improved defaults still reach everyone. */
export function saveTuning(tuning) {
  const changed = {};
  for (const [key, fallback] of Object.entries(TUNING_DEFAULTS)) {
    if (tuning[key] !== fallback) changed[key] = tuning[key];
  }
  if (Object.keys(changed).length === 0) storage.remove(KEY);
  else storage.set(KEY, changed);
}

export function resetTuning(tuning) {
  Object.assign(tuning, TUNING_DEFAULTS);
  storage.remove(KEY);
}
