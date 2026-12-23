import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { buildTrack, findSegment, headingAt } from '../js/game/track.js';
import { Car, CAR_DEFAULTS } from '../js/game/car.js';
import { ChaseCamera } from '../js/game/camera.js';
import { findCollision } from '../js/game/collision.js';
import { autopilotSteer } from '../js/game/autopilot.js';

const DT = 1 / 60;
const near = (a, b, eps = 1e-9, message = '') => assert.ok(Math.abs(a - b) <= eps, `${message} ${a} is not within ${eps} of ${b}`.trim());
const GAS = { throttle: 1 };
const straight = () => buildTrack({ sections: [{ hold: 600 }] });
/** A straight, then a long held bend. Cars placed at z = 70 segments are inside the bend. */
const bend = (curve) => buildTrack({ sections: [{ hold: 60 }, { enter: 5, hold: 500, leave: 5, curve }], closeLoop: false });
const loadTrack = (id) => buildTrack(JSON.parse(readFileSync(new URL(`../tracks/${id}.json`, import.meta.url), 'utf8')));
const classic = (params = {}) => new Car({ handling: 'classic', ...params });
const inBend = (speed, make = classic) => {
  const car = make();
  car.speed = speed;
  car.z = 70 * 200;
  return car;
};

function run(car, track, seconds, controls) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i += 1) car.update(DT, typeof controls === 'function' ? controls(car, i) : controls, track);
}

// ---- speed ------------------------------------------------------------------------------------

test('with the gas down the car reaches top speed in about four seconds', () => {
  const car = new Car();
  const track = straight();
  run(car, track, 2, GAS);
  assert.ok(car.speed > 5000 && car.speed < 7000, `speed after 2 s: ${car.speed}`);
  run(car, track, 2.1, GAS);
  assert.equal(car.speed, CAR_DEFAULTS.maxSpeed);
});

test('without the gas the car does not move; with autoAccelerate it drives by itself', () => {
  const manual = new Car();
  run(manual, straight(), 2, {});
  assert.equal(manual.speed, 0);
  const auto = new Car({ autoAccelerate: true });
  run(auto, straight(), 2, {});
  assert.ok(auto.speed > 5000);
});

test('speed never exceeds the maximum or goes negative', () => {
  const car = new Car();
  const track = straight();
  run(car, track, 10, GAS);
  assert.equal(car.speed, CAR_DEFAULTS.maxSpeed);
  run(car, track, 5, { brake: 1 });
  assert.equal(car.speed, 0);
  assert.equal(car.braking, false, 'a stopped car is not "braking"');
});

test('the car never moves more than one segment per simulation step', () => {
  const car = new Car();
  run(car, straight(), 6, GAS);
  assert.ok(car.speed * DT <= 200 + 1e-9);
});

test('braking stops the car from top speed in about a second', () => {
  const car = new Car();
  const track = straight();
  run(car, track, 6, GAS);
  run(car, track, 0.5, { brake: 1 });
  assert.ok(car.speed < CAR_DEFAULTS.maxSpeed * 0.6, `speed ${car.speed}`);
  assert.equal(car.braking, true);
});

test('brake wins over gas; lifting off coasts the car down', () => {
  const car = new Car();
  const track = straight();
  run(car, track, 5, GAS);
  const fast = car.speed;
  run(car, track, 0.5, { throttle: 1, brake: 1 });
  assert.ok(car.speed < fast - 3000);
  const slower = car.speed;
  run(car, track, 0.5, {});
  assert.ok(car.speed < slower && car.speed > slower - 2000);
});

// ---- classic handling: the steering turns the car ---------------------------------------------

