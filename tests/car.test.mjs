import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { buildTrack, findSegment } from '../js/game/track.js';
import { Car, CAR_DEFAULTS } from '../js/game/car.js';
import { ChaseCamera } from '../js/game/camera.js';

const DT = 1 / 60;
const straight = () => buildTrack({ sections: [{ hold: 400 }] });
const bend = (curve) => buildTrack({ sections: [{ hold: 60 }, { enter: 5, hold: 400, leave: 5, curve }], closeLoop: false });
const loadTrack = (id) => buildTrack(JSON.parse(readFileSync(new URL(`../tracks/${id}.json`, import.meta.url), 'utf8')));

function run(car, track, seconds, controls) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i += 1) car.update(DT, typeof controls === 'function' ? controls(car, i) : controls, track);
}

test('the car accelerates by itself and reaches top speed in about four seconds', () => {
  const car = new Car();
  const track = straight();
  run(car, track, 2, {});
  assert.ok(car.speed > 5000 && car.speed < 7000, `speed after 2 s: ${car.speed}`);
  run(car, track, 2.1, {});
  assert.equal(car.speed, CAR_DEFAULTS.maxSpeed);
});

test('speed never exceeds the maximum or goes negative', () => {
  const car = new Car();
  const track = straight();
  run(car, track, 10, {});
  assert.equal(car.speed, CAR_DEFAULTS.maxSpeed);
  run(car, track, 5, { brake: 1 });
  assert.equal(car.speed, 0);
  assert.equal(car.braking, false, 'a stopped car is not "braking"');
});

test('the car never moves more than one segment per simulation step', () => {
  const car = new Car();
  run(car, straight(), 6, {});
  assert.ok(car.speed * DT <= 200 + 1e-9);
});

test('braking stops the car from top speed in about a second', () => {
  const car = new Car();
  const track = straight();
  run(car, track, 6, {});
  run(car, track, 0.5, { brake: 1 });
  assert.ok(car.speed < CAR_DEFAULTS.maxSpeed * 0.6, `speed ${car.speed}`);
  assert.equal(car.braking, true);
});

test('with manual gas the car coasts down and only accelerates while the pedal is down', () => {
  const car = new Car({ autoAccelerate: false });
  const track = straight();
  run(car, track, 1, {});
  assert.equal(car.speed, 0);
  run(car, track, 2, { throttle: 1 });
  const fast = car.speed;
  assert.ok(fast > 5000);
  run(car, track, 1, {});
  assert.ok(car.speed < fast);
});

test('a stopped car cannot steer; steering grows with speed', () => {
  const track = straight();
  const stopped = new Car({ autoAccelerate: false });
  run(stopped, track, 1, { steer: 1 });
  assert.equal(stopped.x, 0);

  const slow = new Car();
  slow.speed = 3000;
  slow.update(DT, { steer: 1, brake: 1 }, track);
  const fast = new Car();
  fast.speed = 12000;
  fast.update(DT, { steer: 1 }, track);
  assert.ok(fast.x > slow.x && slow.x > 0, `slow ${slow.x}, fast ${fast.x}`);
});

test('steering right moves right, left moves left', () => {
  const track = straight();
  const a = new Car();
  a.speed = 8000;
  run(a, track, 0.5, { steer: 1 });
  const b = new Car();
  b.speed = 8000;
  run(b, track, 0.5, { steer: -1 });
  assert.ok(a.x > 0.3 && b.x < -0.3);
  assert.ok(Math.abs(a.x + b.x) < 1e-9, 'symmetric');
});

test('a right-hand bend pushes the car to the left (outside), a left-hand bend to the right', () => {
  const right = new Car();
  right.speed = 12000;
  run(right, bend(4), 1.5, () => ({ brake: 0 }));
  const left = new Car();
  left.speed = 12000;
  run(left, bend(-4), 1.5, () => ({ brake: 0 }));
  assert.ok(right.x < 0, `right bend x=${right.x}`);
  assert.ok(left.x > 0, `left bend x=${left.x}`);
});

test('the sideways push grows with speed and sharpness of the bend', () => {
  const push = (speed, curve) => {
    const car = new Car();
    car.speed = speed;
    car.z = 70 * 200; // inside the held bend
    car.update(DT, { brake: 1e-9 }, bend(curve));
    return Math.abs(car.push);
  };
  assert.ok(push(12000, 4) > push(6000, 4) * 3, 'about speed squared');
  assert.ok(push(12000, 8) > push(12000, 4) * 1.9, 'about proportional to the bend');
  assert.equal(push(12000, 0), 0);
});

test('driving off the road slows the car to the crawl limit; coming back restores speed', () => {
  const car = new Car();
  const track = straight();
  run(car, track, 5, {});
  run(car, track, 2, { steer: 1 }); // out of the right side
  assert.equal(car.offRoad, true);
  run(car, track, 3, { steer: 0 });
  assert.ok(Math.abs(car.speed - CAR_DEFAULTS.offRoadLimit) < 120, `speed ${car.speed}`); // hovers at the limit
  run(car, track, 1.5, { steer: -1 });
  assert.equal(car.offRoad, false);
  run(car, track, 4, { steer: -0.0 });
  assert.ok(car.speed > 9000, 'accelerates again on the tarmac');
});

