import { test } from 'node:test';
import assert from 'node:assert/strict';

import { HANDLINGS, SENSITIVITIES, nextHandling, nextSensitivity, sensitivityName } from '../js/game/steering-options.js';

test('the steering style flips between the two', () => {
  assert.equal(nextHandling('direct'), 'classic');
  assert.equal(nextHandling('classic'), 'direct');
  for (const id of ['direct', 'classic']) assert.ok(HANDLINGS[id].title && HANDLINGS[id].hint);
});

test('sensitivity goes round the three levels and names them', () => {
  let value = 1;
  const seen = [];
  for (let i = 0; i < SENSITIVITIES.length; i += 1) {
    value = nextSensitivity(value);
    seen.push(sensitivityName(value));
  }
  assert.deepEqual(seen, ['High', 'Low', 'Normal']);
  assert.equal(sensitivityName(1.8), 'Custom');
  assert.equal(nextSensitivity(1.8), 1, 'from a custom value to Normal');
});