test('a stopped car cannot steer; steering grows with speed up to turnSpeed', () => {
  const track = straight();
  const stopped = classic();
  run(stopped, track, 1, { steer: 1 });
  assert.equal(stopped.yaw, 0);
  assert.equal(stopped.x, 0);

  const yawAfter = (speed) => {
    const car = classic();
    car.speed = speed;
    car.update(DT, { steer: 1, brake: 1e-9 }, track);
    return car.yaw;
  };
  assert.ok(yawAfter(1000) < yawAfter(2000) && yawAfter(2000) < yawAfter(3500));
  assert.ok(Math.abs(yawAfter(12000) - yawAfter(3500)) < 1e-4, 'full authority from turnSpeed up');
});

test('steering turns the car (yaw), and the turned car drifts across the road', () => {
  const track = straight();
  const right = classic();
  right.speed = 8000;
  run(right, track, 0.5, { steer: 1, throttle: 1 });
  const left = classic();
  left.speed = 8000;
  run(left, track, 0.5, { steer: -1, throttle: 1 });
  assert.ok(right.yaw > 0.1 && right.x > 0.3, `yaw ${right.yaw} x ${right.x}`);
  assert.ok(Math.abs(right.yaw + left.yaw) < 1e-9 && Math.abs(right.x + left.x) < 1e-9, 'symmetric');
});

test('steering turns the car at a steady rate; letting go keeps the direction (nothing straightens it by itself)', () => {
  const track = straight();
  const car = classic();
  car.speed = 8000;
  const rate = 0.5 * CAR_DEFAULTS.turnRate;
  run(car, track, 0.5, { steer: 0.5, throttle: 1 });
  near(car.yaw, rate * 0.5, 1e-9);
  run(car, track, 0.5, { steer: 0.5, throttle: 1 });
  near(car.yaw, rate * 1.0, 1e-9, 'the angle keeps growing while the steering is held');
  const held = car.yaw;
  run(car, track, 2, { throttle: 1 });
  near(car.yaw, held, 1e-9);
});

test('the optional steering aid (align) brings the car back in line with the road', () => {
  const car = classic({ align: 3 });
  car.speed = 8000;
  run(car, straight(), 1.5, { steer: 0.5, throttle: 1 });
  near(car.yaw, (0.5 * CAR_DEFAULTS.turnRate) / 3, 0.02);
  run(car, straight(), 1.5, { throttle: 1 });
  assert.ok(Math.abs(car.yaw) < 0.01, `yaw after letting go ${car.yaw}`);
});

test('the car never points further than maxYaw from the road', () => {
  const car = classic();
  car.speed = 12000;
  run(car, straight(), 5, { steer: 1, throttle: 1 });
  assert.ok(Math.abs(car.yaw) <= CAR_DEFAULTS.maxYaw + 1e-9);
  near(car.yaw, CAR_DEFAULTS.maxYaw, 1e-9, 'a held full lock turns the car as far as it can go');
});

// ---- bends ------------------------------------------------------------------------------------

test('a right-hand bend swings the road away: unsteered, the car ends up pointing left and slides outside', () => {
  const right = inBend(12000);
  run(right, bend(4), 1.2, { throttle: 1 });
  assert.ok(right.yaw < -0.1, `yaw ${right.yaw}`);
  assert.ok(right.x < -0.3, `x ${right.x}`);
  const left = inBend(12000);
  run(left, bend(-4), 1.2, { throttle: 1 });
  assert.ok(left.yaw > 0.1 && left.x > 0.3);
});

test('the bend demands more steering the sharper it is and the faster you go', () => {
  const turn = (speed, curve) => {
    const car = inBend(speed);
    car.update(DT, { brake: 1e-9 }, bend(curve));
    return Math.abs(car.roadTurn);
  };
  assert.ok(turn(12000, 4) > turn(6000, 4) * 1.9, 'proportional to speed');
  assert.ok(turn(12000, 8) > turn(12000, 4) * 1.9, 'proportional to the bend');
  assert.equal(turn(12000, 0), 0);
});

