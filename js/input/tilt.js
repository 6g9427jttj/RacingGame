// Tilt steering: turns the roll of the phone about its screen normal (like turning a steering
// wheel) into a steering value from -1 (full left) to +1 (full right).
//
// Why gravity instead of raw beta/gamma?
//   The W3C Euler angles change meaning between portrait and landscape and misbehave near their
//   singularities. The direction of gravity in the device frame is continuous, so we rebuild it
//   from beta/gamma and measure the roll from that.
//
// Maths (device frame: x = right edge, y = top edge, z = out of the screen):
//   gravity (pointing down) in the device frame:
//     gx =  sin(gamma) * cos(beta)
//     gy = -sin(beta)
//   with u = screen-up axis (a unit device axis) and r = screen-right axis (u turned 90deg clockwise):
//     roll = atan2(g . r, -(g . u))        clockwise roll is positive, 0 when upright
//
// Which device axis is "screen up"?
//   - The axis FAMILY comes from screen.orientation.angle (0/180 -> y axis, 90/270 -> x axis), so
//     it always matches what is drawn on the screen. Turning the wheel far past 45 degrees then
//     just saturates the steering instead of being mistaken for a different orientation.
//   - The SIGN comes from gravity (u points against gravity), so landscape-left and
//     landscape-right both work without trusting each browser's sign convention for the angle.

import { clamp, wrap180 } from '../core/math.js';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

const AXES = Object.freeze({
  '+x': [1, 0],
  '-x': [-1, 0],
  '+y': [0, 1],
  '-y': [0, -1],
});

const MIN_PLANE_GRAVITY = 0.2; // below this the phone is nearly flat and "roll" is undefined
const SIGN_FLIP_MARGIN = 0.3; // gravity must point this far the 'wrong' way before the axis sign flips (roll > ~107 deg)
const MISALIGNED_MARGIN = 0.1; // the phone is held in the other orientation than the screen shows
const STALE_MS = 600; // no sensor event for this long: steering reads 0
const NO_DATA_MS = 2000; // listening this long with no usable event: report 'no-data'
const TICK_MS = 250;

export const TILT_DEFAULTS = Object.freeze({
  sensitivity: 1, // 2 = half the tilt needed for full lock
  maxAngle: 30, // degrees of wheel rotation for full lock at sensitivity 1
  deadZone: 1, // degrees around neutral that count as straight
  curve: 0.65, // response exponent: 1 = linear, <1 = small angles steer more, >1 = finer control near the centre
  smoothing: 50, // ms time constant of the low-pass filter (0 = off)
  invert: false,
});

export const TILT_LIMITS = Object.freeze({
  sensitivity: [0.5, 2],
  deadZone: [0, 10],
  curve: [0.4, 2],
  smoothing: [0, 200],
});

/**
 * Turns a wheel angle in degrees (clockwise positive, 0 = neutral) into a steering value -1..1:
 * dead zone, then a straight rise to full lock at `maxAngle / sensitivity` degrees, shaped by `curve`
 * (below 1 the first degrees steer more, above 1 they steer less).
 */
export function steerFromAngle(angle, settings = TILT_DEFAULTS) {
  const s = { ...TILT_DEFAULTS, ...settings };
  const sensitivity = clamp(s.sensitivity, ...TILT_LIMITS.sensitivity);
  const deadZone = clamp(s.deadZone, ...TILT_LIMITS.deadZone);
  const curve = clamp(s.curve, ...TILT_LIMITS.curve);
  const lock = Math.max(deadZone + 1, s.maxAngle / sensitivity);

  const magnitude = Math.abs(angle);
  if (magnitude <= deadZone) return 0;
  const linear = Math.min(1, (magnitude - deadZone) / (lock - deadZone));
  const shaped = Math.pow(linear, curve) * Math.sign(angle);
  return s.invert ? -shaped : shaped;
}

/** Which device axis family the displayed page treats as vertical: 'x' (landscape) or 'y' (portrait). */
function screenFamily() {
  const angle = screen.orientation?.angle ?? window.orientation ?? 0;
  return Math.abs(angle) % 180 === 90 ? 'x' : 'y';
}

export class TiltInput {
  /**
   * status: 'idle' | 'waiting' | 'active' | 'unsupported' | 'insecure' | 'denied' | 'no-data'
   */
  status = 'idle';
  onstatuschange = null;

  /** Latest raw orientation sample and derived numbers, mainly for debugging. */
  sample = { alpha: null, beta: null, gamma: null };
  axis = null; // which device axis currently points to the top of the screen: '+x' | '-x' | '+y' | '-y'
  misaligned = false; // true when the phone is held in landscape but the page shows portrait (or vice versa)
  roll = 0; // latest unfiltered roll in degrees (clockwise positive, 0 = upright)
  plane = 0; // size of gravity within the screen plane (1 = screen vertical, 0 = flat)
  rate = 0; // sensor events per second
  error = null;

  #neutral = 0;
  #smoothed = 0;
  #fresh = true;
  #flat = false;
  #lastEvent = 0;
  #lastTime = 0;
  #enabledAt = 0;
  #events = 0;
  #listening = false;
  #timer = null;

  constructor(settings = {}) {
    this.settings = { ...TILT_DEFAULTS, ...settings };
  }

  static get supported() {
    return typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
  }

