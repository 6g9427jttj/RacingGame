import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { getRecords, submitResult } from '../js/game/records.js';
import { RaceProgress } from '../js/game/race-progress.js';
import { buildTrack } from '../js/game/track.js';
import { Car } from '../js/game/car.js';
import { autopilotSteer } from '../js/game/autopilot.js';
import { findCollision } from '../js/game/collision.js';

const memoryStore = () => {
  const data = new Map();
  return {
    data,
    get: (key, fallback = null) => (data.has(key) ? structuredClone(data.get(key)) : fallback),
    set: (key, value) => {
      data.set(key, structuredClone(value));
      return true;
    },
  };
};

test('without a saved record there is nothing to beat', () => {
  assert.deepEqual(getRecords(memoryStore(), 'forest'), { bestTotal: null, bestLap: null });
});

test('the first finished race sets both records', () => {
  const store = memoryStore();
  const result = submitResult(store, 'forest', { total: 80, bestLap: 25 });
  assert.equal(result.newTotal, true);
  assert.equal(result.newLap, true);
  assert.deepEqual(getRecords(store, 'forest'), { bestTotal: 80, bestLap: 25 });
});

test('only faster times replace the records, and each record is judged on its own', () => {
  const store = memoryStore();
  submitResult(store, 'forest', { total: 80, bestLap: 25 });

  const slower = submitResult(store, 'forest', { total: 90, bestLap: 27 });
  assert.equal(slower.newTotal, false);
  assert.equal(slower.newLap, false);
  assert.deepEqual(getRecords(store, 'forest'), { bestTotal: 80, bestLap: 25 });

  const mixed = submitResult(store, 'forest', { total: 85, bestLap: 24 });
  assert.equal(mixed.newTotal, false);
  assert.equal(mixed.newLap, true);
  assert.deepEqual(mixed.previous, { bestTotal: 80, bestLap: 25 });
  assert.deepEqual(getRecords(store, 'forest'), { bestTotal: 80, bestLap: 24 });

  const equal = submitResult(store, 'forest', { total: 80, bestLap: 24 });
  assert.equal(equal.newTotal, false, 'a tie is not a record');
});

test('records are kept per track', () => {
  const store = memoryStore();
  submitResult(store, 'forest', { total: 80, bestLap: 25 });
  assert.deepEqual(getRecords(store, 'desert'), { bestTotal: null, bestLap: null });
});

test('damaged saved data is ignored instead of breaking the race', () => {
  const store = memoryStore();
  store.set('records.forest', { bestTotal: 'fast', bestLap: -3 });
  assert.deepEqual(getRecords(store, 'forest'), { bestTotal: null, bestLap: null });
  assert.equal(submitResult(store, 'forest', { total: 80, bestLap: 25 }).newTotal, true);
  store.set('records.forest', 12);
  assert.deepEqual(getRecords(store, 'forest'), { bestTotal: null, bestLap: null });
});

test('nonsense results are not saved', () => {
  const store = memoryStore();
  const result = submitResult(store, 'forest', { total: NaN, bestLap: null });
  assert.equal(result.newTotal, false);
  assert.equal(result.newLap, false);
  assert.equal(store.data.size, 0);
});

test('lap events say how much faster or slower than the best lap so far', () => {
  const race = new RaceProgress({ laps: 3, trackLength: 1000 });
  const lap = (seconds) => {
    const events = [];
    let z = race.lapTimes.length * 1000;
    const steps = Math.round(seconds * 100);
    for (let i = 0; i < steps; i += 1) events.push(...race.update(0.01, z + (i * 1000) / steps, z + ((i + 1) * 1000) / steps));
    return events.find((e) => e.type === 'lap');
  };
  assert.equal(lap(5).delta, null, 'no delta on the first lap');
  const second = lap(5.5);
  assert.ok(Math.abs(second.delta - 0.5) < 0.02 && second.best === false);
  const third = lap(4.8);
  assert.ok(Math.abs(third.delta - -0.2) < 0.02 && third.best === true);
});

// ---- autopilot -------------------------------------------------------------------------------

const loadTrack = (id) => buildTrack(JSON.parse(readFileSync(new URL(`../tracks/${id}.json`, import.meta.url), 'utf8')));

for (const handling of ['direct', 'classic']) {
  for (const id of ['forest', 'desert']) {
    test(`${id}, ${handling}: the autopilot rolls the car out from top speed after the finish line, on the road`, () => {
      const track = loadTrack(id);
      const car = new Car({ handling });
      car.z = track.length - 200;
      car.speed = car.params.maxSpeed;
      let steps = 0;
      let offSteps = 0;
      while (car.speed > 300 && steps < 60 * 10) {
        car.update(1 / 60, { steer: autopilotSteer(car), brake: 0.45 }, track);
        if (car.offRoad) offSteps += 1;
        steps += 1;
      }
      assert.ok(car.speed <= 300, 'the car comes to a stop');
      assert.ok(steps / 60 < 4, `rolled out in ${(steps / 60).toFixed(1)} s`);
      assert.equal(offSteps, 0);
      assert.ok(Math.abs(car.x) < 0.5);
      assert.ok(car.z - (track.length - 200) < 14000, 'stops within about 70 segments');
    });
  }

  test(`${handling}: the autopilot also steers a moving car back to the road from the side`, () => {
    const track = buildTrack({ sections: [{ hold: 400 }] });
    const car = new Car({ handling });
    car.speed = 6000;
    car.x = 0.9;
    for (let i = 0; i < 60 * 4; i += 1) car.update(1 / 60, { steer: autopilotSteer(car), throttle: 0.3 }, track);
    assert.ok(Math.abs(car.x) < 0.15, `x=${car.x}`);
  });

  test(`${handling}: the autopilot laps both tracks when it also brakes for bends`, () => {
    for (const id of ['forest', 'desert']) {
      const track = loadTrack(id);
      const car = new Car({ handling });
      let crashes = 0;
      let steps = 0;
      while (car.z < track.length && steps < 60 * 120) {
        let ahead = 0;
        const here = Math.floor(car.z / track.segmentLength);
        for (let i = 1; i <= 35; i += 1) ahead = Math.max(ahead, Math.abs(track.segments[(here + i) % track.segments.length].curve));
        const safe = 2.8 / Math.max(ahead, 0.01);
        const before = car.z;
        car.update(1 / 60, { steer: autopilotSteer(car), throttle: car.speedPercent < safe ? 1 : 0, brake: car.speedPercent > safe * 1.08 ? 1 : 0 }, track);
        if (findCollision(track, before, car.z, car.x)) crashes += 1;
        steps += 1;
      }
      assert.ok(car.z >= track.length, `${id}: not finished`);
      assert.equal(crashes, 0, id);
    }
  });
}
