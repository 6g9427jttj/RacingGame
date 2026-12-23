// Race screen: the car drives for real (physics, chase camera, pedals, off-road shake) and the race
// rules count laps and times (race-progress.js). In the traffic modes the road is shared with other
// vehicles (traffic.js, contact.js). Rivals come later.

import { debug } from '../../core/debug.js';
import { clamp } from '../../core/math.js';
import { storage } from '../../core/storage.js';
import { CAR_WIDTH, drawCar } from '../../render/car-art.js';
import { trafficMovers } from '../../render/traffic-view.js';
import { drawText, fillVerticalGradient, roundedRect } from '../../render/ui.js';
import { ChaseCamera } from '../camera.js';
import { autopilotSteer } from '../autopilot.js';
import { Car } from '../car.js';
import { findCollision } from '../collision.js';
import { findContacts, resolveContacts } from '../contact.js';
import { headingAt } from '../track.js';
import { modeName, recordsKey } from '../modes.js';
import { formatTime, RaceProgress } from '../race-progress.js';
import { getRecords, submitResult } from '../records.js';

const DISPLAY_TOP_SPEED = 240; // what top speed reads as on the speedometer (km/h)
const FLASH_SECONDS = 0.35;
const BANNER_SECONDS = 2.2; // how long a lap message stays on screen
const ROLL_OUT_BRAKE = 0.45; // after the finish line the car brakes by itself
const ROLL_OUT_SPEED = 300; // ...until it is this slow (units/s)
const ROLL_OUT_MAX = 3.5; // seconds; the results come at the latest then
const SHAKE_ZOOM = 1.02; // the picture is enlarged slightly while shaking so the edges never show a gap
const JOLT_SECONDS = 0.25; // the little jerk when touching another vehicle
const WARN_DISTANCE = 6000; // somebody coming up from this close behind is announced
const METER_WIDTH = 200; // the steering bar at the top
const CENTRE_HINT_SECONDS = 6;

export class RaceState {
  constructor(game) {
    this.game = game;
    this.car = new Car();
    this.car.params = game.tuning; // shared object: the tuning panel edits it live
    this.camera = new ChaseCamera();
    this.progress = null;
    this.traffic = null;
    this.reset();
  }

  reset() {
    this.time = 0;
    const { track } = this.game.world ?? {};
    this.progress = track ? new RaceProgress({ laps: track.laps, trackLength: track.length }) : null;
    this.car.reset();
    this.camera.snap(0, 0);
    this.prev = { z: 0, x: 0, yaw: 0 };
    this.flash = 0; // 1 right after a crash, fades to 0 (white flash over the picture)
    this.jolt = 0; // 1 right after touching another vehicle, fades to 0 (shakes the picture)
    this.clock = 0; // seconds on this screen, runs on after the finish (blinking indicators)
    this.rollX = 0; // where the car pulls to after the finish
    this.phase = 'racing'; // 'racing', then 'rollout' (finish line passed, the car brakes by itself)
    this.rollTime = 0;
    this.banner = null; // { title, sub, color, age }: the lap message in the middle of the screen
    this.result = null; // what the results screen shows, worked out at the finish line
    this.mode = this.game.mode;
    this.recordsId = track?.id ? recordsKey(track.id, this.mode, this.game.handling) : null;
    this.records = this.recordsId ? getRecords(storage, this.recordsId) : null;
  }

  enter() {
    this.reset();
    this.traffic = this.game.takeTraffic();
    this.game.pedals.show();
  }

  exit() {
    this.game.pedals.hide();
  }