  /** True on iOS 13+, where motion access needs a permission prompt triggered by a tap. */
  static get needsPermission() {
    return (
      TiltInput.supported && typeof window.DeviceOrientationEvent.requestPermission === 'function'
    );
  }

  /**
   * Starts listening. On iOS this MUST be called directly from a tap/click handler.
   * Resolves to the resulting status.
   */
  async enable() {
    if (this.#listening) return this.status;
    if (!TiltInput.supported) return this.#setStatus('unsupported');
    if (!window.isSecureContext) return this.#setStatus('insecure');

    // Do not await anything before this point: iOS only allows the prompt inside the gesture.
    if (TiltInput.needsPermission) {
      let answer = 'denied';
      try {
        answer = await window.DeviceOrientationEvent.requestPermission();
      } catch (error) {
        this.error = error;
      }
      if (answer !== 'granted') return this.#setStatus('denied');
    }

    this.#listening = true;
    this.#enabledAt = performance.now();
    this.#fresh = true;
    window.addEventListener('deviceorientation', this.#onOrientation);
    this.#timer = setInterval(this.#tick, TICK_MS);
    return this.#setStatus('waiting');
  }

  disable() {
    window.removeEventListener('deviceorientation', this.#onOrientation);
    clearInterval(this.#timer);
    this.#timer = null;
    this.#listening = false;
    this.rate = 0;
    this.#smoothed = 0;
    this.#setStatus('idle');
  }

  /** Makes the current pose "straight ahead". Returns false if there is no usable sample yet. */
  calibrate() {
    if (this.status !== 'active' || this.#flat || this.axis === null) return false;
    this.#neutral = this.roll;
    this.#smoothed = 0;
    this.#fresh = true;
    return true;
  }

  resetCalibration() {
    this.#neutral = 0;
    this.#fresh = true;
  }

  get neutral() {
    return this.#neutral;
  }

  /** True while sensor data is flowing and the phone is held more or less upright. */
  get active() {
    return this.status === 'active' && !this.stalled && !this.#flat;
  }

  /** True when events stopped arriving (tab hidden, sensor lost). */
  get stalled() {
    return this.#listening && performance.now() - this.#lastEvent > STALE_MS;
  }

  /** Smoothed wheel angle in degrees relative to neutral (clockwise positive). */
  get angle() {
    return this.active ? this.#smoothed : 0;
  }

  /** Steering value from -1 (full left) to +1 (full right) after dead zone, lock angle and curve. */
  get value() {
    if (!this.active) return 0;
    return steerFromAngle(this.#smoothed, this.settings);
  }

  // ---- internals -------------------------------------------------------------------------

  #setStatus(status) {
    if (status !== this.status) {
      this.status = status;
      this.onstatuschange?.(status);
    }
    return status;
  }

  #tick = () => {
    const now = performance.now();
    this.rate = this.#events * (1000 / TICK_MS);
    this.#events = 0;
    if (this.status === 'waiting' && now - this.#enabledAt > NO_DATA_MS) {
      this.#setStatus('no-data');
    }
  };

  #onOrientation = (event) => {
    const { alpha, beta, gamma } = event;
    // Desktop browsers and sensor-less phones fire one event with all-null values.
    if (beta === null || beta === undefined || gamma === null || gamma === undefined) return;

    const now = performance.now();
    this.sample.alpha = alpha;
    this.sample.beta = beta;
    this.sample.gamma = gamma;
    this.#events += 1;
    this.#lastEvent = now;

    const b = beta * RAD;
    const g = gamma * RAD;
    this.#ingest(Math.sin(g) * Math.cos(b), -Math.sin(b), now);
    this.#setStatus('active');
  };

  #ingest(gx, gy, now) {
    this.plane = Math.hypot(gx, gy);
    if (this.plane < MIN_PLANE_GRAVITY) {
      this.#flat = true;
      return;
    }
    this.#flat = false;

    const axisChanged = this.#pickAxis(gx, gy);
    const [ux, uy] = AXES[this.axis];
    const rx = uy;
    const ry = -ux;
    this.roll = Math.atan2(gx * rx + gy * ry, -(gx * ux + gy * uy)) * DEG;

    const tilt = wrap180(this.roll - this.#neutral);
    const dt = now - this.#lastTime;
    this.#lastTime = now;
    const tau = this.settings.smoothing;

    if (this.#fresh || axisChanged || tau <= 0 || dt > 250) {
      this.#smoothed = tilt;
      this.#fresh = false;
    } else {
      this.#smoothed += (tilt - this.#smoothed) * (1 - Math.exp(-dt / tau));
    }
  }

  /**
   * Chooses the screen-up axis: family from the displayed orientation, sign from gravity.
   * Also updates `misaligned`. Returns true if the axis changed.
   */
  #pickAxis(gx, gy) {
    const family = screenFamily();
    const own = family === 'x' ? gx : gy; // gravity along the displayed vertical axis
    const other = family === 'x' ? gy : gx;
    this.misaligned = Math.abs(other) > Math.abs(own) + MISALIGNED_MARGIN;

    const current = this.axis;
    let sign = current && current[1] === family ? (current[0] === '+' ? 1 : -1) : 0;
    if (sign === 0) {
      sign = own > 0 ? -1 : 1; // u points against gravity
    } else if (-sign * own < -SIGN_FLIP_MARGIN) {
      sign = -sign; // phone turned upside down: follow it
    }

    const next = `${sign > 0 ? '+' : '-'}${family}`;
    this.axis = next;
    return next !== current;
  }
}
