import { test } from 'node:test';
import assert from 'node:assert/strict';

import { KMH, PLAYER_SIZE, Traffic, TRAFFIC_WINDOW } from '../js/game/traffic.js';

const DT = 1 / 60;
// A player who is out of everybody's way: far off the road, keeping pace with what is being watched.
const spectator = (z = 0, speed = 100 * KMH) => ({ z, x: 2.2, speed });

/** An empty road with hand-placed vehicles. */
const emptyRoad = () => new Traffic({ level: 0 });

/** Runs `seconds` of traffic. `player` may be a function of the time; `each` sees every step. */
function run(traffic, seconds, player, each) {
  const state = typeof player === 'function' ? player : null;
  let z = player?.z ?? 0;
  for (let step = 0; step < Math.round(seconds / DT); step += 1) {
    const now = step * DT;
    let me;
    if (state) me = state(now);
    else {
      z += player.speed * DT;
      me = { ...player, z };
    }
    traffic.update(DT, me);
    each?.(now, me);
  }
}

test('an empty road stays empty, lanes are counted from the right', () => {
  const traffic = emptyRoad();
  run(traffic, 2, spectator());
  assert.equal(traffic.vehicles.length, 0);
  assert.ok(traffic.laneX(0) > 0.6, 'lane 0 is on the right');
  assert.equal(traffic.laneX(1), 0);
  assert.ok(traffic.laneX(2) < -0.6);
});

test('keep right: with nothing in the way a driver moves all the way over', () => {
  const traffic = emptyRoad();
  const car = traffic.add({ lane: 2, z: 5000, desired: 120 * KMH });
  run(traffic, 12, spectator(0, 120 * KMH));
  assert.equal(car.lane, 0);
  assert.equal(car.target, null);
  assert.ok(Math.abs(car.x - traffic.laneX(0)) < 1e-6);
});

test('the indicator comes on before the car starts to move over', () => {
  const traffic = emptyRoad();
  const car = traffic.add({ lane: 1, z: 5000, desired: 120 * KMH });
  let indicated = null;
  let moved = null;
  run(traffic, 5, spectator(0, 120 * KMH), (time) => {
    if (indicated === null && car.blinker === 1) indicated = time;
    if (moved === null && car.x > 0.001) moved = time;
  });
  assert.ok(indicated !== null && moved !== null);
  assert.ok(moved - indicated >= 0.75, `indicated at ${indicated}, moved at ${moved}`);
  assert.equal(car.blinker, 0, 'off again afterwards');
});

test('a slower vehicle is overtaken on the left, then the driver moves back to the right', () => {
  const traffic = emptyRoad();
  const truck = traffic.add({ type: 'truck', lane: 0, z: 12000, desired: 80 * KMH });
  const car = traffic.add({ lane: 0, z: 0, desired: 140 * KMH });
  const lanes = [];
  run(traffic, 30, spectator(0, 130 * KMH), () => {
    if (lanes.at(-1) !== car.lane) lanes.push(car.lane);
    assert.ok(car.speed > 100 * KMH, 'never has to slow down much');
  });
  assert.deepEqual(lanes, [0, 1, 0]);
  assert.ok(car.z > truck.z + truck.length, 'it got past');
  assert.equal(truck.lane, 0);
});

test('nobody passes on the right: a faster car stays behind a slower one on its left', () => {
  const traffic = emptyRoad();
  const slow = traffic.add({ lane: 1, z: 6000, desired: 100 * KMH });
  const fast = traffic.add({ lane: 0, z: 0, desired: 160 * KMH });
  slow.cooldown = fast.cooldown = Infinity; // nobody changes lanes
  run(traffic, 20, spectator(0, 100 * KMH), () => {
    assert.ok(fast.z <= slow.z + 1, `passed on the right: ${fast.z} > ${slow.z}`);
  });
  assert.ok(Math.abs(fast.speed - slow.speed) < 10 * KMH);
});

test('in a slow queue the right lane may creep past, at most 20 km/h faster', () => {
  const traffic = emptyRoad();
  const slow = traffic.add({ lane: 1, z: 4000, desired: 30 * KMH });
  const other = traffic.add({ lane: 0, z: 0, desired: 120 * KMH, speed: 30 * KMH });
  slow.cooldown = other.cooldown = Infinity;
  run(traffic, 25, spectator(0, 40 * KMH), () => {
    if (other.z > slow.z) return; // past it: free to speed up again
    assert.ok(other.speed <= 51 * KMH, `${other.speed / KMH} km/h is too fast past a 30 km/h queue`);
  });
  assert.ok(other.z > slow.z, 'allowed to go by');
});

