import { test } from 'node:test';
import assert from 'node:assert/strict';

import { RaceProgress, formatTime } from '../js/game/race-progress.js';
import { buildTrack } from '../js/game/track.js';
import { Car } from '../js/game/car.js';

const LENGTH = 1000;
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not within ${eps} of ${b}`);

/** Drives a constant speed in steps of dt and collects the events. */
function drive(progress, { speed, seconds, dt = 1 / 60, z = 0 }) {
  const events = [];
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) {
    const next = z + speed * dt;
    events.push(...progress.update(dt, z, next));
    z = next;
  }
  return { events, z };
}

test('a new race starts on lap 1 with no times', () => {
  const race = new RaceProgress({ laps: 3, trackLength: LENGTH });
  assert.equal(race.lap, 1);
  assert.equal(race.lapTimes.length, 0);
  assert.equal(race.bestLap, null);
  assert.equal(race.finished, false);
  assert.equal(race.finalLap, false);
});

test('the clock only runs while the race is on', () => {
  const race = new RaceProgress({ laps: 2, trackLength: LENGTH });
  drive(race, { speed: 0, seconds: 1 }); // standing on the line still counts as racing time
  near(race.time, 1, 1e-6);
  near(race.lapTime, 1, 1e-6);
});

test('lap times are exact, independent of the step size', () => {
  for (const dt of [1 / 240, 1 / 60, 1 / 30, 0.1]) {
    const race = new RaceProgress({ laps: 3, trackLength: LENGTH });
    const { events } = drive(race, { speed: 250, seconds: 13, dt }); // 4 s per lap
    const laps = events.filter((e) => e.type === 'lap');
    assert.equal(laps.length, 3, `dt ${dt}`);
    laps.forEach((lap) => near(lap.time, 4, 1e-9));
    near(race.totalTime, 12, 1e-9);
  }
});

test('the finish ends the race at the line, not at the end of the step', () => {
  const race = new RaceProgress({ laps: 1, trackLength: LENGTH });
  const events = race.update(0.5, 900, 1100); // crosses the line half way through the step
  assert.equal(race.finished, true);
  near(race.totalTime, 0.25);
  assert.deepEqual(events.map((e) => e.type), ['lap', 'finish']);
  assert.deepEqual(race.update(1, 1100, 1300), [], 'nothing happens after the finish');
  near(race.totalTime, 0.25);
});

test('lap numbers, the final-lap flag and the best lap follow the race', () => {
  const race = new RaceProgress({ laps: 3, trackLength: LENGTH });
  let z = 0;
  const dt = 1 / 60;
  const lap = (speed) => {
    // drive at this speed until the next line is crossed
    for (let i = 0; i < 60 * 30; i += 1) {
      const next = z + speed * dt;
      const events = race.update(dt, z, next);
      z = next;
      if (events.length > 0) return events;
    }
    throw new Error('the line was never crossed');
  };
  const first = lap(200); // 5 s
  assert.equal(first[0].type, 'lap');
  assert.equal(first[0].best, true, 'the first lap is always a best lap');
  assert.equal(race.lap, 2);
  assert.equal(race.finalLap, false);

  const second = lap(125); // 8 s, slower
  assert.equal(second[0].best, false);
  assert.equal(race.lap, 3);
  assert.equal(race.finalLap, true);
  near(race.bestLap, 5, 0.02);

  const third = lap(250); // 4 s
  assert.equal(third[0].best, true);
  assert.ok(third.some((e) => e.type === 'finish'));
  assert.equal(race.finalLap, false, 'no final lap once the race is over');
  assert.equal(race.lap, 3);
  near(race.bestLap, 4, 0.02);
  assert.equal(race.lapTimes.length, 3);
});

test('a very long step that crosses several lines still counts every lap', () => {
  const race = new RaceProgress({ laps: 3, trackLength: LENGTH });
  const events = race.update(0.5, 100, 3200);
  assert.deepEqual(events.map((e) => e.type), ['lap', 'lap', 'lap', 'finish']);
  assert.equal(race.finished, true);
  near(race.totalTime, (0.5 * (3000 - 100)) / 3100, 1e-9);
});

test('a jump (teleport) that starts beyond the next line counts that lap at the start of the step', () => {
  const race = new RaceProgress({ laps: 3, trackLength: LENGTH });
  const events = race.update(0.1, 2500, 2510);
  assert.deepEqual(events.map((e) => e.type), ['lap', 'lap']);
  assert.equal(race.lap, 3);
  assert.equal(race.finished, false);
  near(race.time, 0.1, 1e-9);
});

test('reset starts a new race', () => {
  const race = new RaceProgress({ laps: 1, trackLength: LENGTH });
  race.update(1, 500, 1500);
  assert.equal(race.finished, true);
  race.reset();
  assert.equal(race.finished, false);
  assert.equal(race.time, 0);
  assert.equal(race.bestLap, null);
  assert.equal(race.lapTimes.length, 0);
});

test('bad settings are rejected', () => {
  assert.throws(() => new RaceProgress({ laps: 0, trackLength: LENGTH }));
  assert.throws(() => new RaceProgress({ laps: 3, trackLength: 0 }));
});

test('a real car going round a real track produces consistent lap times', () => {
  const track = buildTrack({ laps: 2, sections: [{ hold: 150 }], closeLoop: false });
  const car = new Car({ autoAccelerate: true });
  const race = new RaceProgress({ laps: track.laps, trackLength: track.length });
  const dt = 1 / 60;
  let steps = 0;
  while (!race.finished && steps < 60 * 120) {
    const before = car.z;
    car.update(dt, {}, track);
    race.update(dt, before, car.z);
    steps += 1;
  }
  assert.equal(race.finished, true);
  assert.equal(race.lapTimes.length, 2);
  assert.ok(race.lapTimes[1] < race.lapTimes[0], 'the second lap is faster: no standing start');
  near(race.totalTime, race.lapTimes[0] + race.lapTimes[1], 1e-9);
});

test('formatTime', () => {
  assert.equal(formatTime(23.456), '0:23.46');
  assert.equal(formatTime(83.4), '1:23.40');
  assert.equal(formatTime(5), '0:05.00');
  assert.equal(formatTime(null), '--:--.--');
  assert.equal(formatTime(-1), '0:00.00');
});

test('a track can set its number of laps, with sensible limits', () => {
  assert.equal(buildTrack({ sections: [{ hold: 10 }] }).laps, 3);
  assert.equal(buildTrack({ laps: 5, sections: [{ hold: 10 }] }).laps, 5);
  for (const laps of [0, 2.5, 21, '3']) {
    assert.throws(() => buildTrack({ laps, sections: [{ hold: 10 }] }), /laps/);
  }
});
