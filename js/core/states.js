// Minimal state machine for the game flow (boot, menu, countdown, race, results, ...).
//
// A state is any object; every method is optional:
//   enter(params)     called when the state becomes current
//   exit()            called when it stops being current
//   update(dt)        fixed simulation step
//   render(ctx, alpha) draw one frame
//   tap(x, y)         a tap/click in logical coordinates (counts as a user gesture)
//   confirm()         the Enter key
//   key(code)         any other key press (KeyboardEvent.code)
//
// change() calls made while a state is being updated or rendered are queued and applied right
// after that call returns, so a state can safely switch itself from inside update().

export class StateMachine {
  #states = new Map();
  #current = null;
  #name = null;
  #pending = null;
  #depth = 0;

  add(name, state) {
    this.#states.set(name, state);
    return this;
  }

  get name() {
    return this.#name;
  }

  get current() {
    return this.#current;
  }

  has(name) {
    return this.#states.has(name);
  }

  change(name, params) {
    if (!this.#states.has(name)) throw new Error(`Unknown state: ${name}`);
    if (this.#depth > 0) {
      this.#pending = { name, params };
      return;
    }
    this.#apply(name, params);
  }

  update(dt) {
    this.#dispatch('update', dt);
  }

  render(ctx, alpha) {
    this.#dispatch('render', ctx, alpha);
  }

  tap(x, y) {
    this.#dispatch('tap', x, y);
  }

  /** Keyboard "confirm" (Enter). States that react to taps usually react to this the same way. */
  confirm() {
    this.#dispatch('confirm');
  }

  key(code) {
    this.#dispatch('key', code);
  }

  #dispatch(method, ...args) {
    this.#depth += 1;
    try {
      this.#current?.[method]?.(...args);
    } finally {
      this.#depth -= 1;
      // Applied in `finally` so a queued change is not lost when the state's method throws.
      if (this.#depth === 0 && this.#pending) {
        const { name, params } = this.#pending;
        this.#pending = null;
        this.#apply(name, params);
      }
    }
  }

  #apply(name, params) {
    this.#current?.exit?.();
    this.#name = name;
    this.#current = this.#states.get(name);
    this.#current.enter?.(params);
  }
}
