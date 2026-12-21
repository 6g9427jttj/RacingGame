// Chase camera: follows the car sideways with a little lag, so steering visibly moves the car across
// the screen before the camera catches up. Runs in simulation time and keeps the previous value so
// the renderer can interpolate.

export const ChaseCameraDefaults = Object.freeze({
  lag: 0.09, // seconds the camera takes to close most of the gap to the car
});

export class ChaseCamera {
  x = 0;
  prevX = 0;

  constructor({ lag = ChaseCameraDefaults.lag } = {}) {
    this.lag = lag;
  }

  /** Puts the camera straight onto the car (race start, teleports). */
  snap(carX) {
    this.x = carX;
    this.prevX = carX;
  }

  update(dt, carX) {
    this.prevX = this.x;
    this.x += (carX - this.x) * (1 - Math.exp(-dt / this.lag));
  }

  /** Camera x between the last two steps; alpha is the render interpolation factor. */
  at(alpha) {
    return this.prevX + (this.x - this.prevX) * alpha;
  }
}