  update(dt) {
    const { world, input, tuning } = this.game;
    if (!world) {
      this.game.states.change('menu');
      return;
    }
    const { car } = this;
    this.prev.z = car.z;
    this.prev.x = car.x;
    this.prev.yaw = car.yaw;

    this.clock += dt;
    const driving = this.phase === 'racing';
    car.update(dt, driving ? input : { steer: autopilotSteer(car, this.rollX), brake: ROLL_OUT_BRAKE }, world.track);
    if (car.canCrash) {
      const hit = findCollision(world.track, this.prev.z, car.z, car.x);
      if (hit) {
        car.crash(hit);
        this.flash = 1;
      }
    }
    this.flash = Math.max(0, this.flash - dt / FLASH_SECONDS);
    this.jolt = Math.max(0, this.jolt - dt / JOLT_SECONDS);
    if (this.traffic) {
      const roadHalf = world.track.roadWidth / 2;
      this.traffic.update(dt, { z: car.z, x: car.x, speed: car.speed });
      const contacts = findContacts(this.traffic.vehicles, car, this.prev, roadHalf);
      const effect = resolveContacts(car, contacts, { roadHalf, crashes: driving });
      if (effect === 'crash') this.flash = 1;
      else if (effect) this.jolt = 1;
    }
    this.camera.lag = tuning.cameraLag;
    this.camera.yawLag = tuning.cameraYawLag;
    this.camera.follow = tuning.viewFollow;
    this.camera.update(dt, car.x, car.yaw, headingAt(world.track, car.z));

    if (this.banner) {
      this.banner.age += dt;
      if (this.banner.age > BANNER_SECONDS) this.banner = null;
    }

    if (driving) {
      const events = this.progress.update(dt, this.prev.z, car.z);
      this.time = this.progress.time;
      for (const event of events) this.#onEvent(event, world.track);
    } else {
      this.rollTime += dt;
      if (car.speed <= ROLL_OUT_SPEED || this.rollTime >= ROLL_OUT_MAX) this.#showResults();
    }
  }

