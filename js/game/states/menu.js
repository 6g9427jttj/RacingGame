// Main menu: pick a race. The tap that starts it is also the user gesture that lets iOS show its
// motion-sensor permission prompt.

import { storage } from '../../core/storage.js';
import { drawText, fillVerticalGradient, roundedRect } from '../../render/ui.js';
import { MODES, recordsKey } from '../modes.js';
import { formatTime } from '../race-progress.js';
import { getRecords } from '../records.js';

const BUTTON_HEIGHT = 80;
const BUTTON_GAP = 10;
const BUTTON_MAX_WIDTH = 150;

export class MenuState {
  constructor(game) {
    this.game = game;
    this.time = 0;
    this.busy = false;
    this.best = []; // best race time per mode on the current track
    this.bestFor = null;
  }

  enter() {
    this.time = 0;
    this.busy = false;
    this.bestFor = null;
    this.game.pedals.hide();
    this.game.share?.show();
  }

  exit() {
    this.game.share?.hide();
  }

  update(dt) {
    this.time += dt;
    const id = this.game.world?.track.id;
    if (id && this.bestFor !== id) {
      this.bestFor = id;
      this.best = MODES.map((mode) => getRecords(storage, recordsKey(id, mode.id)).bestTotal);
    }
  }

  /** Where the race buttons are, in logical units (one per entry of MODES, left to right). */
  buttons() {
    const { width, height, safe } = this.game.viewport;
    const room = width - safe.left - safe.right - 32 - BUTTON_GAP * (MODES.length - 1);
    const w = Math.min(BUTTON_MAX_WIDTH, room / MODES.length);
    const total = w * MODES.length + BUTTON_GAP * (MODES.length - 1);
    const left = (width - total) / 2;
    return MODES.map((mode, i) => ({ mode, x: left + i * (w + BUTTON_GAP), y: height * 0.41, w, h: BUTTON_HEIGHT }));
  }

  render(ctx) {
    const { width, height, safe } = this.game.viewport;
    fillVerticalGradient(ctx, 0, 0, width, height, '#0b0d12', '#1a2036');

    drawText(ctx, 'RacingGame', width / 2, height * 0.19, { size: 50 });

    const { world, worldError } = this.game;
    const pulse = 0.55 + 0.45 * Math.sin(this.time * 4);
    if (worldError) {
      drawText(ctx, 'Could not load the track', width / 2, height * 0.5, { size: 24, color: '#ff9a9a' });
      drawText(ctx, worldError.message, width / 2, height * 0.58, { size: 13, weight: 500, color: '#9aa3b8' });
    } else if (!world) {
      ctx.globalAlpha = pulse;
      drawText(ctx, 'Loading track…', width / 2, height * 0.52, { size: 24 });
      ctx.globalAlpha = 1;
    } else {
      ctx.globalAlpha = this.busy ? 0.4 : pulse;
      drawText(ctx, this.busy ? 'Starting…' : 'Tap a race to start', width / 2, height * 0.33, { size: 20 });
      ctx.globalAlpha = 1;
      for (const button of this.buttons()) this.#drawButton(ctx, button);
    }

    drawText(ctx, 'Hold your phone in landscape like a steering wheel', width / 2, height * 0.72, {
      size: 16,
      weight: 500,
      color: '#9aa3b8',
    });
    drawText(ctx, 'Keyboard: left / right to choose, Enter to start', width / 2, height * 0.79, {
      size: 13,
      weight: 500,
      color: '#6f788d',
    });

    drawText(ctx, this.#steeringStatus(), width / 2, height - safe.bottom - 18, {
      size: 12,
      weight: 500,
      color: '#6f788d',
    });
  }

  confirm() {
    return this.tap();
  }

  key(code) {
    if (this.busy || this.game.share?.isOpen) return;
    const step = code === 'ArrowLeft' || code === 'KeyA' ? -1 : code === 'ArrowRight' || code === 'KeyD' ? 1 : 0;
    if (step) this.game.setMode(Math.min(MODES.length - 1, Math.max(0, this.game.mode + step)));
  }

  /** A tap on a button starts that race; a tap anywhere else starts the highlighted one. */
  async tap(x, y) {
    if (this.busy || !this.game.world || this.game.share?.isOpen) return;
    const hit = this.buttons().find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (hit) this.game.setMode(hit.mode.id);
    this.busy = true;
    // Must stay synchronous up to the permission request inside enable().
    await this.game.enableSteering();
    this.game.states.change('countdown');
  }

  #drawButton(ctx, { mode, x, y, w, h }) {
    const chosen = mode.id === this.game.mode;
    ctx.fillStyle = chosen ? 'rgba(255, 77, 77, 0.24)' : 'rgba(255, 255, 255, 0.07)';
    roundedRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.lineWidth = chosen ? 2.5 : 1;
    ctx.strokeStyle = chosen ? '#ff4d4d' : 'rgba(255, 255, 255, 0.22)';
    ctx.stroke();

    const middle = x + w / 2;
    drawText(ctx, mode.title, middle, y + 24, { size: 18 });
    drawText(ctx, mode.sub, middle, y + 44, { size: 12, weight: 500, color: '#9aa3b8' });
    const best = this.best[mode.id];
    drawText(ctx, best ? formatTime(best) : '–', middle, y + 65, { size: 13, weight: 500, color: best ? '#5dff8a' : '#6f788d' });
  }

  #steeringStatus() {
    const { tilt } = this.game;
    if (tilt.status === 'active') return 'Tilt steering ready';
    if (tilt.status === 'waiting') return 'Waiting for the motion sensor…';
    if (['unsupported', 'insecure', 'denied', 'no-data'].includes(tilt.status)) {
      return 'Tilt not available: using touch buttons / keyboard';
    }
    return '';
  }
}
