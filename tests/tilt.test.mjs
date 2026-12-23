import { test } from 'node:test';
import assert from 'node:assert/strict';

import { steerFromAngle, TILT_DEFAULTS } from '../js/input/tilt.js';
import { loadTiltSettings, saveTiltSettings, TILT_SETTINGS_KEY } from '../js/input/tilt-settings.js';

const memoryStore = (initial = {}) => {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get: (key, fallback = null) => (data.has(key) ? structuredClone(data.get(key)) : fallback),
    set: (key, value) => (data.set(key, structuredClone(value)), true),
  };
};

test('straight ahead, inside the dead zone, is zero; full lock is one', () => {
  assert.equal(steerFromAngle(0), 0);
  assert.equal(steerFromAngle(TILT_DEFAULTS.deadZone), 0);
  assert.equal(steerFromAngle(TILT_DEFAULTS.maxAngle), 1);
  assert.equal(steerFromAngle(80), 1);
  assert.equal(steerFromAngle(-80), -1);
});

test('left and right are mirror images, and invert flips them', () => {
  for (const angle of [2, 5, 12, 25]) {
    assert.equal(steerFromAngle(-angle), -steerFromAngle(angle));
    assert.equal(steerFromAngle(angle, { invert: true }), -steerFromAngle(angle));
  }
});

test('the response only ever rises with the angle', () => {
  let last = 0;
  for (let angle = 0; angle <= 40; angle += 0.5) {
    const value = steerFromAngle(angle);
    assert.ok(value >= last, `drops at ${angle} degrees`);
    last = value;
  }
});

test('small angles steer clearly more than with a straight (linear) response', () => {
  const linear = { curve: 1, deadZone: 1 };
  for (const angle of [3, 5, 8, 12]) {
    assert.ok(steerFromAngle(angle) > steerFromAngle(angle, linear) * 1.25, `${angle} degrees`);
  }
  // 5 degrees of wheel angle already give about a quarter of full lock
  assert.ok(steerFromAngle(5) > 0.25, `5 degrees: ${steerFromAngle(5)}`);
  // and the old defaults (curve 1.2, dead zone 2) gave much less
  assert.ok(steerFromAngle(5) > steerFromAngle(5, { curve: 1.2, deadZone: 2 }) * 2);
});

test('sensitivity scales the angle needed for full lock', () => {
  assert.equal(steerFromAngle(15, { sensitivity: 2 }), 1);
  assert.ok(steerFromAngle(15, { sensitivity: 1 }) < 1);
  assert.ok(steerFromAngle(10, { sensitivity: 1.5 }) > steerFromAngle(10, { sensitivity: 1 }));
});

test('settings: only what the player changed is saved, with a version', () => {
  const store = memoryStore();
  saveTiltSettings(store, { ...TILT_DEFAULTS, deadZone: 3 }, TILT_DEFAULTS);
  const saved = store.get(TILT_SETTINGS_KEY);
  assert.equal(saved.v, 2);
  assert.equal(saved.deadZone, 3);
  assert.equal('curve' in saved, false);
  assert.deepEqual(loadTiltSettings(store), { deadZone: 3 });
});

test('old saves that stored every value lose the values nobody changed, so new defaults reach everyone', () => {
  const old = { sensitivity: 1, maxAngle: 30, deadZone: 2, curve: 1.2, smoothing: 60, invert: false };
  assert.deepEqual(loadTiltSettings(memoryStore({ [TILT_SETTINGS_KEY]: old })), {});
  const tweaked = { ...old, sensitivity: 1.4, invert: true };
  assert.deepEqual(loadTiltSettings(memoryStore({ [TILT_SETTINGS_KEY]: tweaked })), { sensitivity: 1.4, invert: true });
});

test('nothing saved, or damaged data, gives no overrides', () => {
  assert.deepEqual(loadTiltSettings(memoryStore()), {});
  for (const bad of [5, 'x', null, [1, 2]]) {
    assert.deepEqual(loadTiltSettings(memoryStore({ [TILT_SETTINGS_KEY]: bad })), {});
  }
});

test('unknown keys in a saved version-2 object are passed on but harmless, and the version is not a setting', () => {
  const loaded = loadTiltSettings(memoryStore({ [TILT_SETTINGS_KEY]: { v: 2, curve: 0.9 } }));
  assert.deepEqual(loaded, { curve: 0.9 });
});