test('no self-steering: an unsteered car keeps pointing the way it pointed in the world, whatever the road does', () => {
  // The direction in the world is the road direction plus the car's angle to the road. Without
  // steering it must not change, however the road bends under the car.
  for (const curve of [2, 4, -3]) {
    const track = bend(curve);
    const car = inBend(6000);
    const world = () => headingAt(track, car.z) + car.yaw;
    const before = world();
    run(car, track, 0.8, { throttle: 1 });
    assert.ok(Math.abs(car.yaw) > 0.1, 'the road really did turn away from the car');
    assert.ok(Math.abs(world() - before) < 0.03, `curve ${curve}: the car turned by ${(world() - before).toFixed(3)} rad by itself`);
  }
});

test('steering into the bend by exactly the road turn keeps the car on the road; half of it does not', () => {
  const track = bend(3);
  const exact = inBend(9000);
  run(exact, track, 3, (c) => ({ throttle: 1, steer: Math.min(1, c.roadTurn / CAR_DEFAULTS.turnRate) }));
  assert.equal(exact.offRoad, false);
  assert.ok(Math.abs(exact.yaw) < 0.1, `yaw ${exact.yaw}`);

  const half = inBend(9000);
  run(half, track, 3, (c) => ({ throttle: 1, steer: Math.min(1, c.roadTurn / CAR_DEFAULTS.turnRate) * 0.5 }));
  assert.equal(half.offRoad, true, 'half the steering is not enough');
});

test('steering with the road in view (the autopilot) holds the car on the road in a bend', () => {
  const track = bend(3);
  const car = inBend(9000);
  run(car, track, 4, (c) => ({ throttle: 1, steer: autopilotSteer(c) }));
  assert.ok(Math.abs(car.x) < 0.1, `x=${car.x}`);
  assert.equal(car.offRoad, false);
});

test('without steering a driver leaves the road in every kind of bend, even gentle ones', () => {
  for (const curve of [2, 4, -4, 8]) {
    const car = inBend(10000);
    let left = false;
    for (let i = 0; i < 60 * 8 && !left; i += 1) {
      car.update(DT, { throttle: 1 }, bend(curve));
      left = car.offRoad;
    }
    assert.ok(left, `curve ${curve} did not push the car off the road`);
  }
});

test('the hairpin cannot be taken flat out even at full lock, but can after braking', () => {
  const track = bend(10);
  const feedback = (c) => ({ steer: Math.max(-1, Math.min(1, (c.roadTurn + 3 * (-c.x * 0.3 - c.yaw)) / CAR_DEFAULTS.turnRate)) });
  const flatOut = inBend(12000);
  run(flatOut, track, 2.5, (c) => ({ ...feedback(c), throttle: 1 }));
  assert.equal(flatOut.offRoad, true, 'full lock is not enough at top speed');

  const careful = inBend(4000);
  run(careful, track, 4, (c) => ({ ...feedback(c), throttle: c.speedPercent < 0.33 ? 1 : 0 }));
  assert.ok(Math.abs(careful.x) < 1, `x=${careful.x}`);
});

// ---- off road, laps ---------------------------------------------------------------------------

test('driving off the road slows the car to the crawl limit; coming back restores speed', () => {
  const car = classic();
  const track = straight();
  run(car, track, 5, GAS);
  run(car, track, 2, { steer: 1, throttle: 1 }); // out of the right side
  assert.equal(car.offRoad, true);
  run(car, track, 3, { steer: 0, throttle: 1 });
  assert.ok(Math.abs(car.speed - CAR_DEFAULTS.offRoadLimit) < 120, `speed ${car.speed}`); // hovers at the limit
  run(car, track, 6, (c) => ({ steer: autopilotSteer(c), throttle: 1 })); // steer back onto the tarmac
  assert.equal(car.offRoad, false);
  run(car, track, 4, GAS);
  assert.ok(car.speed > 9000, 'accelerates again on the tarmac');
});

test('the car cannot leave the verge', () => {
  const car = classic({ align: 0.01, maxYaw: 1.2 });
  car.speed = 12000;
  run(car, straight(), 10, { steer: 1, throttle: 1 });
  assert.equal(car.x, CAR_DEFAULTS.maxX);
});