test('a queue forms behind a slow vehicle when the left lane is blocked, without contact', () => {
  const traffic = emptyRoad();
  const truck = traffic.add({ type: 'truck', lane: 0, z: 15000, desired: 80 * KMH });
  const wall = traffic.add({ lane: 1, z: 15500, desired: 80 * KMH });
  const car = traffic.add({ lane: 0, z: 0, desired: 180 * KMH });
  wall.cooldown = truck.cooldown = Infinity;
  run(traffic, 20, spectator(0, 80 * KMH), () => {
    assert.ok(car.z + car.length < truck.z, 'no contact');
    assert.equal(car.lane, 0, 'cannot pull out: somebody is there');
  });
  assert.ok(Math.abs(car.speed - truck.speed) < 5 * KMH);
});

test('traffic never drives into the back of the player, even after a sudden stop', () => {
  const traffic = emptyRoad();
  const car = traffic.add({ lane: 1, z: -5000, desired: 180 * KMH });
  car.cooldown = Infinity;
  const me = { z: 0, x: 0, speed: 180 * KMH };
  run(
    traffic,
    8,
    (time) => {
      if (time > 1) me.speed = 0; // as if against a wall
      me.z += me.speed * DT;
      return { ...me };
    },
    () => assert.ok(car.z + car.length <= me.z + 1, `drove into the player: ${car.z + car.length} > ${me.z}`),
  );
});

test('a lane change is given up when the player is alongside in that lane', () => {
  const traffic = emptyRoad();
  const truck = traffic.add({ type: 'truck', lane: 0, z: 12000, desired: 80 * KMH });
  const car = traffic.add({ lane: 0, z: 6000, speed: 140 * KMH, desired: 140 * KMH });
  truck.cooldown = Infinity;
  const me = { z: -9000, x: 0, speed: 140 * KMH };
  run(traffic, 1 * DT, () => ({ ...me }));
  assert.equal(car.target, 1, 'starts indicating left');
  assert.equal(car.blinker, -1);
  run(traffic, 0.5, () => ({ ...me, z: car.z - 300 })); // now the player is right beside it
  assert.equal(car.target, null);
  assert.equal(car.lane, 0);
  assert.equal(car.blinker, 0);
});

test('a driver makes room for somebody much faster coming from behind', () => {
  const traffic = emptyRoad();
  const car = traffic.add({ lane: 1, z: 0, desired: 120 * KMH });
  // Something to pass on the right every now and then, so the middle lane would otherwise be fine.
  const truck = traffic.add({ type: 'truck', lane: 0, z: 14000, desired: 85 * KMH });
  truck.cooldown = Infinity;
  const me = { z: -13000, x: 0, speed: 220 * KMH };
  run(traffic, 0.2, (time) => ({ ...me, z: me.z + me.speed * time }));
  assert.equal(car.target, 0);
  assert.equal(car.blinker, 1);
});

/** A long drive through generated traffic, with a player who changes speed and lane now and then. */
function drive(level, seed, seconds, each) {
  const traffic = new Traffic({ level, seed });
  const me = { z: 0, x: 0, speed: 0 };
  traffic.reset(me);
  run(
    traffic,
    seconds,
    (time) => {
      const wanted = [0, 150, 240, 240, 100, 200, 60, 240][Math.floor(time / 12) % 8] * KMH;
      me.speed += Math.max(-9000 * DT, Math.min(3000 * DT, wanted - me.speed));
      me.x = traffic.laneX(Math.floor(time / 17) % 3);
      me.z += me.speed * DT;
      return { ...me };
    },
    (time, player) => each?.(traffic, time, player),
  );
  return traffic;
}

