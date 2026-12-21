// Race placeholder. The road is now the real track and renderer (Part 3); the driving itself is
// still a stand-in: constant speed, steering slides the car sideways. Parts 4-5 replace it with the
// car model and the race rules.

import { clamp } from '../../core/math.js';
import { drawText, fillVerticalGradient, roundedRect } from '../../render/ui.js';

const DURATION = 15; // seconds until the placeholder race ends by itself
const SPEED = 7200; // placeholder speed in world units per second (36 segments per second)
const STEER_RATE = 1.6; // road half-widths per second at full steering

export class RaceState {
  constructor(game) {
    this.game = game;
    this.reset();
  }

  reset() {
    this.time = 0;
    this.distance = 0;
    this.carX = 0; // -1 .. 1 across the road
    this.prevCarX = 0;
    this.prevDistance = 0;
  }

  enter() {
    this.reset();
    const { world } = this.game;
    if (world) {
      world.offsets.sky = 0;
      world.offsets.hills.fill(0);
    }
  }

  update(dt) {
    this.prevCarX = this.carX;
    this.prevDistance = this.distance;

    const step = SPEED * dt;
    this.game.world?.advance(this.distance, step);
    this.time += dt;
    this.distance += step;
    this.carX = clamp(this.carX + this.game.input.steer * STEER_RATE * dt, -1, 1);

    if (this.time >= DURATION) this.finish();
  }

  tap(x) {
    // Placeholder exit: tap the left edge of the screen to end the race early.
    if (x < 70) this.finish();
  }

  finish() {
    this.game.states.change('results', { time: this.time, distance: this.distance });
  }

  render(ctx, alpha) {
    const { viewport } = this.game;
    const { width, height, safe } = viewport;
    const carX = this.prevCarX + (this.carX - this.prevCarX) * alpha;
    const distance = this.prevDistance + (this.distance - this.prevDistance) * alpha;
    const steer = this.game.input.steer;
    const centerX = width / 2;

    const { world } = this.game;
    if (world) {
      world.render(ctx, viewport, distance, carX);
    } else {
      fillVerticalGradient(ctx, 0, 0, width, height, '#4aa3ff', '#2e8b4a');
    }

    // Car: a simple block that leans with the steering input. The camera follows the car sideways,
    // so it always sits at the horizontal centre and the road moves underneath it.
    const carY = height - 36;
    ctx.save();
    ctx.translate(centerX, carY);
    ctx.rotate(steer * 0.12);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    roundedRect(ctx, -38, 10, 76, 12, 6);
    ctx.fill();
    ctx.fillStyle = '#ff4d4d';
    roundedRect(ctx, -34, -22, 68, 44, 8);
    ctx.fill();
    ctx.fillStyle = '#1b1f2b';
    roundedRect(ctx, -26, -14, 52, 14, 4);
    ctx.fill();
    ctx.restore();

    // HUD: steering meter and timer.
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

    drawText(ctx, `${this.time.toFixed(1)} s`, width - safe.right - 16, safe.top + 23, {
      size: 18,
      align: 'right',
    });
    drawText(ctx, 'Tap here to end', safe.left + 12, safe.top + 23, {
      size: 12,
      align: 'left',
      weight: 500,
      color: '#e8ecf4',
    });
  }
}
