// Chase camera: follows the car with a little lag, both sideways and in the direction it points, so
// steering visibly moves and turns the car on screen before the view catches up. Runs in simulation
// time and keeps the previous values so the renderer can interpolate.
//
// What it follows is the direction the car points in the world (the road's heading plus the car's
// angle to the road), and it takes over only part of that turning (`follow`). The road renderer and
// the backdrop both use the result, so when the car drives straight, nothing in the distance moves,
// whatever the road is doing.

export const ChaseCameraDefaults = Object.freeze({
  lag: 0.09, // seconds the camera takes to close most of the sideways gap to the car
  yawLag: 0.12, // seconds it takes to turn to where the car points
  follow: 0.4, // how much of the car's turning the view takes over (1 = all of it, 0 = none)
  maxYaw: 0.55, // the view never turns further than this from the road (radians)
});

export class ChaseCamera {
  x = 0;
  prevX = 0;
  /** How far the view is turned away from the road direction (radians, positive = to the right). */
  yaw = 0;
  prevYaw = 0;
  #aim = 0; // smoothed direction of the car in the world, radians

  constructor({
    lag = ChaseCameraDefaults.lag,
    yawLag = ChaseCameraDefaults.yawLag,
    follow = ChaseCameraDefaults.follow,
    maxYaw = ChaseCameraDefaults.maxYaw,
  } = {}) {
    this.lag = lag;
    this.yawLag = yawLag;
    this.follow = follow;
    this.maxYaw = maxYaw;
  }

  /** Puts the camera straight onto the car (race start, teleports). */
  snap(carX, carYaw = 0, roadHeading = 0) {
    this.#aim = roadHeading + carYaw;
    this.x = carX;
    this.prevX = carX;
    this.yaw = this.#turn(roadHeading);
    this.prevYaw = this.yaw;
  }

  /** `carYaw` is relative to the road, `roadHeading` is the road's direction where the car is. */
  update(dt, carX, carYaw = 0, roadHeading = 0) {
    this.prevX = this.x;
    this.prevYaw = this.yaw;
    this.x += (carX - this.x) * (1 - Math.exp(-dt / this.lag));
    this.#aim += (roadHeading + carYaw - this.#aim) * (1 - Math.exp(-dt / Math.max(1e-3, this.yawLag)));
    this.yaw = this.#turn(roadHeading);
  }

  /** Camera x between the last two steps; alpha is the render interpolation factor. */
  at(alpha) {
    return this.prevX + (this.x - this.prevX) * alpha;
  }

  yawAt(alpha) {
    return this.prevYaw + (this.yaw - this.prevYaw) * alpha;
  }

  #turn(roadHeading) {
    const wanted = this.follow * (this.#aim - roadHeading);
    return Math.max(-this.maxYaw, Math.min(this.maxYaw, wanted));
  }
}
