// Traffic for the traffic mode: other road users on a motorway with German rules. Pure logic (no
// DOM) and deterministic for a given seed, so it is unit tested.
//
// The rules the drivers follow (right-hand traffic, German StVO):
//   - keep as far right as possible: go back to the right once that lane is free for a while;
//   - overtake on the left only; never pass on the right (in a slow queue, 60 km/h or less on the
//     left, passing on the right at up to 20 km/h more is allowed);
//   - on three lanes the middle lane may be held while there is something to pass in the right lane
//     every now and then, so drivers are more patient there than in the left lane;
//   - trucks stay out of the left lane;
//   - indicate before changing lanes.
//
// Lanes are numbered from the right: lane 0 is the slow lane. Positions are the same units as the
// car's: z = distance along the track of the vehicle's REAR (it keeps growing over the laps),
// x = sideways position in road half-widths (positive = right), speed in units per second.
//
// Only the stretch of road around the player is simulated. Vehicles that fall far behind or get far
// ahead are removed, and new ones appear out of sight, so that the number around the player follows
// the chosen traffic level.

import { clamp, createRng } from '../core/math.js';

/** World units per second that read as 1 km/h on the speedometer. */
export const KMH = 50;

/** density: average number of vehicles per 10000 units of road, all lanes together. */
export const TRAFFIC_LEVELS = Object.freeze({
  1: Object.freeze({ name: 'Light', density: 0.7 }),
  2: Object.freeze({ name: 'Medium', density: 1.4 }),
  3: Object.freeze({ name: 'Heavy', density: 2.3 }),
});

export const VEHICLE_TYPES = Object.freeze({
  car: Object.freeze({ length: 900, halfWidth: 270, accel: 1100, decel: 1800, headway: 1.0 }),
  van: Object.freeze({ length: 1150, halfWidth: 300, accel: 800, decel: 1600, headway: 1.2 }),
  truck: Object.freeze({ length: 2800, halfWidth: 360, accel: 450, decel: 1400, headway: 1.6 }),
});

/** The player's car as the traffic sees it. */
export const PLAYER_SIZE = Object.freeze({ length: 850, halfWidth: 240 });

// What drives on the road. `lanes`: how likely such a driver appears in the right / middle / left lane.
const PROFILES = Object.freeze([
  { type: 'truck', share: 0.2, kmh: [80, 90], lanes: [1, 0, 0] },
  { type: 'van', share: 0.12, kmh: [105, 130], lanes: [0.65, 0.35, 0] },
  { type: 'car', share: 0.22, kmh: [100, 120], lanes: [0.7, 0.3, 0] }, // relaxed
  { type: 'car', share: 0.3, kmh: [120, 150], lanes: [0.3, 0.65, 0.05] }, // normal
  { type: 'car', share: 0.16, kmh: [160, 210], lanes: [0.05, 0.4, 0.55] }, // fast
]);

export const VEHICLE_COLORS = Object.freeze({
  car: ['blue', 'yellow', 'green', 'purple', 'white', 'silver', 'black'],
  van: ['white', 'silver', 'blue'],
  truck: ['white', 'silver', 'green', 'blue'],
});

export const TRAFFIC_WINDOW = Object.freeze({
  ahead: 65000, // how far ahead of the player traffic exists
  behind: 10000, // ...and how far behind
  spawnFrom: 50000, // new vehicles appear beyond this distance ahead (past the draw distance)
  startClear: 6000, // at the start nothing stands closer than this in front of the player
});

const MIN_GAP = 150; // vehicles are never closer than this, bumper to bumper
const JAM_GAP = 600; // the gap drivers keep when standing
const MAX_BRAKE = 9000;
const SLOW_QUEUE = 60 * KMH; // at or below this, passing on the right is allowed...
const QUEUE_ADVANTAGE = 20 * KMH; // ...at most this much faster
const WORTH_OVERTAKING = 5 * KMH; // speed a driver must be losing before pulling out
const SIGNAL_TIME = 0.8; // seconds of indicating before the car starts to move over
const MOVE_TIME = 1.2; // seconds to cross into the next lane

const smooth = (t) => t * t * (3 - 2 * t);