test('the car cannot leave the verge', () => {
  const car = new Car();
  car.speed = 12000;
  run(car, straight(), 10, { steer: 1 });
  assert.equal(car.x, CAR_DEFAULTS.maxX);
});

test('lap counting follows the distance driven', () => {
  const track = straight();
  const car = new Car();
  assert.equal(car.lap(track), 0);
  car.z = track.length - 1;
  assert.equal(car.lap(track), 0);
  car.z = track.length + 5;
  assert.equal(car.lap(track), 1);
});

test('lean follows steering smoothly', () => {
  const car = new Car();
  car.speed = 5000;
  car.update(DT, { steer: 1 }, straight());
  assert.ok(car.lean > 0 && car.lean < 0.5);
  run(car, straight(), 1, { steer: 1 });
  assert.equal(car.lean, 1);
});

// ---- chase camera -----------------------------------------------------------------------------

test('the chase camera lags behind the car and then catches up', () => {
  const camera = new ChaseCamera({ lag: 0.1 });
  camera.update(DT, 1);
  assert.ok(camera.x > 0 && camera.x < 0.5, 'moves a little in the first step');
  for (let i = 0; i < 60; i += 1) camera.update(DT, 1);
  assert.ok(Math.abs(camera.x - 1) < 0.01);
  camera.snap(-1);
  assert.equal(camera.x, -1);
  assert.equal(camera.at(0.5), -1);
});

test('camera interpolation is between the last two steps', () => {
  const camera = new ChaseCamera();
  camera.update(DT, 1);
  assert.equal(camera.at(0), camera.prevX);
  assert.equal(camera.at(1), camera.x);
});

// ---- a bot driving whole laps proves the model is playable on the shipped tracks --------------

/**
 * A simple driver: steers to hold the centre of the road, and brakes when the bend ahead is too
 * sharp for the current speed. Not clever, but if it cannot stay on the road the model is broken.
 */
function botControls(track) {
  return (car) => {
    const here = findSegment(track, car.z);
    let ahead = 0;
    for (let i = 1; i <= 35; i += 1) {
      const segment = track.segments[(here.index + i) % track.segments.length];
      ahead = Math.max(ahead, Math.abs(segment.curve));
    }
    const safe = 3.3 / Math.max(ahead, 0.01); // speed fraction at which the bend can still be held
    const brake = car.speedPercent > safe * 1.05 ? 1 : 0;
    const bendNow = here.curve * car.speedPercent * car.speedPercent * 0.6; // counter the push
    const steer = (-car.x * 2.2 + bendNow / Math.max(0.1, car.speedPercent ** 0.6) / 2) * 1;
    return { steer: Math.max(-1, Math.min(1, steer)), brake };
  };
}

for (const id of ['forest', 'desert']) {
  test(`${id}: a bot can drive a whole lap, staying on the road and finishing in a sensible time`, () => {
    const track = loadTrack(id);
    const car = new Car();
    const drive = botControls(track);
    let steps = 0;
    let offSteps = 0;
    let topSpeedSteps = 0;
    while (car.z < track.length && steps < 60 * 180) {
      car.update(DT, drive(car), track);
      steps += 1;
      if (car.offRoad) offSteps += 1;
      if (car.speedPercent > 0.95) topSpeedSteps += 1;
    }
    const seconds = steps / 60;
    assert.ok(car.z >= track.length, `lap not finished in 180 s (z=${car.z})`);
    assert.ok(seconds > 25 && seconds < 90, `lap took ${seconds.toFixed(1)} s`);
    assert.ok(offSteps / steps < 0.05, `${((100 * offSteps) / steps).toFixed(1)}% of the lap off the road`);
    assert.ok(topSpeedSteps / steps > 0.15, 'there are stretches where flat out is possible');
  });
}

test('a driver who never brakes or steers leaves the road at the first hard bend', () => {
  const track = loadTrack('desert');
  const car = new Car();
  let leftRoad = false;
  while (car.z < track.length * 0.5 && !leftRoad) {
    car.update(DT, {}, track);
    leftRoad = car.offRoad;
  }
  assert.ok(leftRoad, 'bends must matter');
});

test('the hairpin cannot be held flat out but can be taken after braking', () => {
  const track = bend(10);
  const flatOut = new Car();
  flatOut.speed = 12000;
  flatOut.z = 70 * 200;
  run(flatOut, track, 2, (car) => ({ steer: Math.max(-1, Math.min(1, -car.x * 3)) }));
  assert.equal(flatOut.offRoad, true, 'full-lock correction is not enough at top speed');

  const careful = new Car();
  careful.speed = 4000;
  careful.z = 70 * 200;
  run(careful, track, 3, (car) => ({ steer: Math.max(-1, Math.min(1, -car.x * 3)), brake: car.speedPercent > 0.4 ? 1 : 0 }));
  assert.ok(Math.abs(careful.x) < 1, `x=${careful.x}`);
});
