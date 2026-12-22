import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { buildTrack } from '../js/game/track.js';
import { Car, CAR_DEFAULTS } from '../js/game/car.js';
import { CAR_HIT_HALF, findCollision } from '../js/game/collision.js';
import { SPRITE_DEFS } from '../js/render/sprites.js';

const DT = 1 / 60;
const HALF = 1600; // half the default road width

/** A straight road with one prop on segment 10 and one on segment 30. */
function trackWith(...props) {
  return buildTrack({ sections: [{ hold: 100 }], props });
}
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not within ${eps} of ${b}`);

test('driving past a tree on the road side does not hit it, driving into it does', () => {
  const track = trackWith({ sprite: 'pine', at: 10, offset: 1.5 });
  const z = 10 * 200 + 50;
  assert.equal(findCollision(track, z - 10, z, 0), null);
  assert.equal(findCollision(track, z - 10, z, 1.0), null, 'on the kerb, just clear of a tree at 1.5');
  const hit = findCollision(track, z - 10, z, 1.4);
  assert.equal(hit.sprite, 'pine');
  assert.equal(hit.offset, 1.5);
});

test('the touching distance is the car half-width plus the object half-width, scaled', () => {
  const small = trackWith({ sprite: 'pine', at: 10, offset: 1.5, scale: 1 });
  const big = trackWith({ sprite: 'pine', at: 10, offset: 1.5, scale: 2 });
  const z = 10 * 200;
  const reach1 = (SPRITE_DEFS.pine.hit * 1 + CAR_HIT_HALF) / HALF;
  const reach2 = (SPRITE_DEFS.pine.hit * 2 + CAR_HIT_HALF) / HALF;
  assert.equal(findCollision(small, z, z + 1, 1.5 - reach1 + 0.01)?.sprite, 'pine');
  assert.equal(findCollision(small, z, z + 1, 1.5 - reach1 - 0.01), null);
  assert.equal(findCollision(big, z, z + 1, 1.5 - reach2 + 0.01)?.sprite, 'pine');
  assert.equal(findCollision(big, z, z + 1, 1.5 - reach1 - 0.01)?.sprite, 'pine', 'a bigger tree is touched from further away');
  near(findCollision(big, z, z + 1, 1.4).reach, reach2);
});

test('soft things such as bushes can be driven through', () => {
  assert.equal(SPRITE_DEFS.bush.solid, false);
  const track = trackWith({ sprite: 'bush', at: 10, offset: 0.2 });
  assert.equal(findCollision(track, 10 * 200, 10 * 200 + 30, 0.2), null);
});

test('only the segment the car is in counts', () => {
  const track = trackWith({ sprite: 'rock', at: 10, offset: 0 });
  assert.equal(findCollision(track, 9 * 200, 9 * 200 + 190, 0), null);
  assert.equal(findCollision(track, 11 * 200, 11 * 200 + 190, 0), null);
  assert.equal(findCollision(track, 10 * 200, 10 * 200 + 10, 0)?.sprite, 'rock');
});

test('a fast car cannot jump over an object between two steps', () => {
  const track = trackWith({ sprite: 'rock', at: 10, offset: 0 });
  // 12000 u/s is 200 units per step: from segment 9 straight into segment 11
  assert.equal(findCollision(track, 9 * 200 + 190, 11 * 200 + 10, 0)?.sprite, 'rock');
});

test('objects at the start of the lap are found when the car comes round the end', () => {
  const track = trackWith({ sprite: 'rock', at: 1, offset: 0 });
  const lap = track.length;
  assert.equal(findCollision(track, 5 * lap + 150, 5 * lap + 250, 0)?.sprite, 'rock');
  assert.equal(findCollision(track, lap - 100, lap + 250, 0)?.sprite, 'rock', 'crossing the finish line');
});

test('clearX is on the side the car came from, and clear of the object', () => {
  const track = trackWith({ sprite: 'rock', at: 10, offset: 1.4 });
  const z = 10 * 200;
  const fromRoad = findCollision(track, z, z + 1, 1.3);
  assert.ok(fromRoad.clearX < 1.4 && Math.abs(fromRoad.clearX - 1.4) > fromRoad.reach);
  const fromVerge = findCollision(track, z, z + 1, 1.5);
  assert.ok(fromVerge.clearX > 1.4 && Math.abs(fromVerge.clearX - 1.4) > fromVerge.reach);
  assert.equal(findCollision(track, z, z + 1, fromRoad.clearX), null);
  assert.equal(findCollision(track, z, z + 1, fromVerge.clearX), null);
});

// ---- what a crash does to the car -------------------------------------------------------------

test('a crash cuts the speed, knocks the car aside and protects it for a moment', () => {
  const car = new Car();
  car.speed = 10000;
  car.x = 1.3;
  assert.equal(car.canCrash, true);
  car.crash({ clearX: 0.9 });
  near(car.speed, 10000 * CAR_DEFAULTS.crashSpeed);
  assert.equal(car.crashes, 1);
  assert.equal(car.crashSide, -1, 'knocked towards the road');
  assert.ok(car.yaw < 0);
  assert.equal(car.canCrash, false);
  assert.ok(car.crashTime > 0);

  const track = buildTrack({ sections: [{ hold: 100 }] });
  for (let i = 0; i < 20; i += 1) car.update(DT, { throttle: 1 }, track);
  assert.ok(car.x < 1.3 - 0.15, `the car was shoved sideways: ${car.x}`);

  for (let i = 0; i < Math.round((CAR_DEFAULTS.crashTime + CAR_DEFAULTS.crashGrace) * 60) + 2; i += 1) {
    car.update(DT, { throttle: 1, steer: 0 }, track);
  }
  assert.equal(car.crashTime, 0);
  assert.equal(car.canCrash, true, 'after the grace time it can crash again');
});

test('the crash target stays on the verge', () => {
  const car = new Car();
  car.crash({ clearX: 9 });
  assert.equal(car.crashTarget, CAR_DEFAULTS.maxX);
});

test('reset forgets crashes', () => {
  const car = new Car();
  car.crash({ clearX: 1 });
  car.reset();
  assert.equal(car.crashes, 0);
  assert.equal(car.crashTime, 0);
  assert.equal(car.canCrash, true);
});

// ---- on the real tracks -----------------------------------------------------------------------

const loadTrack = (id) => buildTrack(JSON.parse(readFileSync(new URL(`../tracks/${id}.json`, import.meta.url), 'utf8')));

/** Drives with the gas down and the given steering until `seconds` have passed; applies crashes the way the race does. */
function driveWithCrashes(track, seconds, controls) {
  const car = new Car();
  car.speed = 9000;
  let crashes = 0;
  for (let i = 0; i < seconds * 60; i += 1) {
    const before = car.z;
    car.update(DT, controls(car), track);
    if (car.canCrash) {
      const hit = findCollision(track, before, car.z, car.x);
      if (hit) {
        car.crash(hit);
        crashes += 1;
      }
    }
  }
  return { car, crashes };
}

for (const id of ['forest', 'desert']) {
  test(`${id}: the road itself is free of solid objects`, () => {
    const track = loadTrack(id);
    for (const segment of track.segments) {
      for (const item of segment.sprites) {
        const def = SPRITE_DEFS[item.sprite];
        if (!def.solid) continue;
        const reachX = (def.hit * item.scale + CAR_HIT_HALF) / (track.roadWidth / 2);
        assert.ok(Math.abs(item.offset) - reachX > 0.95, `${item.sprite} on segment ${segment.index} reaches onto the road (offset ${item.offset})`);
      }
    }
  });

  test(`${id}: leaving the road and driving along the verge soon hits something, and the car survives it`, () => {
    const track = loadTrack(id);
    const { car, crashes } = driveWithCrashes(track, 40, (c) => ({ throttle: 1, steer: c.x < 1.45 ? 1 : c.x > 1.7 ? -1 : 0 }));
    assert.ok(crashes >= 2, `only ${crashes} crashes in 40 s along the verge`);
    assert.ok(Number.isFinite(car.z) && car.z > 0);
  });
}