test('lap counting follows the distance driven', () => {
  const track = straight();
  const car = classic();
  assert.equal(car.lap(track), 0);
  car.z = track.length - 1;
  assert.equal(car.lap(track), 0);
  car.z = track.length + 5;
  assert.equal(car.lap(track), 1);
});

test('lean follows steering smoothly', () => {
  const car = classic();
  car.speed = 5000;
  car.update(DT, { steer: 1, throttle: 1 }, straight());
  assert.ok(car.lean > 0 && car.lean < 0.5);
  run(car, straight(), 1, { steer: 1, throttle: 1 });
  assert.equal(car.lean, 1);
});

// ---- direct handling: the steering moves the car across the road --------------------------------

const direct = (params = {}) => new Car({ handling: 'direct', ...params });

test('direct is the default handling', () => {
  assert.equal(CAR_DEFAULTS.handling, 'direct');
});

test('direct: tilting moves the car across, levelling stops it where it is', () => {
  const track = straight();
  const car = direct();
  car.speed = 9000;
  run(car, track, 0.5, { steer: 0.5, throttle: 1 });
  near(car.slide, 0.5 * CAR_DEFAULTS.sideSpeed, 0.01);
  assert.ok(car.x > 0.25 && car.x < 0.4, `x=${car.x}`);
  assert.ok(car.yaw > 0, 'points the way it is moving');
  const there = car.x;
  run(car, track, 1, { throttle: 1 });
  assert.ok(car.x - there < 0.06, `ran on by ${car.x - there} after levelling`);
  near(car.yaw, 0, 0.001);
  const held = car.x;
  run(car, track, 2, { throttle: 1 });
  near(car.x, held, 0.002, 'and stays there');
});

test('direct: a lane change takes well under a second and needs no counter-steering', () => {
  const car = direct();
  car.speed = 12000;
  const lane = 2 / 3; // of three lanes, in road half-widths
  let seconds = 0;
  while (car.x < lane * 0.9 && seconds < 3) {
    car.update(DT, { steer: 0.7, throttle: 1 }, straight());
    seconds += DT;
  }
  assert.ok(seconds > 0.4 && seconds < 0.8, `${seconds.toFixed(2)} s`);
});

test('direct: a stopped car does not move sideways, and a slow one only a little', () => {
  const track = straight();
  const stopped = direct();
  run(stopped, track, 1, { steer: 1 });
  assert.equal(stopped.x, 0);
  assert.equal(stopped.yaw, 0);
  const slow = direct();
  slow.speed = 700;
  slow.update(1, { steer: 1 }, track);
  assert.ok(slow.x < 0.5, `x=${slow.x}`);
});

test('direct: a bend pushes outward, more the sharper it is and the faster you go', () => {
  const push = (speed, curve) => {
    const car = inBend(speed, direct);
    car.update(DT, { brake: 1e-9 }, bend(curve));
    return car.push;
  };
  near(push(12000, 4), 4 * CAR_DEFAULTS.bendPush, 0.001);
  near(push(6000, 4), push(12000, 4) / 4, 0.001, 'with the square of the speed');
  near(push(12000, -8), -2 * push(12000, 4), 0.001);
  const car = inBend(10000, direct);
  run(car, bend(4), 0.5, { throttle: 1 });
  assert.ok(car.x < -0.1, `a right bend carries the car left: x=${car.x}`);
});

test('direct: without steering the car leaves the road in every kind of bend, even gentle ones', () => {
  for (const curve of [2, 4, -4, 7]) {
    const car = inBend(10000, direct);
    let left = false;
    for (let i = 0; i < 60 * 8 && !left; i += 1) {
      car.update(DT, { throttle: 1 }, bend(curve));
      left = car.offRoad;
    }
    assert.ok(left, `curve ${curve} did not push the car off the road`);
  }
});

