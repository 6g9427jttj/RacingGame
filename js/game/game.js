// Game: owns the canvas, input, state machine and loop, and handles the things every screen needs:
// scaling, pausing (hidden tab, portrait orientation) and routing taps to the current state.

import { debug } from '../core/debug.js';
import { GameLoop } from '../core/loop.js';
import { StateMachine } from '../core/states.js';
import { Viewport } from '../core/viewport.js';
import { storage } from '../core/storage.js';
import { TILT_DEFAULTS, TiltInput } from '../input/tilt.js';
import { loadTiltSettings, saveTiltSettings } from '../input/tilt-settings.js';
import { KeyboardInput } from '../input/keyboard.js';
import { TouchControls } from '../input/touch.js';
import { loadWorld } from './world.js';
import { parseMode } from './modes.js';
import { Traffic } from './traffic.js';
import { loadTuning, saveTuning } from './tuning.js';
import { nextHandling, nextSensitivity } from './steering-options.js';
import { createCarArt } from '../render/car-art.js';
import { InputManager } from '../input/input.js';
import { SharePanel } from './share-panel.js';
import { MenuState } from './states/menu.js';
import { CountdownState } from './states/countdown.js';
import { RaceState } from './states/race.js';
import { ResultsState } from './states/results.js';

const TILT_STATUSES_NEEDING_FALLBACK = new Set(['unsupported', 'insecure', 'denied', 'no-data']);

export class Game {
  /** `mode`: see modes.js (the last one chosen when omitted). `seed` makes the traffic repeatable. */
  constructor({ canvas, rotateOverlay = null, pauseOverlay = null, allowAnyOrientation = false, trackId = null, mode = null, seed = null }) {
    this.canvas = canvas;
    this.trackId = trackId;
    this.mode = parseMode(mode, parseMode(storage.get('mode', null)));
    this.seed = seed === null || seed === '' || !Number.isFinite(Number(seed)) ? null : Number(seed);
    /** Traffic already set up for the coming race (the countdown shows it). */
    this.nextTraffic = null;
    /** The loaded track and its renderer, or null while loading / if loading failed. */
    this.world = null;
    this.worldError = null;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.viewport = new Viewport(canvas);
    this.rotateOverlay = rotateOverlay;
    this.pauseOverlay = pauseOverlay;
    this.allowAnyOrientation = allowAnyOrientation;

    // Input. Tilt settings are shared with the tilt lab, so tuning there carries over.
    this.tilt = new TiltInput(loadTiltSettings(storage));
    this.keyboard = new KeyboardInput();
    this.touch = new TouchControls({ buttons: ['left', 'right'], name: 'steer' });
    // The pedals stay visible while tilt steers (brake left, gas right); the steering pad only appears as a fallback.
    this.pedals = new TouchControls({ buttons: ['brake', 'gas'], name: 'pedals' });
    this.input = new InputManager({
      tilt: this.tilt,
      keyboard: this.keyboard,
      touch: this.touch,
      pedals: this.pedals,
    });
    /** The player's car, painted once and shared by the countdown and the race. */
    this.carArt = createCarArt('red');
    /** Driving feel numbers. The car reads this object live; ?tune=1 opens a panel that edits it. */
    this.tuning = loadTuning();
    /** QR code and repository link on the main menu. */
    this.share = new SharePanel();
    this.tilt.onstatuschange = (status) => {
      if (TILT_STATUSES_NEEDING_FALLBACK.has(status)) this.touch.show();
    };

    this.states = new StateMachine();
    this.states
      .add('menu', new MenuState(this))
      .add('countdown', new CountdownState(this))
      .add('race', new RaceState(this))
      .add('results', new ResultsState(this));

    this.loop = new GameLoop({
      update: (dt) => this.#update(dt),
      render: (alpha) => this.#render(alpha),
    });

    this.pauseReasons = new Set();
    this.#bindEvents();
  }

  /** Loads a track by id (default track when omitted). Safe to call again to switch tracks. */
  async loadWorld(id = this.trackId) {
    this.world = null;
    this.worldError = null;
    try {
      this.world = await loadWorld(id);
      debug.log(`track loaded: ${this.world.track.name}`);
    } catch (error) {
      this.worldError = error;
      debug.log(`track failed: ${error.message}`);
    }
    return this.world;
  }

  /** Chooses the kind of race and remembers it. */
  setMode(mode) {
    this.mode = parseMode(mode, this.mode);
    storage.set('mode', this.mode);
  }