test('long drives at every level: no overlaps, no passing on the right, trucks never on the left', () => {
  for (const level of [1, 2, 3]) {
    let rightPasses = 0;
    let changes = 0;
    const before = new Map();
    drive(level, 11 + level, 200, (traffic) => {
      const vehicles = traffic.vehicles;
      for (let i = 0; i < vehicles.length; i += 1) {
        const a = vehicles[i];
        assert.ok(a.type !== 'truck' || (a.lane < 2 && a.target !== 2), 'truck in the left lane');
        assert.ok(a.speed >= 0 && a.speed <= 215 * KMH);
        for (let j = 0; j < vehicles.length; j += 1) {
          const b = vehicles[j];
          if (i === j) continue;
          const sideways = Math.abs(a.x - b.x) * 1600 < a.halfWidth + b.halfWidth;
          const lengthways = a.z < b.z + b.length && b.z < a.z + a.length;
          assert.ok(!(sideways && lengthways), `level ${level}: ${a.type} ${a.id} and ${b.type} ${b.id} overlap`);

          // a, on the right, gets ahead of b at speed while both are settled in their lanes
          const pa = before.get(a.id);
          const pb = before.get(b.id);
          if (!pa || !pb || a.target !== null || b.target !== null || pa.target !== null || pb.target !== null) continue;
          if (a.lane < b.lane && pa.z <= pb.z && a.z > b.z && b.speed > 62 * KMH && a.speed > b.speed + 2 * KMH) rightPasses += 1;
        }
      }
      for (const v of vehicles) {
        const last = before.get(v.id);
        if (last && last.lane !== v.lane) changes += 1;
        before.set(v.id, { z: v.z, lane: v.lane, target: v.target });
      }
    });
    assert.equal(rightPasses, 0, `level ${level}: passes on the right`);
    assert.ok(changes > 10, `level ${level}: only ${changes} lane changes, drivers should be using all lanes`);
  }
});

test('slow drivers are found on the right, fast ones on the left', () => {
  const sum = { truck: [0, 0], slow: [0, 0], fast: [0, 0] };
  for (const seed of [1, 2, 3]) {
    drive(2, seed, 120, (traffic, time) => {
      if (time % 1 > DT) return;
      for (const v of traffic.vehicles) {
        const group = v.type === 'truck' ? 'truck' : v.desired <= 120 * KMH ? 'slow' : v.desired >= 160 * KMH ? 'fast' : null;
        if (!group) continue;
        sum[group][0] += v.lane;
        sum[group][1] += 1;
      }
    });
  }
  const mean = (group) => sum[group][0] / sum[group][1];
  assert.ok(mean('truck') < 0.15, `trucks ${mean('truck')}`);
  assert.ok(mean('slow') < 0.6, `slow cars ${mean('slow')}`);
  assert.ok(mean('fast') > mean('slow') + 0.4, `fast ${mean('fast')} vs slow ${mean('slow')}`);
});

test('the three levels differ, and each one rises and falls', () => {
  const average = [];
  for (const level of [1, 2, 3]) {
    const counts = [];
    drive(level, 5, 180, (traffic, time, me) => {
      if (time % 1 > DT) return;
      const { ahead, behind } = TRAFFIC_WINDOW;
      counts.push(traffic.vehicles.filter((v) => v.z > me.z - behind && v.z < me.z + ahead).length);
    });
    average.push(counts.reduce((a, b) => a + b, 0) / counts.length);
    assert.ok(Math.max(...counts) - Math.min(...counts) >= 3, `level ${level} does not vary: ${Math.min(...counts)}..${Math.max(...counts)}`);
  }
  assert.ok(average[1] > average[0] * 1.4 && average[2] > average[1] * 1.3, `averages ${average}`);
});

test('at the start the road just ahead is clear, and there is traffic further on', () => {
  const traffic = new Traffic({ level: 3, seed: 4 });
  assert.ok(traffic.vehicles.length >= 8);
  for (const v of traffic.vehicles) assert.ok(v.z >= TRAFFIC_WINDOW.startClear);
});

test('new vehicles only appear out of sight', () => {
  const seen = new Set();
  let first = true;
  drive(3, 9, 90, (traffic, time, me) => {
    for (const v of traffic.vehicles) {
      if (seen.has(v.id)) continue;
      seen.add(v.id);
      if (first) continue;
      const ahead = v.z - me.z;
      // the camera sits about 1700 behind the car and sees 48000 far
      assert.ok(ahead + v.length < -2000 || ahead > 47000, `appeared in view, ${Math.round(ahead)} ahead`);
    }
    first = false;
  });
});

test('the same seed gives the same traffic', () => {
  const snapshot = (t) => t.vehicles.map((v) => [v.id, v.type, v.lane, Math.round(v.z), Math.round(v.speed)]);
  assert.deepEqual(snapshot(drive(2, 42, 30)), snapshot(drive(2, 42, 30)));
  assert.notDeepEqual(snapshot(drive(2, 42, 30)), snapshot(drive(2, 43, 30)));
});

test('the player counts as a vehicle of a sensible size', () => {
  assert.ok(PLAYER_SIZE.length > 0 && PLAYER_SIZE.halfWidth * 2 < 1066);
});
