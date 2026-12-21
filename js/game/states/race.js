// Race placeholder. It exists to prove the engine shell (fixed-step simulation, interpolated
// rendering, input, scaling). Parts 3-5 replace it with the real track, car and rules.

import { clamp } from '../../core/math.js';
import { drawText, fillVerticalGradient, roundedRect } from '../../render/ui.js';

const DURATION = 15; // seconds until the placeholder race ends by itself
const SPEED = 60; // placeholder world units per second
const STEER_RATE = 1.6; // road widths per second at full steering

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
  }

  update(dt) {
    this.prevCarX = this.carX;
    this.prevDistance = this.distance;

    this.time += dt;
    this.distance += SPEED * dt;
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
    const { width, height, safe } = this.game.viewport;
    const carX = this.prevCarX + (this.carX - this.prevCarX) * alpha;
    const distance = this.prevDistance + (this.distance - this.prevDistance) * alpha;

    const horizon = height * 0.42;
    fillVerticalGradient(ctx, 0, 0, width, horizon, '#4aa3ff', '#bfe3ff');
    ctx.fillStyle = '#2e8b4a';
    ctx.fillRect(0, horizon, width, height - horizon);

    // Road: a trapezoid from the horizon to the bottom edge.
    const centerX = width / 2;
    const roadBottom = width * 0.62;
    const roadTop = width * 0.03;
    ctx.fillStyle = '#4a4e58';
    ctx.beginPath();
    ctx.moveTo(centerX - roadTop, horizon);
    ctx.lineTo(centerX + roadTop, horizon);
    ctx.lineTo(centerX + roadBottom, height);
    ctx.lineTo(centerX - roadBottom, height);
    ctx.closePath();
    ctx.fill();

    // Scrolling centre dashes, spaced by perspective.
    ctx.fillStyle = '#f2f2f2';
    const dashes = 14;
    for (let i = 0; i < dashes; i += 1) {
      const t0 = (i + ((distance / 20) % 1)) / dashes;
      const t1 = t0 + 0.5 / dashes;
      const y0 = horizon + (height - horizon) * t0 * t0;
      const y1 = horizon + (height - horizon) * Math.min(1, t1) ** 2;
      const w0 = roadTop + (roadBottom - roadTop) * t0 * t0 * 0.03 + 0.5;
      const w1 = roadTop + (roadBottom - roadTop) * Math.min(1, t1) ** 2 * 0.03 + 0.5;
      ctx.beginPath();
      ctx.moveTo(centerX - w0, y0);
      ctx.lineTo(centerX + w0, y0);
      ctx.lineTo(centerX + w1, y1);
      ctx.lineTo(centerX - w1, y1);
      ctx.closePath();
      ctx.fill();
    }

    // Car: a simple block that leans with the steering input.
    const carScreenX = centerX + carX * roadBottom * 0.6;
    const carY = height - 70;
    ctx.save();
    ctx.translate(carScreenX, carY);
    ctx.rotate(this.game.input.steer * 0.12);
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
    const steer = this.game.input.steer;
    ctx.fillStyle = '#ff4d4d';
    ctx.fillRect(centerX + Math.min(0, steer) * meterWidth / 2, meterY, Math.abs(steer) * meterWidth / 2, 10);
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