export class Traffic {
  /** @param {{lanes?: number, roadWidth?: number, level?: number, seed?: number}} options level 0 = empty road */
  constructor({ lanes = 3, roadWidth = 3200, level = 2, seed = 1 } = {}) {
    this.lanes = lanes;
    this.half = roadWidth / 2;
    this.level = level;
    this.seed = seed;
    this.reset();
  }

  /** Sideways position of a lane's centre. */
  laneX(lane) {
    return 1 - (2 * lane + 1) / this.lanes;
  }

  /** The leftmost lane this kind of vehicle may use. */
  maxLane(type) {
    return type === 'truck' ? Math.max(0, this.lanes - 2) : this.lanes - 1;
  }

  /** Vehicles per 10000 units around distance z: the level's average, rising and falling along the way. */
  densityAt(z) {
    const level = TRAFFIC_LEVELS[this.level];
    if (!level) return 0;
    const [a, b] = this.phase;
    const wave = 1 + 0.35 * Math.sin((z / 120000) * Math.PI * 2 + a) + 0.25 * Math.sin((z / 47000) * Math.PI * 2 + b);
    return level.density * clamp(wave, 0.3, 1.7);
  }

  /** Starts again: fills the road ahead of the player. */
  reset(player = { z: 0, x: 0, speed: 0 }) {
    this.rng = createRng(this.seed);
    this.phase = [this.rng() * Math.PI * 2, this.rng() * Math.PI * 2];
    this.vehicles = [];
    this.nextId = 1;
    this.lastPlayerZ = player.z;

    const me = this.#playerBody(player);
    const target = this.#targetCount(player.z);
    const { startClear, ahead } = TRAFFIC_WINDOW;
    for (let attempt = 0; this.vehicles.length < target && attempt < target * 20; attempt += 1) {
      this.#spawn(player.z + startClear + this.rng() * (ahead - startClear), me);
    }
  }

  /**
   * Puts one vehicle on the road (used by the spawner and by tests).
   * @param {{type?: string, lane?: number, z: number, speed?: number, desired?: number, color?: string}} spec
   */
  add({ type = 'car', lane = 0, z, speed, desired, color }) {
    const size = VEHICLE_TYPES[type];
    const wanted = desired ?? speed ?? 100 * KMH;
    const vehicle = {
      id: this.nextId,
      type,
      color: color ?? VEHICLE_COLORS[type][this.nextId % VEHICLE_COLORS[type].length],
      z,
      prevZ: z,
      x: this.laneX(lane),
      prevX: this.laneX(lane),
      speed: speed ?? wanted,
      desired: wanted,
      length: size.length,
      halfWidth: size.halfWidth,
      lane,
      target: null, // the lane being moved into
      moving: false, // false while only indicating
      timer: 0,
      fromX: 0,
      blinker: 0, // -1 left, 1 right
      braking: false,
      accel: 0,
      cooldown: 0, // seconds until the driver thinks about changing lanes again
    };
    this.nextId += 1;
    this.vehicles.push(vehicle);
    return vehicle;
  }

  /**
   * Advances the traffic by dt seconds.
   * @param {{z: number, x: number, speed: number}} player
   */
  update(dt, player) {
    const me = this.#playerBody(player);
    this.lastPlayerZ = player.z;
    for (const v of this.vehicles) {
      v.prevZ = v.z;
      v.prevX = v.x;
    }
    this.#cull(me);
    const others = [...this.vehicles, me];
    this.#changeLanes(dt, me, others);
    this.#drive(dt, others);
    this.#replenish(me);
  }

  // ---- who is where -----------------------------------------------------------------------

