import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Car, CAR_DEFAULTS } from '../js/game/car.js';
import { findContacts, resolveContacts } from '../js/game/contact.js';
import { MODES, modeName, parseMode, recordsKey } from '../js/game/modes.js';
import { KMH, PLAYER_SIZE, Traffic } from '../js/game/traffic.js';
import { trafficMovers } from '../js/render/traffic-view.js';

const HALF = 1600;

/** A car at z, x with a speed, plus where it was one step ago. */
function player(z, x, speed, { dz = speed / 60, dx = 0 } = {}) {
  const car = new Car();
  car.z = z;
  car.x = x;
  car.speed = speed;
  return { car, before: { z: z - dz, x: x - dx } };
}

/** A vehicle on an otherwise empty road, moving at `speed`. */
function vehicle(type, lane, z, speed) {
  const traffic = new Traffic({ level: 0 });
  const v = traffic.add({ type, lane, z, speed });
  v.prevZ = z - speed / 60;
  return v;
}

const contactsFor = ({ car, before }, v) => findContacts([v], car, before, HALF);

test('no contact with a vehicle in the next lane or further along', () => {
  const v = vehicle('car', 0, 5000, 4000);
  assert.deepEqual(contactsFor(player(5000, 0, 6000), v), []);
  assert.deepEqual(contactsFor(player(5000 - PLAYER_SIZE.length - 5, v.x, 6000), v), []);
  assert.deepEqual(contactsFor(player(5000 + v.length + 5, v.x, 6000), v), []);
});

test('running into the back of somebody at speed is a crash and leaves the car behind them', () => {
  const v = vehicle('car', 1, 10000, 4000);
  const me = player(10000 - PLAYER_SIZE.length + 60, 0, 10000);
  const contacts = contactsFor(me, v);
  assert.equal(contacts.length, 1);
  assert.equal(contacts[0].kind, 'rear');
  assert.equal(resolveContacts(me.car, contacts, { roadHalf: HALF }), 'crash');
  assert.equal(me.car.crashes, 1);
  assert.ok(me.car.z + PLAYER_SIZE.length < v.z);
  assert.ok(me.car.speed < v.speed, 'the other one pulls away');
  assert.equal(me.car.yaw, 0, 'not thrown into the next lane');
});

test('a slight touch from behind is only a bump', () => {
  const v = vehicle('car', 1, 10000, 6000);
  const me = player(10000 - PLAYER_SIZE.length + 10, 0, 6600);
  assert.equal(resolveContacts(me.car, contactsFor(me, v), { roadHalf: HALF }), 'bump');
  assert.equal(me.car.crashes, 0);
  assert.ok(me.car.speed <= v.speed);
});

test('after the finish nothing worse than a bump happens', () => {
  const v = vehicle('car', 1, 10000, 0);
  const me = player(10000 - PLAYER_SIZE.length + 60, 0, 9000);
  assert.equal(resolveContacts(me.car, contactsFor(me, v), { roadHalf: HALF, crashes: false }), 'bump');
  assert.equal(me.car.crashes, 0);
});

test('steering into a flank pushes the car back and costs a little speed, once', () => {
  const v = vehicle('truck', 0, 10000, 4000);
  const reach = (PLAYER_SIZE.halfWidth + v.halfWidth) / HALF;
  const me = player(10400, v.x - reach + 0.01, 5000, { dx: 0.02 });
  me.car.yaw = 0.2; // pointing right, into the truck
  const contacts = contactsFor(me, v);
  assert.equal(contacts[0].kind, 'side');
  assert.equal(contacts[0].side, -1, 'the car is to its left');
  assert.equal(resolveContacts(me.car, contacts, { roadHalf: HALF }), 'scrape');
  assert.ok(me.car.x < v.x - reach, 'clear of the truck');
  assert.equal(me.car.yaw, 0);
  assert.equal(me.car.speed, 5000 * CAR_DEFAULTS.scrapeSpeed);
  assert.equal(me.car.crashes, 0);

  me.car.x = v.x - reach + 0.01; // still leaning on it in the next step
  assert.equal(resolveContacts(me.car, contacts, { roadHalf: HALF }), null);
  assert.equal(me.car.speed, 5000 * CAR_DEFAULTS.scrapeSpeed, 'no second charge straight away');
});

test('somebody coming from behind is left to the traffic to deal with', () => {
  const v = vehicle('car', 1, 10000, 8000);
  v.prevZ = 9000; // was entirely behind
  const me = player(10000 + v.length - 20, 0, 4000);
  me.before.z = v.prevZ + v.length + 1;
  assert.deepEqual(contactsFor(me, v), []);
});

test('a crash can be given the speed and direction it ends with', () => {
  const car = new Car();
  car.speed = 8000;
  car.crash({ clearX: 0, speed: 1234, yaw: 0 });
  assert.equal(car.speed, 1234);
  assert.equal(car.yaw, 0);
});

test('race types: parsing, names and separate records', () => {
  assert.equal(MODES.length, 4);
  assert.equal(parseMode('2', 0), 2);
  assert.equal(parseMode(null, 3), 3);
  assert.equal(parseMode('', 1), 1);
  assert.equal(parseMode('7', 1), 1);
  assert.equal(parseMode('x', 0), 0);
  assert.equal(modeName(0), 'Time trial');
  assert.equal(modeName(3), 'Heavy traffic');
  assert.equal(recordsKey('forest', 0), 'forest', 'records from before stay with the time trial');
  assert.equal(recordsKey('forest', 2), 'forest.traffic2');
  assert.equal(recordsKey('forest', 0, 'direct'), 'forest.direct', 'each way of steering has its own records');
  assert.equal(recordsKey('forest', 3, 'direct'), 'forest.direct.traffic3');
});

test('only somebody right behind the car is not drawn', () => {
  const traffic = new Traffic({ level: 0 });
  traffic.add({ lane: 1, z: 1000, speed: 100 * KMH }); // behind, same lane
  traffic.add({ lane: 0, z: 1000, speed: 100 * KMH }); // behind, next lane
  traffic.add({ lane: 1, z: 9000, speed: 100 * KMH }); // ahead
  const movers = trafficMovers(traffic.vehicles, { roadHalf: HALF, player: { z: 5000, x: 0 } });
  assert.deepEqual(movers.map((m) => [m.z, m.x === 0]), [[1000, false], [9000, true]]);
});
