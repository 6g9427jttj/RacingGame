// The kinds of race: against the clock on an empty road, or through traffic of three densities.

export const MODES = Object.freeze([
  Object.freeze({ id: 0, title: 'Time trial', sub: 'empty road' }),
  Object.freeze({ id: 1, title: 'Light', sub: 'traffic' }),
  Object.freeze({ id: 2, title: 'Medium', sub: 'traffic' }),
  Object.freeze({ id: 3, title: 'Heavy', sub: 'traffic' }),
]);

/** A mode id from whatever was typed in the address or found in storage; `fallback` if it is none. */
export function parseMode(value, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback;
  const id = Number(value);
  return MODES.some((mode) => mode.id === id) ? id : fallback;
}

export const modeName = (id) => (id ? `${MODES[id].title} traffic` : MODES[0].title);

/**
 * Records are kept per track, per mode and per way of steering (times are not comparable across those).
 * Times saved before there was a choice were driven with the classic steering and stay there.
 */
export const recordsKey = (trackId, mode, handling = 'classic') => {
  const base = handling === 'direct' ? `${trackId}.direct` : trackId;
  return mode ? `${base}.traffic${mode}` : base;
};
