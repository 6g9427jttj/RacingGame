// Car physics. Pure logic (no DOM), so it runs in unit tests and can later drive AI cars and ghosts.
//
// Units: distances in world units (a segment is 200), speed in world units per second, lateral
// position `x` in road half-widths (-1 = left road edge, 0 = centre, 1 = right road edge).
//
// The model is deliberately arcade:
//   - Steering authority grows with speed (a stopped car cannot slide sideways).
//   - In a bend the car is pushed to the outside by an amount that grows with speed squared and
//     with how sharp the bend is, so hard bends need braking, easy ones can be taken flat out.
//   - Leaving the road slows the car down to a crawl until it is back on the tarmac.

import { approach, clamp } from '../core/math.js';
import { findSegment } from './track.js';

export const CAR_DEFAULTS = Object.freeze({
  maxSpeed: 12000, // world units per second; never more than one segment per 1/60 s step
  accel: 3000, // units/s^2 with the throttle down (0 to top speed in 4 s)
  braking: 12000, // units/s^2 with the brake down
  coast: 2400, // units/s^2 slowdown when neither gas nor brake is active
  offRoadDecel: 6000, // extra slowdown while off the road...
  offRoadLimit: 3000, // ...until the speed has dropped to this
  steerRate: 2, // road half-widths per second at full lock and top speed
  steerSpeedExponent: 0.6, // steering authority = (speed / maxSpeed) ^ this; lower = lighter at low speed
  centrifugal: 0.3, // sideways push in bends
  autoAccelerate: true, // the throttle is always on unless braking
  roadEdge: 1, // |x| beyond this counts as off the road
  maxX: 2.2, // furthest the car can get from the road centre (the verge ends here)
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
    this.offRoad = false;
    this.braking = false;
    this.lean = 0; // smoothed steering, for drawing
    this.push = 0; // sideways push of the last step in half-widths per second, for effects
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
    const percent = this.speedPercent;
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

    // Sideways movement: the driver's steering against the push of the bend.
    const authority = p.steerRate * percent ** p.steerSpeedExponent;
    const push = p.steerRate * percent * percent * segment.curve * p.centrifugal;
    this.push = -push;
    this.x = clamp(this.x + (authority * steer - push) * dt, -p.maxX, p.maxX);

    this.z += this.speed * dt;
    this.offRoad = Math.abs(this.x) > p.roadEdge;
    this.lean = approach(this.lean, steer, 6 * dt);
  }
}
