// Results screen: finishing time, every lap and the best one. Returns to the menu on tap.

import { drawText, fillVerticalGradient } from '../../render/ui.js';
import { formatTime } from '../race-progress.js';

const MIN_VISIBLE = 0.6; // seconds before a tap is accepted, so a late tap from the race is ignored

export class ResultsState {
  constructor(game) {
    this.game = game;
    this.stats = this.#defaults();
    this.time = 0;
  }

  #defaults() {
    return { finished: false, time: 0, laps: 0, lapTimes: [], bestLap: null, distance: 0 };
  }

  enter(stats = {}) {
    this.stats = { ...this.#defaults(), ...stats };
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
    const { width, height, safe } = this.game.viewport;
    const { stats } = this;
    fillVerticalGradient(ctx, 0, 0, width, height, '#0b0d12', '#1a2036');

    const top = safe.top + 40;
    drawText(ctx, stats.finished ? 'Finished' : 'Race ended', width / 2, top, { size: 40 });
    if (stats.finished) {
      drawText(ctx, formatTime(stats.time), width / 2, top + 50, { size: 30 });
    } else {
      drawText(ctx, `${Math.round(stats.distance / 100)} m driven`, width / 2, top + 46, {
        size: 18,
        weight: 500,
        color: '#9aa3b8',
      });
    }

    // One row per finished lap, the fastest one highlighted.
    const rowHeight = 26;
    let y = top + 98;
    stats.lapTimes.forEach((lapTime, index) => {
      const best = stats.lapTimes.length > 1 && lapTime === stats.bestLap;
      drawText(ctx, `Lap ${index + 1}`, width / 2 - 20, y, {
        size: 18,
        align: 'right',
        weight: 500,
        color: best ? '#5dff8a' : '#9aa3b8',
      });
      drawText(ctx, formatTime(lapTime), width / 2 + 20, y, {
        size: 18,
        align: 'left',
        weight: best ? 700 : 500,
        color: best ? '#5dff8a' : '#e8ecf4',
      });
      y += rowHeight;
    });

    if (this.time >= MIN_VISIBLE) {
      drawText(ctx, 'Tap to continue', width / 2, height - safe.bottom - 28, { size: 18, weight: 500 });
    }
  }
}
