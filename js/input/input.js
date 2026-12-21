// Combines the input sources into one simple interface for the game:
//   input.steer     -1..1
//   input.throttle  0..1
//   input.brake     0..1
//   input.source    'tilt' | 'keyboard' | 'touch' | 'none'
//
// Deliberate keyboard or touch input overrides tilt while it is held, so the game can always be
// driven (and debugged) even when the sensor misbehaves.

const MANUAL_THRESHOLD = 0.01;

export class InputManager {
  steer = 0;
  throttle = 0;
  brake = 0;
  source = 'none';

  /** `pedals` is a second touch pad that carries only brake/gas, so it can stay visible while tilt steers. */
  constructor({ tilt = null, keyboard = null, touch = null, pedals = null } = {}) {
    this.tilt = tilt;
    this.keyboard = keyboard;
    this.touch = touch;
    this.pedals = pedals;
  }

  /** Call once per frame with dt in seconds. */
  update(dt) {
    this.keyboard?.update(dt);
    this.touch?.update(dt);
    this.pedals?.update(dt);

    const keys = this.keyboard?.steer ?? 0;
    const taps = this.touch?.steer ?? 0;

    if (Math.abs(keys) > MANUAL_THRESHOLD || Math.abs(taps) > MANUAL_THRESHOLD) {
      const useKeys = Math.abs(keys) >= Math.abs(taps);
      this.steer = useKeys ? keys : taps;
      this.source = useKeys ? 'keyboard' : 'touch';
    } else if (this.tilt?.active) {
      this.steer = this.tilt.value;
      this.source = 'tilt';
    } else {
      this.steer = 0;
      this.source = 'none';
    }

    this.throttle = Math.max(this.keyboard?.throttle ?? 0, this.touch?.throttle ?? 0, this.pedals?.throttle ?? 0);
    this.brake = Math.max(this.keyboard?.brake ?? 0, this.touch?.brake ?? 0, this.pedals?.brake ?? 0);
  }
}
