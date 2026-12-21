// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StateMachine } from '../js/core/states.js';

function recorder(name, log, extra = {}) {
  return {
    enter: (params) => log.push(`${name}.enter(${JSON.stringify(params)})`),
    exit: () => log.push(`${name}.exit`),
    update: (dt) => log.push(`${name}.update(${dt})`),
    render: () => log.push(`${name}.render`),
    tap: (x, y) => log.push(`${name}.tap(${x},${y})`),
    confirm: () => log.push(`${name}.confirm`),
    ...extra,
  };
}

test('change() runs exit of the old state, then enter of the new one with params', () => {
  const log = [];
  const sm = new StateMachine().add('a', recorder('a', log)).add('b', recorder('b', log));
  sm.change('a');
  sm.change('b', { lap: 2 });
  assert.deepEqual(log, ['a.enter(undefined)', 'a.exit', 'b.enter({"lap":2})']);
  assert.equal(sm.name, 'b');
});

test('update, render, tap and confirm go to the current state only', () => {
  const log = [];
  const sm = new StateMachine().add('a', recorder('a', log)).add('b', recorder('b', log));
  sm.change('a');
  log.length = 0;
  sm.update(0.5);
  sm.render({}, 0.25);
  sm.tap(3, 4);
  sm.confirm();
  assert.deepEqual(log, ['a.update(0.5)', 'a.render', 'a.tap(3,4)', 'a.confirm']);
});

test('missing methods are fine', () => {
  const sm = new StateMachine().add('empty', {});
  sm.change('empty');
  sm.update(1);
  sm.render({}, 0);
  sm.tap(0, 0);
  sm.confirm();
  assert.equal(sm.name, 'empty');
});

test('change() from inside update() is applied right after update returns', () => {
  const log = [];
  let sm;
  const a = recorder('a', log, {
    update: () => {
      log.push('a.update');
      sm.change('b', 'from-a');
      log.push('a.update.end');
    },
  });
  sm = new StateMachine().add('a', a).add('b', recorder('b', log));
  sm.change('a');
  log.length = 0;
  sm.update(1);
  assert.deepEqual(log, ['a.update', 'a.update.end', 'a.exit', 'b.enter("from-a")']);
  assert.equal(sm.name, 'b');
});

test('the last change() queued inside one call wins', () => {
  const log = [];
  let sm;
  const a = recorder('a', log, {
    tap: () => {
      sm.change('b');
      sm.change('c');
    },
  });
  sm = new StateMachine().add('a', a).add('b', recorder('b', log)).add('c', recorder('c', log));
  sm.change('a');
  log.length = 0;
  sm.tap(0, 0);
  assert.deepEqual(log, ['a.exit', 'c.enter(undefined)']);
});

test('change() from inside enter() works', () => {
  const log = [];
  let sm;
  const a = recorder('a', log, {
    enter: () => {
      log.push('a.enter');
      sm.change('b');
    },
  });
  sm = new StateMachine().add('a', a).add('b', recorder('b', log));
  sm.change('a');
  assert.equal(sm.name, 'b');
  assert.deepEqual(log, ['a.enter', 'a.exit', 'b.enter(undefined)']);
});

test('unknown state throws and leaves the current state alone', () => {
  const sm = new StateMachine().add('a', {});
  sm.change('a');
  assert.throws(() => sm.change('nope'), /Unknown state/);
  assert.equal(sm.name, 'a');
});

test('a throwing update does not break later queued changes', () => {
  const log = [];
  let sm;
  const a = recorder('a', log, {
    update: () => {
      sm.change('b');
      throw new Error('boom');
    },
  });
  sm = new StateMachine().add('a', a).add('b', recorder('b', log));
  sm.change('a');
  assert.throws(() => sm.update(1), /boom/);
  assert.equal(sm.name, 'b', 'queued change still applied');
  sm.update(1); // and the machine keeps working
});
