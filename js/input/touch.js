// On-screen touch buttons: steering fallback (and, later, pedals) for when tilt is unavailable.
// Uses pointer events with capture so several fingers can hold different buttons at once.

import { approach } from '../core/math.js';

const LABELS = { left: '◀', right: '▶', brake: 'BRAKE', gas: 'GAS' };
const STEER_BUTTONS = ['left', 'right'];
const PEDAL_BUTTONS = ['brake', 'gas'];
const PRESS_RATE = 5;
const RELEASE_RATE = 10;

export class TouchControls {
  #pressed = new Set();
  #steer = 0;

  /**
   * @param {object} options
   * @param {HTMLElement} [options.container] where the control pad is added
   * @param {string[]} [options.buttons] any of 'left', 'right', 'brake', 'gas'
   * @param {string} [options.name] adds a `touchpad--<name>` class so CSS can place the pad
   */
  constructor({ container = document.body, buttons = ['left', 'right'], name = 'main' } = {}) {
    this.root = document.createElement('div');
    this.root.className = `touchpad touchpad--${name}`;
    this.root.hidden = true;

    const groups = [
      this.#group('steer', buttons.filter((b) => STEER_BUTTONS.includes(b))),
      this.#group('pedals', buttons.filter((b) => PEDAL_BUTTONS.includes(b))),
    ].filter((group) => group.childElementCount > 0);
    this.root.append(...groups);
    container.append(this.root);
  }

  get visible() {
    return !this.root.hidden;
  }

  show() {
    this.root.hidden = false;
  }

  hide() {
    this.root.hidden = true;
    this.#pressed.clear();
    this.#steer = 0;
  }

  toggle() {
    if (this.visible) this.hide();
    else this.show();
  }

  /** Advance the steering ramp. Call once per frame with dt in seconds. */
  update(dt) {
    const goal = (this.#pressed.has('right') ? 1 : 0) - (this.#pressed.has('left') ? 1 : 0);
    const rate = goal === 0 || Math.sign(goal) !== Math.sign(this.#steer) ? RELEASE_RATE : PRESS_RATE;
    this.#steer = approach(this.#steer, goal, rate * dt);
  }

  get steer() {
    return this.#steer;
  }

  get throttle() {
    return this.#pressed.has('gas') ? 1 : 0;
  }

  get brake() {
    return this.#pressed.has('brake') ? 1 : 0;
  }

  #group(name, buttons) {
    const group = document.createElement('div');
    group.className = `touchpad__group touchpad__group--${name}`;
    for (const button of buttons) group.append(this.#button(button));
    return group;
  }

  #button(name) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = `touchpad__btn touchpad__btn--${name}`;
    element.textContent = LABELS[name];
    element.setAttribute('aria-label', name);

    const release = () => {
      this.#pressed.delete(name);
      element.classList.remove('is-down');
    };
    element.addEventListener('pointerdown', (event) => {
      element.setPointerCapture(event.pointerId);
      this.#pressed.add(name);
      element.classList.add('is-down');
      event.preventDefault();
    });
    element.addEventListener('pointerup', release);
    element.addEventListener('pointercancel', release);
    element.addEventListener('lostpointercapture', release);
    element.addEventListener('contextmenu', (event) => event.preventDefault());
    return element;
  }
}
