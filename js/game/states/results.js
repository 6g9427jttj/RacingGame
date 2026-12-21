// Results placeholder: shows what the race state reports and returns to the menu on tap.

import { drawText, fillVerticalGradient } from '../../render/ui.js';

const MIN_VISIBLE = 0.6; // seconds before a tap is accepted, so a late tap from the race is ignored

export class ResultsState {
  constructor(game) {
    this.game = game;
    this.stats = { time: 0, distance: 0 };
    this.time = 0;
  }

  enter(stats = {}) {
    this.stats = { time: 0, distance: 0, ...stats };
    this.time = 0;
    this.game.pedals.hide();
  }

  update(dt) {
    this.time += dt;
  }

  tap() {
    if (this.time >= MIN_VISIBLE) this.game.states.change('menu');
  }

  confirm() {
    this.tap();
  }

  render(ctx) {
    const { width, height } = this.game.viewport;
    fillVerticalGradient(ctx, 0, 0, width, height, '#0b0d12', '#1a2036');

    drawText(ctx, 'Finished', width / 2, height * 0.25, { size: 48 });
    drawText(ctx, `Time ${this.stats.time.toFixed(1)} s`, width / 2, height * 0.45, { size: 26 });
    drawText(ctx, `Distance ${Math.round(this.stats.distance / 100)} m`, width / 2, height * 0.55, {
      size: 20,
      weight: 500,
      color: '#9aa3b8',
    });

    if (this.time >= MIN_VISIBLE) {
      drawText(ctx, 'Tap to continue', width / 2, height * 0.78, { size: 20, weight: 500 });
    }
  }
}
