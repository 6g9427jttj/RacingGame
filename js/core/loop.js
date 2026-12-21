// Fixed-timestep game loop.
//
// The simulation always advances in equal 1/60 s steps, so physics behaves identically on 60, 90
// and 120 Hz screens and after a slow frame. Rendering happens once per animation frame and gets an
// interpolation factor (0..1) describing how far we are between the last and the next step.
//
// Timing and scheduling are injectable so the loop can be unit-tested without a browser.

export const SIM_STEP = 1 / 60;

const MAX_FRAME_TIME = 0.25; // seconds; longer gaps (tab switch, debugger) are clamped
const MAX_STEPS_PER_FRAME = 8; // beyond this we drop time instead of spiralling
const EPSILON = 1e-6; // absorbs floating point drift so 16.667 ms frames give one step each

export class GameLoop {
  /** Number of simulation steps run in the most recent frame (for debugging). */
  lastSteps = 0;

  #update;
  #render;
  #step;
  #raf;
  #caf;
  #running = false;
  #handle = null;
  #last = null;
  #accumulator = 0;

  /**
   * @param {object} options
   * @param {(dt: number) => void} options.update called with a fixed dt (seconds), 0..n times per frame
   * @param {(alpha: number) => void} options.render called once per frame, alpha in [0, 1)
   */
  constructor({
    update,
    render,
    step = SIM_STEP,
    raf = (callback) => requestAnimationFrame(callback),
    caf = (handle) => cancelAnimationFrame(handle),
  }) {
    this.#update = update;
    this.#render = render;
    this.#step = step;
    this.#raf = raf;
    this.#caf = caf;
  }

  get running() {
    return this.#running;
  }

  get step() {
    return this.#step;
  }

  start() {
    if (this.#running) return;
    this.#running = true;
    this.#last = null; // the first frame only establishes the time base: no catch-up burst
    this.#accumulator = 0;
    this.#handle = this.#raf(this.#frame);
  }

  stop() {
    if (!this.#running) return;
    this.#running = false;
    if (this.#handle !== null) this.#caf(this.#handle);
    this.#handle = null;
  }

  #frame = (time) => {
    if (!this.#running) return;
    this.#handle = this.#raf(this.#frame); // schedule first so one failing frame does not kill the loop

    if (this.#last === null) this.#last = time;
    const delta = Math.min(Math.max((time - this.#last) / 1000, 0), MAX_FRAME_TIME);
    this.#last = time;
    this.#accumulator += delta;

    let steps = 0;
    while (this.#accumulator >= this.#step - EPSILON && steps < MAX_STEPS_PER_FRAME) {
      this.#update(this.#step);
      this.#accumulator -= this.#step;
      steps += 1;
    }
    if (steps === MAX_STEPS_PER_FRAME) this.#accumulator = 0; // too far behind: drop the backlog
    if (this.#accumulator < 0) this.#accumulator = 0;

    this.lastSteps = steps;
    this.#render(Math.min(this.#accumulator / this.#step, 0.999999));
  };
}
