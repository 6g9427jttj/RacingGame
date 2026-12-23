// Chase camera: follows the car with a little lag, both sideways and in the direction it points, so
// steering visibly moves and turns the car on screen before the view catches up. Runs in simulation
// time and keeps the previous values so the renderer can interpolate.

export const ChaseCameraDefaults = Object.freeze({
  lag: 0.09, // seconds the camera takes to close most of the sideways gap to the car
  yawLag: 0.12, // seconds it takes to turn to where the car points
  maxYaw: 0.55, // the camera never turns further than this (radians); a car that spins out turns on its own
});

export class ChaseCamera {
  x = 0;
  prevX = 0;
  yaw = 0;
  prevYaw = 0;

  constructor({
    lag = ChaseCameraDefaults.lag,
    yawLag = ChaseCameraDefaults.yawLag,
    maxYaw = ChaseCameraDefaults.maxYaw,
  } = {}) {
    this.lag = lag;
    this.yawLag = yawLag;
    this.maxYaw = maxYaw;
  }

  /** Puts the camera straight onto the car (race start, teleports). */
  snap(carX, carYaw = 0) {
    const yaw = Math.max(-this.maxYaw, Math.min(this.maxYaw, carYaw));
    this.x = carX;
    this.prevX = carX;
    this.yaw = yaw;
    this.prevYaw = yaw;
  }

  update(dt, carX, carYaw = 0) {
    this.prevX = this.x;
    this.prevYaw = this.yaw;
    this.x += (carX - this.x) * (1 - Math.exp(-dt / this.lag));
    const wanted = Math.max(-this.maxYaw, Math.min(this.maxYaw, carYaw));
    this.yaw += (wanted - this.yaw) * (1 - Math.exp(-dt / Math.max(1e-3, this.yawLag)));
  }

  /** Camera x between the last two steps; alpha is the render interpolation factor. */
  at(alpha) {
    return this.prevX + (this.x - this.prevX) * alpha;
  }

  yawAt(alpha) {
    return this.prevYaw + (this.yaw - this.prevYaw) * alpha;
  }
}
