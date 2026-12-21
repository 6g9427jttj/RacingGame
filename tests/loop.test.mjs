// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameLoop, SIM_STEP } from '../js/core/loop.js';

/** Drives a GameLoop with a fake clock: each call to tick(ms) is one display frame. */
function harness(options = {}) {
  let callback = null;
  let now = 1000;
  let cancelled = 0;
  const log = { updates: 0, renders: [], dts: [] };
  const loop = new GameLoop({
    update: (dt) => {
      log.updates += 1;
      log.dts.push(dt);
    },
    render: (alpha) => log.renders.push(alpha),
    raf: (cb) => {
      callback = cb;
      return 1;
    },
    caf: () => {
      cancelled += 1;
      callback = null;
    },
    ...options,
  });
  return {
    loop,
    log,
    tick(ms) {
      now += ms;
      const cb = callback;
      assert.ok(cb, 'a frame must be scheduled');
      cb(now);
    },
    get scheduled() {
      return callback !== null;
    },
    get cancelled() {
      return cancelled;
    },
  };
}

test('first frame only sets the time base (no catch-up burst)', () => {
  const h = harness();
  h.loop.start();
  h.tick(0);
  assert.equal(h.log.updates, 0);
  assert.equal(h.log.renders.length, 1);
});

test('60 Hz display: one simulation step per frame', () => {
  const h = harness();
  h.loop.start();
  h.tick(0);
  for (let i = 0; i < 60; i += 1) h.tick(1000 / 60);
  assert.equal(h.log.updates, 60);
});

test('120 Hz display: one step every two frames, same total simulated time', () => {
  const h = harness();
  h.loop.start();
  h.tick(0);
  for (let i = 0; i < 120; i += 1) h.tick(1000 / 120);
  assert.equal(h.log.updates, 60);
  assert.ok(Math.abs(h.log.dts.reduce((a, b) => a + b, 0) - 1) < 1e-9);
});

test('30 Hz display: two steps per frame', () => {
  const h = harness();
  h.loop.start();
  h.tick(0);
  for (let i = 0; i < 30; i += 1) {
    h.tick(1000 / 30);
    assert.equal(h.loop.lastSteps, 2);
  }
  assert.equal(h.log.updates, 60);
});

test('update always receives the fixed step', () => {
  const h = harness();
  h.loop.start();
  h.tick(0);
  h.tick(40);
  h.tick(7);
  assert.ok(h.log.dts.length > 0);
  assert.ok(h.log.dts.every((dt) => dt === SIM_STEP));
});

test('render alpha stays in [0, 1)', () => {
  const h = harness();
  h.loop.start();
  h.tick(0);
  for (const ms of [3, 9, 16.7, 25, 33.4, 11, 5]) h.tick(ms);
  assert.ok(h.log.renders.every((a) => a >= 0 && a < 1), JSON.stringify(h.log.renders));
});

test('a huge gap (tab switch) is clamped instead of simulating minutes', () => {
  const h = harness();
  h.loop.start();
  h.tick(0);
  h.tick(60_000);
  assert.ok(h.loop.lastSteps <= 8, `steps ${h.loop.lastSteps}`);
  assert.ok(h.log.updates <= 8);
});

test('falling far behind drops the backlog (no spiral of death)', () => {
  const h = harness();
  h.loop.start();
  h.tick(0);
  h.tick(250); // clamped to 0.25 s = 15 steps wanted, 8 allowed
  assert.equal(h.loop.lastSteps, 8);
  h.tick(1000 / 60);
  assert.equal(h.loop.lastSteps, 1, 'back to normal on the next frame');
});

test('stop() cancels the frame; start() again does not burst', () => {
  const h = harness();
  h.loop.start();
  h.tick(0);
  h.tick(1000 / 60);
  h.loop.stop();
  assert.equal(h.cancelled, 1);
  assert.equal(h.loop.running, false);
  const before = h.log.updates;
  h.loop.start();
  h.tick(5000); // first frame after a restart is a new time base
  assert.equal(h.log.updates, before);
  h.tick(1000 / 60);
  assert.equal(h.log.updates, before + 1);
});

test('start() twice does not double-schedule', () => {
  let scheduled = 0;
  const loop = new GameLoop({
    update() {},
    render() {},
    raf: () => {
      scheduled += 1;
      return scheduled;
    },
    caf() {},
  });
  loop.start();
  loop.start();
  assert.equal(scheduled, 1);
});

test('an exception in update does not kill the loop', () => {
  let callback = null;
  let throwNext = true;
  let renders = 0;
  const loop = new GameLoop({
    update: () => {
      if (throwNext) {
        throwNext = false;
        throw new Error('boom');
      }
    },
    render: () => {
      renders += 1;
    },
    raf: (cb) => {
      callback = cb;
      return 1;
    },
    caf() {},
  });
  loop.start();
  callback(0);
  assert.throws(() => callback(1000 / 60), /boom/);
  assert.ok(callback, 'next frame was already scheduled');
  callback(2000 / 60);
  assert.equal(renders, 2 + 0 * 1, 'rendering continues after the failed frame');
});
