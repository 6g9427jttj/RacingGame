// Saving and loading the tilt settings (sensitivity, dead zone, ...) on the device.
//
// Only the values the player changed are stored, plus a version number. That way a change to the
// defaults reaches everybody who never touched that setting. Older saves (from before the version
// number existed) stored every value, including the ones nobody had touched, so those are
// reduced to what differs from the defaults of that time.

export const TILT_SETTINGS_KEY = 'tilt.settings';
export const TILT_SETTINGS_VERSION = 2;

/** The defaults of version 1, when every value used to be saved. */
const LEGACY_DEFAULTS = Object.freeze({
  sensitivity: 1,
  maxAngle: 30,
  deadZone: 2,
  curve: 1.2,
  smoothing: 60,
  invert: false,
});

/** @returns {object} the values to pass to the TiltInput constructor (missing ones use the defaults) */
export function loadTiltSettings(store) {
  const saved = store.get(TILT_SETTINGS_KEY, {});
  if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return {};
  const { v, ...values } = saved;
  if (v === TILT_SETTINGS_VERSION) return values;
  const kept = {};
  for (const [key, value] of Object.entries(values)) {
    if (key in LEGACY_DEFAULTS && value !== LEGACY_DEFAULTS[key]) kept[key] = value;
  }
  return kept;
}

/** Stores the settings that differ from `defaults`. */
export function saveTiltSettings(store, settings, defaults) {
  const changed = { v: TILT_SETTINGS_VERSION };
  for (const [key, value] of Object.entries(settings)) {
    if (key in defaults && value !== defaults[key]) changed[key] = value;
  }
  return store.set(TILT_SETTINGS_KEY, changed);
}