test('direct: holding the right amount of tilt keeps the car in its lane through a bend', () => {
  const track = bend(5);
  const car = inBend(12000, direct);
  run(car, track, 3, (c) => ({ throttle: 1, steer: c.push / CAR_DEFAULTS.sideSpeed }));
  assert.ok(Math.abs(car.x) < 0.1, `x=${car.x}`);
  near(car.push / CAR_DEFAULTS.sideSpeed, (5 * CAR_DEFAULTS.bendPush) / CAR_DEFAULTS.sideSpeed, 0.001);
});

test('direct: every bend on the tracks can be held flat out, with tilt to spare', () => {
  for (const id of ['forest', 'desert']) {
    const sharpest = Math.max(...loadTrack(id).segments.map((s) => Math.abs(s.curve)));
    const needed = (sharpest * CAR_DEFAULTS.bendPush) / CAR_DEFAULTS.sideSpeed;
    assert.ok(needed > 0.5 && needed < 0.85, `${id}: sharpest bend ${sharpest} needs ${needed.toFixed(2)} of full tilt`);
  }
});

test('direct: the autopilot holds the road and finds its line', () => {
  const car = inBend(11000, direct);
  car.x = 0.8;
  run(car, bend(6), 3, (c) => ({ throttle: 1, steer: autopilotSteer(c, -0.5) }));
  assert.ok(Math.abs(car.x + 0.5) < 0.05, `x=${car.x}`);
});

/** Steers by holding against the push and aiming for the middle; reacts a fifth of a second late. */
function directBot(p = CAR_DEFAULTS) {
  const seen = [];
  return (car) => {
    seen.push({ x: car.x, push: car.push });
    const then = seen[Math.max(0, seen.length - 13)];
    return { steer: Math.max(-1, Math.min(1, (then.push - 1.2 * then.x) / p.sideSpeed)), throttle: 1 };
  };
}

for (const id of ['forest', 'desert']) {
  test(`${id}, direct: a slow-reacting bot gets round flat out, but has to steer`, () => {
    const track = loadTrack(id);
    const car = direct();
    const drive = directBot();
    let steps = 0;
    let offSteps = 0;
    let busySteps = 0;
    let crashes = 0;
    while (car.z < track.length && steps < 60 * 180) {
      const controls = drive(car);
      const before = car.z;
      car.update(DT, controls, track);
      if (findCollision(track, before, car.z, car.x)) crashes += 1;
      steps += 1;
      if (car.offRoad) offSteps += 1;
      if (Math.abs(controls.steer) > 0.2) busySteps += 1;
    }
    assert.ok(car.z >= track.length);
    assert.equal(crashes, 0);
    assert.ok(offSteps / steps < 0.02, `${((100 * offSteps) / steps).toFixed(1)}% off the road`);
    assert.ok(busySteps / steps > 0.25, `steering only ${((100 * busySteps) / steps).toFixed(0)}% of the time`);
  });
}

// ---- chase camera -----------------------------------------------------------------------------

test('the chase camera lags behind the car and then catches up', () => {
  const camera = new ChaseCamera({ lag: 0.1, yawLag: 0.1, follow: 0.5 });
  camera.update(DT, 1, 0.3);
  assert.ok(camera.x > 0 && camera.x < 0.5, 'moves a little in the first step');
  assert.ok(camera.yaw > 0 && camera.yaw < 0.08);
  for (let i = 0; i < 90; i += 1) camera.update(DT, 1, 0.3);
  assert.ok(Math.abs(camera.x - 1) < 0.01 && Math.abs(camera.yaw - 0.15) < 0.005, 'takes over half of the turn');
  camera.snap(-1, -0.2);
  assert.equal(camera.x, -1);
  assert.equal(camera.yawAt(0.5), -0.1);
});

