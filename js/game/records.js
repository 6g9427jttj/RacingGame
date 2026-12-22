// Best times, kept per track in the browser's storage.
//
// `store` is anything with get(key, fallback) and set(key, value), such as js/core/storage.js, so the
// logic can be unit tested with a plain object and survives blocked storage (the wrapper returns
// the fallback and set() reports false).

const keyFor = (trackId) => `records.${trackId}`;
const valid = (value) => (Number.isFinite(value) && value > 0 ? value : null);

/** The saved best race time and best lap of a track (null where there is none). */
export function getRecords(store, trackId) {
  const saved = store.get(keyFor(trackId), null);
  return { bestTotal: valid(saved?.bestTotal), bestLap: valid(saved?.bestLap) };
}

/**
 * Compares a finished race with the saved records and saves whatever was beaten.
 * @returns {{newTotal: boolean, newLap: boolean, previous: {bestTotal: ?number, bestLap: ?number}, best: {bestTotal: ?number, bestLap: ?number}}}
 */
export function submitResult(store, trackId, { total, bestLap }) {
  const previous = getRecords(store, trackId);
  const newTotal = valid(total) !== null && (previous.bestTotal === null || total < previous.bestTotal);
  const newLap = valid(bestLap) !== null && (previous.bestLap === null || bestLap < previous.bestLap);
  const best = {
    bestTotal: newTotal ? total : previous.bestTotal,
    bestLap: newLap ? bestLap : previous.bestLap,
  };
  if (newTotal || newLap) store.set(keyFor(trackId), best);
  return { newTotal, newLap, previous, best };
}
