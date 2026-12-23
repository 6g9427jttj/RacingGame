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
    return { finished: false, time: 0, laps: 0, lapTimes: [], bestLap: null, distance: 0, trackName: '', modeName: '', crashes: 0, record: null };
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

    const { record } = stats;
    const top = safe.top + 34;
    drawText(ctx, stats.finished ? 'Finished' : 'Race ended', width / 2, top, { size: 38 });
    if (stats.trackName) {
      const crashes = stats.crashes === 1 ? '1 crash' : `${stats.crashes} crashes`;
      const line = [stats.trackName, stats.modeName, crashes].filter(Boolean).join('  ·  ');
      drawText(ctx, line, width / 2, top + 28, { size: 14, weight: 500, color: '#9aa3b8' });
    }
    if (stats.finished) {
      drawText(ctx, formatTime(stats.time), width / 2, top + 66, { size: 32 });
      if (record?.newTotal) {
        drawText(ctx, 'NEW RECORD!', width / 2, top + 98, { size: 18, color: '#ffd166' });
      } else if (record?.best.bestTotal) {
        drawText(ctx, `Record ${formatTime(record.best.bestTotal)}`, width / 2, top + 98, {
          size: 15,
          weight: 500,
          color: '#9aa3b8',
        });
      }
    } else {
      drawText(ctx, `${Math.round(stats.distance / 100)} m driven`, width / 2, top + 66, {
        size: 18,
        weight: 500,
        color: '#9aa3b8',
      });
    }

    // One row per finished lap, the fastest one highlighted.
    const rowHeight = 24;
    let y = top + 136;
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
      if (best && record?.newLap) {
        drawText(ctx, 'RECORD', width / 2 + 120, y, { size: 12, align: 'left', color: '#ffd166' });
      }
      y += rowHeight;
    });

    if (this.time >= MIN_VISIBLE) {
      drawText(ctx, 'Tap to continue', width / 2, height - safe.bottom - 28, { size: 18, weight: 500 });
    }
  }
}
