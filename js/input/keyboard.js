// Keyboard input for desktop development and as a fallback.
// Steer: arrow keys or A/D. Gas: Up or W. Brake: Down, S or Space.

import { approach } from '../core/math.js';

const LEFT = ['ArrowLeft', 'KeyA'];
const RIGHT = ['ArrowRight', 'KeyD'];
const GAS = ['ArrowUp', 'KeyW'];
const BRAKE = ['ArrowDown', 'KeyS', 'Space'];
const GAME_KEYS = new Set([...LEFT, ...RIGHT, ...GAS, ...BRAKE]);

const PRESS_RATE = 4; // steering ramps to full in 0.25 s so keys do not feel binary
const RELEASE_RATE = 8;

function isTypingTarget(target) {
  return target instanceof Element && target.closest('input, select, textarea, button, a') !== null;
}

export class KeyboardInput {
  #down = new Set();
  #steer = 0;

  constructor(target = window) {
    this.target = target;
    target.addEventListener('keydown', this.#onKeyDown);
    target.addEventListener('keyup', this.#onKeyUp);
    window.addEventListener('blur', this.#clear);
  }

  /** Advance the steering ramp. Call once per frame with dt in seconds. */
  update(dt) {
    const goal = (this.#any(RIGHT) ? 1 : 0) - (this.#any(LEFT) ? 1 : 0);
    const rate = goal === 0 || Math.sign(goal) !== Math.sign(this.#steer) ? RELEASE_RATE : PRESS_RATE;
    this.#steer = approach(this.#steer, goal, rate * dt);
  }

  get steer() {
    return this.#steer;
  }

  get throttle() {
    return this.#any(GAS) ? 1 : 0;
  }

  get brake() {
    return this.#any(BRAKE) ? 1 : 0;
  }

  destroy() {
    this.target.removeEventListener('keydown', this.#onKeyDown);
    this.target.removeEventListener('keyup', this.#onKeyUp);
    window.removeEventListener('blur', this.#clear);
    this.#clear();
  }

  #any(codes) {
    return codes.some((code) => this.#down.has(code));
  }

  #onKeyDown = (event) => {
    if (!GAME_KEYS.has(event.code) || isTypingTarget(event.target)) return;
    this.#down.add(event.code);
    event.preventDefault();
  };

  #onKeyUp = (event) => {
    this.#down.delete(event.code);
  };

  #clear = () => {
    this.#down.clear();
    this.#steer = 0;
  };
}