test('the chase camera turns with the car in the world, not with the road', () => {
  const camera = new ChaseCamera({ follow: 0.5 });
  camera.snap(0, 0, 0);
  // the road swings 0.4 rad to the right while the car keeps pointing where it did
  for (let i = 0; i < 120; i += 1) camera.update(DT, 0, -0.4, 0.4);
  assert.ok(Math.abs(camera.yaw + 0.2) < 0.01, `view yaw ${camera.yaw}: half way between road and car`);
  // whereas a car that follows the road takes the view with it
  for (let i = 0; i < 120; i += 1) camera.update(DT, 0, 0, 0.4);
  assert.ok(Math.abs(camera.yaw) < 0.01);
});

test('camera interpolation is between the last two steps', () => {
  const camera = new ChaseCamera();
  camera.update(DT, 1, 0.2);
  assert.equal(camera.at(0), camera.prevX);
  assert.equal(camera.at(1), camera.x);
  assert.equal(camera.yawAt(0), camera.prevYaw);
  assert.equal(camera.yawAt(1), camera.yaw);
});

// ---- a bot that has to steer through every bend proves the model is playable on the tracks ----

/**
 * A simple driver: brakes when the bend ahead is too sharp for its speed, and steers by the amount the
 * road is turning plus a correction that brings it back to the road centre. Not clever, but if it
 * cannot stay on the road the model is broken.
 */
function botControls(track, p = CAR_DEFAULTS) {
  return (car) => {
    const here = findSegment(track, car.z);
    let ahead = 0;
    for (let i = 1; i <= 35; i += 1) {
      ahead = Math.max(ahead, Math.abs(track.segments[(here.index + i) % track.segments.length].curve));
    }
    const safe = 2.8 / Math.max(ahead, 0.01); // speed fraction at which the bend takes 70% of full lock
    const grip = Math.max(0.2, Math.min(1, car.speed / p.turnSpeed));
    const wantedYaw = Math.max(-0.3, Math.min(0.3, -0.35 * car.x));
    const wantedTurn = car.roadTurn + p.align * wantedYaw + 4 * (wantedYaw - car.yaw);
    return {
      steer: Math.max(-1, Math.min(1, wantedTurn / (p.turnRate * grip))),
      throttle: car.speedPercent < safe ? 1 : 0,
      brake: car.speedPercent > safe * 1.08 ? 1 : 0,
    };
  };
}

for (const id of ['forest', 'desert']) {
  test(`${id}: a bot can drive a whole lap, steering through every bend, in a sensible time`, () => {
    const track = loadTrack(id);
    const car = classic();
    const drive = botControls(track);
    let steps = 0;
    let offSteps = 0;
    let busySteps = 0;
    let crashes = 0;
    while (car.z < track.length && steps < 60 * 180) {
      const controls = drive(car);
      const before = car.z;
      car.update(DT, controls, track);
      if (findCollision(track, before, car.z, car.x)) crashes += 1;
      steps += 1;
      if (car.offRoad) offSteps += 1;
      if (Math.abs(controls.steer) > 0.25) busySteps += 1;
    }
    const seconds = steps / 60;
    assert.ok(car.z >= track.length, `lap not finished in 180 s (z=${car.z})`);
    assert.ok(seconds > 28 && seconds < 90, `lap took ${seconds.toFixed(1)} s`);
    assert.equal(crashes, 0, 'a driver who stays on the road never touches the scenery');
    assert.ok(offSteps / steps < 0.05, `${((100 * offSteps) / steps).toFixed(1)}% of the lap off the road`);
    assert.ok(busySteps / steps > 0.3, 'the driver had to steer for a good part of the lap');
  });
}

test('a driver who only uses the gas leaves the road at the first bend', () => {
  const track = loadTrack('desert');
  const car = classic({ autoAccelerate: true });
  let leftRoad = false;
  while (car.z < track.length * 0.5 && !leftRoad) {
    car.update(DT, {}, track);
    leftRoad = car.offRoad;
  }
  assert.ok(leftRoad, 'bends must matter');
});
