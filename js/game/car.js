// Car physics. Pure logic (no DOM), so it runs in unit tests and can later drive AI cars and ghosts.
//
// Units: distances in world units (a segment is 200), speed in world units per second, lateral
// position `x` in road half-widths (-1 = left road edge, 0 = centre, 1 = right road edge), angles in
// radians.
//
// The car really steers. Its direction is stored relative to the road (`yaw`, positive = pointing
// right of the road direction) and two things change it:
//
//   - Steering turns the car (`turnRate` radians per second at full lock, once the car is moving),
//     like a real steering wheel: the angle of the wheel sets how fast the car turns.
//   - A bend turns the road away underneath it. A right bend swings the road to the right, so a car
//     that is not steered keeps pointing where it pointed, which is now to the left of the road, and
//     slides to the outside. To follow a bend you have to hold the steering into it, in proportion to
//     how sharp it is and how fast you are going.
//
// Nothing else turns the car: the direction the car points in the world changes only by steering.
// (`align` can add a self-straightening towards the road direction as an optional driving aid, but it
// is off by default because it makes the car follow the bends by itself.)
//
// The car moves sideways along the road at speed * sin(yaw). Leaving the road slows the car down.

import { approach, clamp } from '../core/math.js';
import { findSegment } from './track.js';

export const CAR_DEFAULTS = Object.freeze({
  maxSpeed: 12000, // world units per second; never more than one segment per 1/60 s step
  accel: 3000, // units/s^2 with the gas down (0 to top speed in 4 s)
  braking: 12000, // units/s^2 with the brake down
  coast: 2400, // units/s^2 slowdown when neither gas nor brake is down
  offRoadDecel: 6000, // extra slowdown while off the road...
  offRoadLimit: 3000, // ...until the speed has dropped to this
  turnRate: 1.2, // radians per second the car turns at full steering (above turnSpeed)
  turnSpeed: 3500, // steering has full effect from this speed; below it, in proportion to speed
  align: 0, // optional aid: how quickly the car straightens itself towards the road direction (per second); 0 = off
  maxYaw: 0.9, // the car never points further than this away from the road direction (radians, ~50 deg), so it stays recoverable
  autoAccelerate: false, // true: the gas is always down unless braking
  roadEdge: 1, // |x| beyond this counts as off the road
  maxX: 2.2, // furthest the car can get from the road centre (the verge ends here)
  crashSpeed: 0.25, // fraction of its speed the car keeps after hitting something solid
  crashTime: 0.7, // seconds the crash lasts (the car is knocked aside and cannot crash again)
  crashGrace: 0.4, // extra seconds after that during which it cannot crash again
  scrapeSpeed: 0.9, // fraction of its speed the car keeps when it scrapes along another vehicle...
  scrapeTime: 0.6, // ...at most once in this many seconds
});

export class Car {
  /** @param {Partial<typeof CAR_DEFAULTS>} params live-tunable: edit car.params between steps */
  constructor(params = {}) {
    this.params = { ...CAR_DEFAULTS, ...params };
    this.reset();
  }

  reset(z = 0) {
    this.z = z; // distance driven along the track (grows past the track length every lap)
    this.speed = 0;
    this.x = 0;
    this.yaw = 0; // direction relative to the road, radians
    this.offRoad = false;
    this.braking = false;
    this.lean = 0; // smoothed steering input, for drawing
    this.roadTurn = 0; // how fast the road is turning away under the car, rad/s (for effects)
    this.crashTime = 0; // seconds left of the current crash (0 = not crashing), for effects
    this.crashSide = 0; // -1 / 1: which way the car was knocked
    this.crashes = 0; // crashes so far
    this.shield = 0; // seconds during which a new crash is ignored
    this.crashTarget = 0;
    this.scraping = 0; // seconds until another scrape costs speed again
  }

  /** True while the car can crash into something. */
  get canCrash() {
    return this.shield <= 0;
  }

  /**
   * The car has hit a solid object: it loses most of its speed, is knocked back towards `clearX`
   * (a sideways position clear of the object) and is protected from further hits for a moment.
   * `speed` and `yaw` override what is left of the speed and which way the car ends up pointing.
   */
  crash({ clearX, speed, yaw }) {
    const p = this.params;
    this.crashes += 1;
    this.crashTime = p.crashTime;
    this.shield = p.crashTime + p.crashGrace;
    this.crashTarget = clamp(clearX, -p.maxX, p.maxX);
    this.crashSide = this.crashTarget >= this.x ? 1 : -1;
    this.speed = speed ?? this.speed * p.crashSpeed;
    this.yaw = clamp(yaw ?? this.crashSide * 0.4, -p.maxYaw, p.maxYaw);
  }

  /**
   * The car has touched the flank of another vehicle: it is put beside it at `x` and stops pointing
   * into it. `side` is 1 if the car is to the right of the vehicle, -1 if to the left.
   * @returns {boolean} true when this is a new scrape that cost some speed
   */
  sideswipe(side, x) {
    this.x = clamp(x, -this.params.maxX, this.params.maxX);
    if (this.yaw * side < 0) this.yaw = 0;
    if (this.scraping > 0) return false;
    this.speed *= this.params.scrapeSpeed;
    this.scraping = this.params.scrapeTime;
    return true;
  }

  get speedPercent() {
    return clamp(this.speed / this.params.maxSpeed, 0, 1);
  }

  /** Completed laps (0 on the first lap). */
  lap(track) {
    return Math.floor(this.z / track.length);
  }

  /**
   * Advances the car by dt seconds.
   * @param {{steer?: number, throttle?: number, brake?: number}} controls steer -1..1, others 0..1
   */
  update(dt, { steer = 0, throttle = 0, brake = 0 } = {}, track) {
    const p = this.params;
    const segment = findSegment(track, this.z);

    // Speed.
    const gas = p.autoAccelerate ? 1 : throttle;
    let accel;
    if (brake > 0) accel = -p.braking * brake;
    else if (gas > 0) accel = p.accel * gas;
    else accel = -p.coast;
    if (this.offRoad && this.speed > p.offRoadLimit) accel -= p.offRoadDecel;
    this.speed = clamp(this.speed + accel * dt, 0, p.maxSpeed);
    this.braking = brake > 0 && this.speed > 0;

    // Direction: steering against the turning road, with a little self-straightening.
    const grip = clamp(this.speed / p.turnSpeed, 0, 1);
    // The road turns under the car in proportion to the distance the car travels along it.
    this.roadTurn = (segment.curve * this.speed * Math.cos(this.yaw)) / (track.segmentLength * track.segmentLength);
    const turn = steer * p.turnRate * grip - this.roadTurn - p.align * this.yaw;
    this.yaw = clamp(this.yaw + turn * dt, -p.maxYaw, p.maxYaw);

    // Position: along the road at full speed, sideways by the direction the car is pointing.
    this.x = clamp(this.x + ((this.speed * Math.sin(this.yaw)) / (track.roadWidth / 2)) * dt, -p.maxX, p.maxX);
    this.z += this.speed * Math.cos(this.yaw) * dt;

    // A crash also shoves the car sideways, out of the object it hit.
    if (this.crashTime > 0) {
      this.x = approach(this.x, this.crashTarget, 3.5 * dt);
      this.crashTime = Math.max(0, this.crashTime - dt);
    }
    this.shield = Math.max(0, this.shield - dt);
    this.scraping = Math.max(0, this.scraping - dt);

    this.offRoad = Math.abs(this.x) > p.roadEdge;
    this.lean = approach(this.lean, steer, 6 * dt);
  }
}