  get handling() {
    return this.tuning.handling === 'classic' ? 'classic' : 'direct';
  }

  /** Switches between direct and classic steering (remembered). */
  toggleHandling() {
    this.tuning.handling = nextHandling(this.handling);
    saveTuning(this.tuning);
  }

  /** Steps the tilt sensitivity to the next level (remembered, shared with the tilt lab). */
  cycleSensitivity() {
    this.tilt.settings.sensitivity = nextSensitivity(this.tilt.settings.sensitivity);
    saveTiltSettings(storage, this.tilt.settings, TILT_DEFAULTS);
  }

  /** Puts the traffic for the coming race on the road; null when the road is to be empty. */
  prepareTraffic() {
    const track = this.world?.track;
    const seed = this.seed ?? Math.floor(Math.random() * 2 ** 31);
    this.nextTraffic =
      track && this.mode ? new Traffic({ lanes: track.lanes, roadWidth: track.roadWidth, level: this.mode, seed }) : null;
    return this.nextTraffic;
  }

  /** The race takes over the prepared traffic (or gets fresh traffic if it starts without a countdown). */
  takeTraffic() {
    const traffic = this.nextTraffic ?? this.prepareTraffic();
    this.nextTraffic = null;
    return traffic;
  }

  start() {
    this.loadWorld();
    this.#checkOrientation();
    this.viewport.resize();
    this.states.change('menu');
    this.#syncPause();
  }

  /** Turns on steering. MUST be called synchronously from a tap/click (iOS permission prompt). */
  async enableSteering() {
    return this.tilt.enable();
  }

  get paused() {
    return this.pauseReasons.size > 0;
  }

  /** Pauses the game for a named reason (it resumes when every reason has been released). */
  pause(reason) {
    this.#addPause(reason);
  }

  resume(reason) {
    this.#removePause(reason);
  }

  // ---- loop ------------------------------------------------------------------------------

  #update(dt) {
    this.input.update(dt);
    this.states.update(dt);
  }

  #render(alpha) {
    this.viewport.apply(this.ctx);
    this.states.render(this.ctx, alpha);

    debug.set('state', this.states.name);
    debug.set('logical', `${Math.round(this.viewport.width)}x${this.viewport.height}`);
    debug.set('steps', this.loop.lastSteps);
    debug.frame();
  }

  // ---- events, orientation and pausing ---------------------------------------------------

  #bindEvents() {
    const onResize = () => {
      this.viewport.resize();
      this.#checkOrientation();
      if (!this.loop.running) this.#renderOnce();
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    this.canvas.addEventListener('click', (event) => {
      const point = this.viewport.toLogical(event.clientX, event.clientY);
      this.states.tap(point.x, point.y);
    });
    window.addEventListener('keydown', (event) => {
      if (this.paused) return;
      // Keys pressed on a focused button or link belong to it, not to the game.
      if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea')) return;
      if (event.code !== 'Enter') this.states.key(event.code);
      else if (!event.repeat) this.states.confirm();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.#addPause('manual');
    });
    window.addEventListener('pagehide', () => this.#addPause('manual'));

    // Coming back from another app requires a tap so a race never restarts unexpectedly.
    this.pauseOverlay?.addEventListener('click', () => this.#removePause('manual'));
  }

  #checkOrientation() {
    const portrait = window.innerHeight > window.innerWidth;
    if (portrait && !this.allowAnyOrientation) this.#addPause('portrait');
    else this.#removePause('portrait');
  }

  #addPause(reason) {
    if (this.pauseReasons.has(reason)) return;
    this.pauseReasons.add(reason);
    this.#syncPause();
  }

  #removePause(reason) {
    if (!this.pauseReasons.delete(reason)) return;
    this.#syncPause();
  }

  #syncPause() {
    const portrait = this.pauseReasons.has('portrait');
    const manual = this.pauseReasons.has('manual');
    if (this.rotateOverlay) this.rotateOverlay.hidden = !portrait;
    if (this.pauseOverlay) this.pauseOverlay.hidden = !(manual && !portrait);

    if (this.paused) {
      this.loop.stop();
    } else {
      this.loop.start();
    }
    debug.set('paused', this.paused ? [...this.pauseReasons].join(',') : 'no');
    if (this.paused) debug.refresh();
  }

  #renderOnce() {
    this.#render(0);
  }
}
