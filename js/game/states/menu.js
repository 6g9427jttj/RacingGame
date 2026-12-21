// Main menu placeholder. The tap that starts the game is also the user gesture that lets iOS
// show its motion-sensor permission prompt.

import { drawText, fillVerticalGradient } from '../../render/ui.js';

export class MenuState {
  constructor(game) {
    this.game = game;
    this.time = 0;
    this.busy = false;
  }

  enter() {
    this.time = 0;
    this.busy = false;
    this.game.pedals.hide();
  }

  update(dt) {
    this.time += dt;
  }

  render(ctx) {
    const { width, height, safe } = this.game.viewport;
    fillVerticalGradient(ctx, 0, 0, width, height, '#0b0d12', '#1a2036');

    drawText(ctx, 'RacingGame', width / 2, height * 0.3, { size: 54 });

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
      drawText(ctx, this.busy ? 'Starting…' : 'Tap to start', width / 2, height * 0.52, { size: 28 });
      ctx.globalAlpha = 1;
    }

    drawText(ctx, 'Hold your phone in landscape like a steering wheel', width / 2, height * 0.7, {
      size: 16,
      weight: 500,
      color: '#9aa3b8',
    });
    drawText(ctx, 'Keyboard: arrow keys / A D, Enter to start', width / 2, height * 0.77, {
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

  async tap() {
    if (this.busy || !this.game.world) return;
    this.busy = true;
    // Must stay synchronous up to the permission request inside enable().
    await this.game.enableSteering();
    this.game.states.change('countdown');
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