  #onEvent(event, track) {
    if (event.type === 'lap' && !this.progress.finished) {
      // The first lap has nothing to be compared with; later laps say "best" or how far off the best they were.
      let sub = formatTime(event.time);
      let color = '#e8ecf4';
      if (event.delta !== null) {
        sub += event.best ? '   BEST LAP!' : `   +${event.delta.toFixed(2)}`;
        color = event.best ? '#5dff8a' : '#ffd166';
      }
      this.banner = {
        title: this.progress.finalLap ? 'FINAL LAP' : `LAP ${this.progress.lap}`,
        sub,
        color,
        age: 0,
      };
    } else if (event.type === 'finish') {
      const progress = this.progress;
      const record = this.recordsId
        ? submitResult(storage, this.recordsId, { total: progress.totalTime, bestLap: progress.bestLap })
        : null;
      // With traffic about, stay in the nearest lane; on an empty road, pull to the middle.
      if (this.traffic) {
        const lanes = Array.from({ length: track.lanes }, (_, lane) => this.traffic.laneX(lane));
        this.rollX = lanes.reduce((best, x) => (Math.abs(x - this.car.x) < Math.abs(best - this.car.x) ? x : best));
      }
      this.result = { finished: true, record };
      this.banner = { title: 'FINISH!', sub: formatTime(progress.totalTime), color: '#5dff8a', age: 0 };
      this.phase = 'rollout';
      this.rollTime = 0;
    }
  }

  tap(x, y) {
    const { viewport, tilt } = this.game;
    // Tapping the steering bar makes the way the phone is held right now "straight ahead".
    if (y < viewport.safe.top + 60 && Math.abs(x - viewport.width / 2) < METER_WIDTH * 0.75) {
      if (tilt.calibrate()) this.banner = { title: '', sub: 'Steering centred', color: '#5dff8a', age: BANNER_SECONDS - 1.2 };
      return;
    }
    // Placeholder exit: tap the left edge of the screen to end the race early.
    if (x < 70) this.#showResults();
  }

  #showResults() {
    const { progress } = this;
    this.game.states.change('results', {
      finished: progress.finished,
      time: progress.time,
      laps: progress.laps,
      lapTimes: [...progress.lapTimes],
      bestLap: progress.bestLap,
      distance: this.car.z,
      trackName: this.game.world?.track.name ?? '',
      modeName: modeName(this.mode),
      crashes: this.car.crashes,
      record: this.result?.record ?? null,
    });
  }

  render(ctx, alpha) {
    const { viewport, world, input, tuning } = this.game;
    const { width, height, safe } = viewport;
    const { car } = this;
    const centerX = width / 2;
    const steer = input.steer;

    if (!world) {
      fillVerticalGradient(ctx, 0, 0, width, height, '#4aa3ff', '#2e8b4a');
      return;
    }

    const z = this.prev.z + (car.z - this.prev.z) * alpha;
    const carX = this.prev.x + (car.x - this.prev.x) * alpha;
    const camX = this.camera.at(alpha);
    const camYaw = this.camera.yawAt(alpha);
    const carYaw = this.prev.yaw + (car.yaw - this.prev.yaw) * alpha;
    const percent = car.speedPercent;

    // Off the road the whole picture judders, the harder the faster you go; a crash shakes it hard.
    const crashing = car.crashTime > 0;
    const crashProgress = crashing ? 1 - car.crashTime / car.params.crashTime : 1;
    const shaking = crashing || this.jolt > 0 || (car.offRoad && percent > 0.05);
    const shake = () => {
      if (!shaking) return;
      const amount = Math.max(
        car.offRoad ? 1 + 2.5 * percent : 0,
        crashing ? 9 * (1 - crashProgress) : 0,
        5 * this.jolt,
      );
      ctx.translate(width / 2 + Math.sin(this.clock * 83) * amount, height / 2 + Math.sin(this.clock * 61 + 1) * amount);
      ctx.scale(SHAKE_ZOOM, SHAKE_ZOOM);
      ctx.translate(-width / 2, -height / 2);
    };
    const half = world.track.roadWidth / 2;
    const movers = this.traffic
      ? trafficMovers(this.traffic.vehicles, { alpha, time: this.clock, roadHalf: half, player: { z, x: carX } })
      : [];
    ctx.save();
    shake();
    world.render(ctx, viewport, z - world.renderer.playerZ, camX, camYaw, tuning.viewFollow, movers);
    ctx.restore();

    // The car sits where the road meets the bottom of the screen; the camera lags behind it
    // sideways, so steering shifts the car across the screen before the view catches up.
    const view = world.renderer.view;
    const perUnit = view.unit / view.cameraHeight; // screen units per world unit at the car's distance
    const bounce =
      Math.sin(this.time * 47) * 0.8 * percent + (car.offRoad ? Math.sin(this.time * 93) * 2.4 * percent : 0);
    drawCar(ctx, this.game.carArt, view.cx + (carX - camX) * half * perUnit, height - 10, CAR_WIDTH * perUnit, {
      lean: car.lean,
      yaw: carYaw - camYaw + car.lean * 0.12 + (crashing ? car.crashSide * 0.45 * Math.sin(crashProgress * Math.PI) : 0),
      bounce,
      braking: car.braking,
    });
    // Vehicles that are nearer than the car (beside and behind it) go on top of it.
    ctx.save();
    shake();
    world.renderer.drawNear(ctx);
    ctx.restore();
    if (this.traffic) this.#drawWarnings(ctx, { z, camX, alpha, perUnit: perUnit * half, centre: view.cx });

    // HUD (a proper one comes in Part 6): steering meter, timer, speed.
    const meterWidth = METER_WIDTH;
    const meterX = centerX - meterWidth / 2;
    const meterY = safe.top + 18;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    roundedRect(ctx, meterX, meterY, meterWidth, 10, 5);
    ctx.fill();
    ctx.fillStyle = '#ff4d4d';
    ctx.fillRect(centerX + (Math.min(0, steer) * meterWidth) / 2, meterY, (Math.abs(steer) * meterWidth) / 2, 10);
    ctx.fillStyle = '#fff';
    ctx.fillRect(centerX - 1, meterY - 2, 2, 14);
    // Direct steering: a marker shows how far to tilt to hold the line through the current bend.
    const needed = car.params.handling === 'classic' ? 0 : clamp(car.push / car.params.sideSpeed, -1, 1);
    if (Math.abs(needed) > 0.04) {
      const mx = centerX + (needed * meterWidth) / 2;
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.moveTo(mx, meterY + 9);
      ctx.lineTo(mx + 6, meterY + 19);
      ctx.lineTo(mx - 6, meterY + 19);
      ctx.closePath();
      ctx.fill();
    }
    if (this.game.tilt.active && this.clock < CENTRE_HINT_SECONDS) {
      drawText(ctx, 'Tap the bar to re-centre', centerX, meterY + 28, { size: 11, weight: 500, color: '#e8ecf4' });
    }

    const { progress } = this;
    drawText(ctx, progress.finished ? 'FINISHED' : `LAP ${progress.lap}/${progress.laps}`, width - safe.right - 16, safe.top + 23, {
      size: 18,
      align: 'right',
    });
    drawText(ctx, formatTime(progress.finished ? progress.totalTime : progress.lapTime), width - safe.right - 16, safe.top + 46, {
      size: 16,
      align: 'right',
      weight: 500,
      color: '#e8ecf4',
    });
    if (progress.bestLap !== null || this.records?.bestLap) {
      drawText(ctx, `BEST ${formatTime(progress.bestLap ?? this.records.bestLap)}`, width - safe.right - 16, safe.top + 68, {
        size: 13,
        align: 'right',
        weight: 500,
        color: progress.bestLap !== null ? '#5dff8a' : '#9aa3b8',
      });
    }
    if (this.mode) {
      drawText(ctx, modeName(this.mode), width - safe.right - 16, safe.top + 88, {
        size: 12,
        align: 'right',
        weight: 500,
        color: '#e8ecf4',
      });
    }
    drawText(ctx, 'Tap here to end', safe.left + 12, safe.top + 23, {
      size: 12,
      align: 'left',
      weight: 500,
      color: '#e8ecf4',
    });
    const kmh = Math.round((car.speed / tuning.maxSpeed) * DISPLAY_TOP_SPEED);
    drawText(ctx, String(kmh), centerX + 180, height - 24, { size: 30, align: 'right' });
    drawText(ctx, 'km/h', centerX + 186, height - 24, { size: 13, align: 'left', weight: 500, color: '#e8ecf4' });
    if (crashing) {
      drawText(ctx, 'CRASH!', centerX, safe.top + 52, { size: 20, color: '#ff6b6b' });
    } else if (car.offRoad) {
      drawText(ctx, 'OFF ROAD', centerX, safe.top + 52, { size: 14, color: '#ffb86b' });
    }
    if (this.banner) {
      const { age } = this.banner;
      const alpha = Math.min(1, age / 0.15, (BANNER_SECONDS - age) / 0.5);
      const pop = 1 + 0.25 * Math.max(0, 1 - age / 0.25);
      ctx.globalAlpha = Math.max(0, alpha);
      drawText(ctx, this.banner.title, centerX, height * 0.3, { size: 44 * pop, color: '#ffffff' });
      drawText(ctx, this.banner.sub, centerX, height * 0.3 + 38, { size: 22, color: this.banner.color });
      ctx.globalAlpha = 1;
    }
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.55 * this.flash})`;
      ctx.fillRect(0, 0, width, height);
    }

    debug.set('speed', `${Math.round(car.speed)} (${Math.round(percent * 100)}%)`);
    debug.set('x', car.x.toFixed(2));
    debug.set('yaw', `${((car.yaw * 180) / Math.PI).toFixed(1)}° (cam ${((camYaw * 180) / Math.PI).toFixed(1)}°)`);
    debug.set('road turn', `${car.roadTurn.toFixed(2)} rad/s`);
    debug.set('crashes', String(car.crashes));
    debug.set('traffic', this.traffic ? `${this.traffic.vehicles.length} vehicles` : 'none');
    debug.set('lap', `${progress.lap}/${progress.laps}  z ${Math.round(car.z % world.track.length)} / ${world.track.length}`);
  }

  /** Arrows at the bottom edge for vehicles coming up behind, where the camera cannot see them yet. */
  #drawWarnings(ctx, { z, camX, alpha, perUnit, centre }) {
    const { width, height, safe } = this.game.viewport;
    const { car } = this;
    for (const v of this.traffic.vehicles) {
      const rear = v.prevZ + (v.z - v.prevZ) * alpha;
      const gap = z - (rear + v.length); // how far its front is behind the car's rear
      // Only those really behind: not the ones alongside or being passed, and not the far-off slow ones.
      if (gap < -300 || gap > WARN_DISTANCE || (v.speed < car.speed + 250 && gap > 1200)) continue;
      const x = clamp(centre + (v.x - camX) * perUnit, safe.left + 110, width - safe.right - 110);
      const y = height - 12;
      ctx.globalAlpha = clamp(1 - gap / WARN_DISTANCE, 0.3, 1);
      ctx.fillStyle = '#ffb020';
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y - 9);
      ctx.lineTo(x + 15, y + 7);
      ctx.lineTo(x - 15, y + 7);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}