  #playerBody({ z, x, speed }) {
    return { z, x, speed, prevZ: this.lastPlayerZ ?? z, isPlayer: true, ...PLAYER_SIZE };
  }

  /** Whether a vehicle takes up (or is moving into) a lane. */
  #inLane(o, lane) {
    if (!o.isPlayer) return o.lane === lane || o.target === lane;
    const laneHalf = this.half / this.lanes;
    return Math.abs(o.x - this.laneX(lane)) * this.half < laneHalf + o.halfWidth * 0.4;
  }

  #shares(a, b) {
    for (let lane = 0; lane < this.lanes; lane += 1) {
      if (this.#inLane(a, lane) && this.#inLane(b, lane)) return true;
    }
    return false;
  }

  /** True if every lane `a` takes up is left of every lane `b` takes up. */
  #isLeftOf(a, b) {
    let lowestOfA = Infinity;
    let highestOfB = -Infinity;
    for (let lane = 0; lane < this.lanes; lane += 1) {
      if (this.#inLane(a, lane)) lowestOfA = Math.min(lowestOfA, lane);
      if (this.#inLane(b, lane)) highestOfB = Math.max(highestOfB, lane);
    }
    return highestOfB >= 0 && lowestOfA !== Infinity && lowestOfA > highestOfB;
  }

  /** The nearest vehicles in a lane in front of and behind `v`. */
  #neighbours(v, lane, others) {
    let ahead = null;
    let behind = null;
    for (const o of others) {
      if (o === v || !this.#inLane(o, lane)) continue;
      if (o.z >= v.z) {
        if (!ahead || o.z < ahead.z) ahead = o;
      } else if (!behind || o.z > behind.z) behind = o;
    }
    return { ahead, behind };
  }

  // ---- changing lanes ---------------------------------------------------------------------

  #changeLanes(dt, me, others) {
    for (const v of this.vehicles) {
      v.cooldown = Math.max(0, v.cooldown - dt);
      if (v.target !== null) {
        this.#continueChange(v, dt, me, others);
        continue;
      }
      if (v.cooldown > 0 || this.#playerPressing(v, me)) continue;
      const lane = this.#wantedLane(v, others);
      if (lane !== null && this.#safeToMove(v, lane, others)) {
        v.target = lane;
        v.moving = false;
        v.timer = 0;
        v.blinker = lane > v.lane ? -1 : 1;
      }
    }
  }

  /** The speed a lane would allow: the driver's own, unless somebody slower is within sight. */
  #laneSpeed(v, ahead) {
    if (!ahead) return v.desired;
    const gap = ahead.z - (v.z + v.length);
    const sight = 3000 + v.speed * 3 + Math.max(0, v.speed - ahead.speed) * 3;
    return gap > sight ? v.desired : Math.min(v.desired, ahead.speed);
  }

  /** How many seconds a driver going at `speed` could stay in a lane before catching up with `ahead`. */
  #secondsFree(v, ahead, speed) {
    if (!ahead || speed <= ahead.speed) return Infinity;
    return Math.max(0, ahead.z - (v.z + v.length) - JAM_GAP) / (speed - ahead.speed);
  }

  #wantedLane(v, others) {
    const own = this.#neighbours(v, v.lane, others);
    const ownSpeed = this.#laneSpeed(v, own.ahead);
    const heldUp = ownSpeed < v.desired - WORTH_OVERTAKING;

    // 1. Held up: pull out to the left, if that lane is faster.
    if (heldUp && v.lane < this.maxLane(v.type)) {
      const left = this.#neighbours(v, v.lane + 1, others);
      if (this.#laneSpeed(v, left.ahead) > ownSpeed + WORTH_OVERTAKING) return v.lane + 1;
    }
    if (v.lane === 0) return null;

    const right = this.#neighbours(v, v.lane - 1, others);
    // 2. Keep right: go back when the lane to the right is good for a while. (Not while held up here:
    //    that would only lead to passing on the right.)
    if (!heldUp) {
      const patience = v.lane >= 2 ? 6 : 15; // seconds of free road needed
      if (this.#secondsFree(v, right.ahead, v.desired) > patience) return v.lane - 1;
    }
    // 3. Make room for somebody much faster coming up from behind.
    const follower = own.behind;
    if (follower && follower.speed > v.speed + 1000) {
      const time = (v.z - (follower.z + follower.length)) / (follower.speed - v.speed);
      if (time > 1.8 && time < 5 && this.#secondsFree(v, right.ahead, v.speed) > 5) return v.lane - 1;
    }
    return null;
  }

  /** Enough room in front and behind in that lane? */
  #safeToMove(v, lane, others) {
    for (const o of others) {
      if (o === v || !this.#inLane(o, lane)) continue;
      let gap;
      let need;
      if (o.z >= v.z) {
        gap = o.z - (v.z + v.length);
        need = 400 + v.speed * 0.35 + Math.max(0, v.speed - o.speed) * 1.5;
      } else {
        gap = v.z - (o.z + o.length);
        need = 400 + o.speed * 0.35 + Math.max(0, o.speed - v.speed) * (o.isPlayer ? 2 : 1.5);
      }
      if (gap < need) return false;
    }
    return true;
  }

  /** The player is close behind and could be about to go around: nobody swerves in front of them now. */
  #playerPressing(v, me) {
    if (me.z >= v.z || Math.abs(me.x - v.x) > 3 / this.lanes) return false;
    const gap = v.z - (me.z + me.length);
    return gap < Math.max(2500, (me.speed - v.speed) * 1.8);
  }

  /** The player is alongside, or all but there, in the lane `v` is heading for. */
  #playerInTheWay(v, me) {
    if (!this.#inLane(me, v.target) || this.#inLane(me, v.lane)) return false;
    const behind = v.z - (me.z + me.length);
    const inFront = me.z - (v.z + v.length);
    return behind <= Math.max(300, me.speed - v.speed) && inFront <= 300;
  }

  #continueChange(v, dt, me, others) {
    const inTheWay = this.#playerInTheWay(v, me);
    v.timer += dt;
    if (!v.moving) {
      if (inTheWay || (v.timer >= SIGNAL_TIME && !this.#safeToMove(v, v.target, others))) {
        v.target = null;
        v.blinker = 0;
        v.cooldown = 1;
      } else if (v.timer >= SIGNAL_TIME) {
        v.moving = true;
        v.timer = 0;
        v.fromX = v.x;
      }
      return;
    }

    const progress = Math.min(1, v.timer / MOVE_TIME);
    if (inTheWay && progress < 0.6) {
      // Swerve back to where it came from.
      [v.lane, v.target] = [v.target, v.lane];
      v.fromX = v.x;
      v.timer = 0;
      v.blinker = -v.blinker;
      return;
    }
    v.x = v.fromX + (this.laneX(v.target) - v.fromX) * smooth(progress);
    if (progress >= 1) {
      v.lane = v.target;
      v.target = null;
      v.moving = false;
      v.blinker = 0;
      v.cooldown = 2 + this.rng() * 2;
    }
  }

  // ---- speed and position -----------------------------------------------------------------

  /** "Intelligent driver model": accelerate towards the wanted speed, keep a distance that grows with speed. */
  #acceleration(v, others) {
    const type = VEHICLE_TYPES[v.type];
    let wanted = v.desired;
    let leader = null;
    let gap = Infinity;
    let passBrake = 0; // braking needed so as not to draw past somebody on the left

    for (const o of others) {
      if (o === v || o.z < v.z) continue;
      const distance = o.z - (v.z + v.length);
      if (this.#shares(v, o)) {
        if (distance < gap) {
          gap = distance;
          leader = o;
        }
      } else if (o.speed < wanted && distance < 1500 + v.speed + 2 * Math.max(0, v.speed - o.speed) && this.#isLeftOf(o, v)) {
        // No passing on the right. (A player who has all but stopped is simply driven past.)
        if (o.speed > SLOW_QUEUE) {
          wanted = Math.min(wanted, distance < 0 ? o.speed * 0.94 : o.speed); // alongside: drop back
          // Brake enough to be no faster by the time the two are level.
          const closing = Math.max(0, v.speed - o.speed);
          passBrake = Math.max(passBrake, (closing * closing) / (2 * Math.max(o.z - v.z, 600)));
        } else if (!o.isPlayer) {
          wanted = Math.min(wanted, o.speed + QUEUE_ADVANTAGE);
        }
      }
    }

    wanted = Math.max(wanted, 500);
    let accel = Math.max(-type.decel, type.accel * (1 - (v.speed / wanted) ** 4));
    if (passBrake > 0) accel = Math.min(accel, -passBrake);
    if (leader) {
      const closing = v.speed - leader.speed;
      const comfort = 2 * Math.sqrt(type.accel * type.decel);
      const desiredGap = JAM_GAP + Math.max(0, v.speed * type.headway + (v.speed * closing) / comfort);
      accel -= type.accel * (desiredGap / Math.max(gap, 50)) ** 2;
    }
    return Math.max(-MAX_BRAKE, accel);
  }

  #drive(dt, others) {
    // All drivers decide from the same picture, then everybody moves.
    for (const v of this.vehicles) v.accel = this.#acceleration(v, others);
    for (const v of this.vehicles) {
      v.speed = Math.max(0, v.speed + v.accel * dt);
      v.z += v.speed * dt;
      v.braking = v.accel < -600;
    }

    // Whatever the model says, nobody drives into the back of the vehicle in front (front ones first,
    // so that a sudden stop passes back down the queue).
    const order = [...this.vehicles].sort((a, b) => b.z - a.z);
    for (const v of order) {
      for (const o of others) {
        const wasBehind = v.prevZ + v.length <= o.prevZ + 1;
        if (o === v || !wasBehind || v.z + v.length <= o.z - MIN_GAP || !this.#shares(v, o)) continue;
        v.z = o.z - MIN_GAP - v.length;
        v.speed = Math.min(v.speed, o.speed);
        v.braking = true;
      }
    }
  }

  // ---- coming and going -------------------------------------------------------------------

  #cull(me) {
    const { ahead, behind } = TRAFFIC_WINDOW;
    this.vehicles = this.vehicles.filter((v) => v.z <= me.z + ahead + 8000 && v.z + v.length >= me.z - behind - 4000);
  }

  #targetCount(playerZ) {
    const { ahead, behind } = TRAFFIC_WINDOW;
    return Math.round((this.densityAt(playerZ + 30000) * (ahead + behind)) / 10000);
  }

  /** New vehicles appear far ahead when the player is quick, and come from behind when the player is slow. */
  #replenish(me) {
    const target = this.#targetCount(me.z);
    const { ahead, behind, spawnFrom } = TRAFFIC_WINDOW;
    for (let attempt = 0; this.vehicles.length < target && attempt < 2; attempt += 1) {
      const fromBehind = this.rng() < clamp((6500 - me.speed) / 3000, 0, 1);
      const z = fromBehind ? me.z - behind + this.rng() * 4000 : me.z + spawnFrom + this.rng() * (ahead - spawnFrom);
      this.#spawn(z, me, fromBehind);
    }
  }

  #spawn(z, me, fromBehind = false) {
    let roll = this.rng();
    const profile = PROFILES.find((p) => (roll -= p.share) < 0) ?? PROFILES[PROFILES.length - 1];

    let pick = this.rng();
    let choice = profile.lanes.findIndex((share) => (pick -= share) < 0);
    if (choice < 0) choice = 0;
    // The profile's right / middle / left, fitted to the number of lanes this road has.
    const lane = Math.min(choice === 2 ? this.lanes - 1 : choice, this.maxLane(profile.type));

    const [low, high] = profile.kmh;
    const desired = (low + this.rng() * (high - low)) * KMH;
    const colors = VEHICLE_COLORS[profile.type];
    const color = colors[Math.floor(this.rng() * colors.length)];
    if (fromBehind && desired < me.speed + 750) return; // would never catch up

    const size = VEHICLE_TYPES[profile.type];
    const candidate = { type: profile.type, lane, target: null, z, speed: desired, length: size.length };
    if (!this.#roomFor(candidate, me)) return;
    this.add({ type: profile.type, lane, z, desired, color });
  }

  /** Is there room to appear here without anybody having to brake hard? */
  #roomFor(v, me) {
    for (const o of [...this.vehicles, me]) {
      const [rear, front] = o.z >= v.z ? [v, o] : [o, v];
      // The same lane matters, and so does a slower vehicle on the left that may not be passed.
      const wouldPass = rear.speed > front.speed && front.speed > SLOW_QUEUE && this.#isLeftOf(front, rear);
      if (!this.#shares(v, o) && !wouldPass) continue;
      const gap = front.z - (rear.z + rear.length);
      const closing = Math.max(0, rear.speed - front.speed);
      if (gap < JAM_GAP + rear.speed + (closing * closing) / 3000) return false;
    }
    return true;
  }
}
