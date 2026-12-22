// Race screen: the car drives for real (physics, chase camera, pedals, off-road shake) and the race
// rules count laps and times (race-progress.js). Rivals come later.

import { debug } from '../../core/debug.js';
import { CAR_WIDTH, drawCar } from '../../render/car-art.js';
import { drawText, fillVerticalGradient, roundedRect } from '../../render/ui.js';
import { ChaseCamera } from '../camera.js';
import { Car } from '../car.js';
import { findCollision } from '../collision.js';
import { formatTime, RaceProgress } from '../race-progress.js';

const DISPLAY_TOP_SPEED = 240; // what top speed reads as on the speedometer (km/h)
const FLASH_SECONDS = 0.35;
const SHAKE_ZOOM = 1.02; // the picture is enlarged slightly while shaking so the edges never show a gap

export class RaceState {
  constructor(game) {
    this.game = game;
    this.car = new Car();
    this.car.params = game.tuning; // shared object: the tuning panel edits it live
    this.camera = new ChaseCamera();
    this.progress = null;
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
  }

  enter() {
    this.reset();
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

    car.update(dt, input, world.track);
    if (car.canCrash) {
      const hit = findCollision(world.track, this.prev.z, car.z, car.x);
      if (hit) {
        car.crash(hit);
        this.flash = 1;
      }
    }
    this.flash = Math.max(0, this.flash - dt / FLASH_SECONDS);
    this.camera.lag = tuning.cameraLag;
    this.camera.yawLag = tuning.cameraYawLag;
    this.camera.update(dt, car.x, car.yaw);

    const events = this.progress.update(dt, this.prev.z, car.z);
    this.time = this.progress.time;
    if (events.some((event) => event.type === 'finish')) this.finish();
  }

  tap(x) {
    // Placeholder exit: tap the left edge of the screen to end the race early.
    if (x < 70) this.finish();
  }

  finish() {
    const { progress } = this;
    this.game.states.change('results', {
      finished: progress.finished,
      time: progress.time,
      laps: progress.laps,
      lapTimes: [...progress.lapTimes],
      bestLap: progress.bestLap,
      distance: this.car.z,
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
    const shaking = crashing || (car.offRoad && percent > 0.05);
    if (shaking) {
      const amount = Math.max(car.offRoad ? 1 + 2.5 * percent : 0, crashing ? 9 * (1 - crashProgress) : 0);
      ctx.save();
      ctx.translate(width / 2 + Math.sin(this.time * 83) * amount, height / 2 + Math.sin(this.time * 61 + 1) * amount);
      ctx.scale(SHAKE_ZOOM, SHAKE_ZOOM);
      ctx.translate(-width / 2, -height / 2);
    }
    world.render(ctx, viewport, z - world.renderer.playerZ, camX, camYaw, tuning.parallax);
    if (shaking) ctx.restore();

    // The car sits where the road meets the bottom of the screen; the camera lags behind it
    // sideways, so steering shifts the car across the screen before the view catches up.
    const view = world.renderer.view;
    const perUnit = view.unit / view.cameraHeight; // screen units per world unit at the car's distance
    const half = world.track.roadWidth / 2;
    const bounce =
      Math.sin(this.time * 47) * 0.8 * percent + (car.offRoad ? Math.sin(this.time * 93) * 2.4 * percent : 0);
    drawCar(ctx, this.game.carArt, view.cx + (carX - camX) * half * perUnit, height - 10, CAR_WIDTH * perUnit, {
      lean: car.lean,
      yaw: carYaw - camYaw + (crashing ? car.crashSide * 0.45 * Math.sin(crashProgress * Math.PI) : 0),
      bounce,
      braking: car.braking,
    });

    // HUD (a proper one comes in Part 6): steering meter, timer, speed.
    const meterWidth = 200;
    const meterX = centerX - meterWidth / 2;
    const meterY = safe.top + 18;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    roundedRect(ctx, meterX, meterY, meterWidth, 10, 5);
    ctx.fill();
    ctx.fillStyle = '#ff4d4d';
    ctx.fillRect(centerX + (Math.min(0, steer) * meterWidth) / 2, meterY, (Math.abs(steer) * meterWidth) / 2, 10);
    ctx.fillStyle = '#fff';
    ctx.fillRect(centerX - 1, meterY - 2, 2, 14);

    const { progress } = this;
    drawText(ctx, `LAP ${progress.lap}/${progress.laps}`, width - safe.right - 16, safe.top + 23, {
      size: 18,
      align: 'right',
    });
    drawText(ctx, formatTime(progress.lapTime), width - safe.right - 16, safe.top + 46, {
      size: 16,
      align: 'right',
      weight: 500,
      color: '#e8ecf4',
    });
    drawText(ctx, 'Tap here to end', safe.left + 12, safe.top + 23, {
      size: 12,
      align: 'left',
      weight: 500,
      color: '#e8ecf4',
    });
    const kmh = Math.round((car.speed / tuning.maxSpeed) * DISPLAY_TOP_SPEED);
    drawText(ctx, String(kmh), centerX + 110, height - 24, { size: 30, align: 'right' });
    drawText(ctx, 'km/h', centerX + 116, height - 24, { size: 13, align: 'left', weight: 500, color: '#e8ecf4' });
    if (crashing) {
      drawText(ctx, 'CRASH!', centerX, safe.top + 52, { size: 20, color: '#ff6b6b' });
    } else if (car.offRoad) {
      drawText(ctx, 'OFF ROAD', centerX, safe.top + 52, { size: 14, color: '#ffb86b' });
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
    debug.set('lap', `${progress.lap}/${progress.laps}  z ${Math.round(car.z % world.track.length)} / ${world.track.length}`);
  }
}
