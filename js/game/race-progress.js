// Race rules: laps, lap times and the finish. Pure logic (no DOM, no canvas), so it is unit tested and
// can later track every car in a race, rivals included, by creating one per car.
//
// The race is a number of laps of a closed track. A lap is finished each time the car's distance
// driven passes a multiple of the track length. The exact moment is worked out inside the simulation
// step, so lap times do not depend on the step size.

export class RaceProgress {
  /**
   * @param {{laps: number, trackLength: number}} options
   */
  constructor({ laps, trackLength }) {
    if (!(laps >= 1) || !(trackLength > 0)) throw new Error('RaceProgress needs laps >= 1 and a track length');
    this.laps = laps;
    this.trackLength = trackLength;
    this.reset();
  }

  reset() {
    this.time = 0; // seconds since the start of the race (stops at the finish line)
    this.lapStart = 0; // race time at which the current lap began
    this.lapTimes = []; // finished laps, in seconds
    this.bestLap = null; // fastest finished lap, in seconds
    this.finished = false;
  }

  /** The lap being driven, 1 to `laps` (stays at `laps` once the race is over). */
  get lap() {
    return Math.min(this.laps, this.lapTimes.length + 1);
  }

  get lapTime() {
    return this.time - this.lapStart;
  }

  get finalLap() {
    return !this.finished && this.lap === this.laps;
  }

  /** Total race time; only meaningful once finished. */
  get totalTime() {
    return this.time;
  }

  /**
   * Moves the race clock on by dt and registers any finish line crossed while the car went from
   * distance zFrom to zTo during that step.
   * @returns {Array<{type: 'lap'|'finish', lap: number, time: number, best: boolean, delta: number|null, total?: number}>}
   *   delta is the lap time minus the best lap before it (null on the first lap): negative = faster
   */
  update(dt, zFrom, zTo) {
    if (this.finished) return [];
    const events = [];
    let boundary = this.lapTimes.length + 1;
    while (boundary <= this.laps && zTo >= boundary * this.trackLength) {
      // Normally the line lies inside this step. If the car jumped past it (a teleport in a test or
      // debug tool), the line counts as crossed at the start of the step.
      const span = zTo - zFrom;
      const share = span > 0 ? Math.min(1, Math.max(0, (boundary * this.trackLength - zFrom) / span)) : 0;
      const crossed = this.time + dt * share;
      const lapTime = crossed - this.lapStart;
      const best = this.bestLap === null || lapTime < this.bestLap;
      const delta = this.bestLap === null ? null : lapTime - this.bestLap; // against the best lap so far
      if (best) this.bestLap = lapTime;
      this.lapTimes.push(lapTime);
      this.lapStart = crossed;
      events.push({ type: 'lap', lap: boundary, time: lapTime, best, delta });
      if (boundary === this.laps) {
        this.finished = true;
        this.time = crossed;
        events.push({ type: 'finish', lap: boundary, time: lapTime, best, delta, total: crossed });
        return events;
      }
      boundary += 1;
    }
    this.time += dt;
    return events;
  }
}

/** "1:23.45" style race time; seconds with two decimals below a minute ("23.45"). */
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.--';
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  const text = rest.toFixed(2).padStart(5, '0');
  return `${minutes}:${text}`;
}
