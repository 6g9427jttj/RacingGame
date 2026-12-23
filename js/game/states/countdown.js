// 3-2-1-GO. The phone is calibrated at the end, so whatever pose the player holds when the race
// starts is "straight ahead".

import { CAR_WIDTH, drawCar } from '../../render/car-art.js';
import { trafficMovers } from '../../render/traffic-view.js';
import { drawText, fillVerticalGradient } from '../../render/ui.js';

const STEP_SECONDS = 0.8;
const LABELS = ['3', '2', '1', 'GO!'];

export class CountdownState {
  constructor(game) {
    this.game = game;
    this.time = 0;
    this.traffic = null;
  }

  enter() {
    this.time = 0;
    this.traffic = this.game.prepareTraffic();
    this.game.pedals.show();
  }

  update(dt) {
    this.time += dt;
    this.traffic?.update(dt, { z: 0, x: 0, speed: 0 }); // the road is already busy while we wait
    if (this.time >= LABELS.length * STEP_SECONDS) {
      this.game.tilt.calibrate(); // returns false if there is no sensor; the race still starts
      this.game.states.change('race');
    }
  }

  render(ctx, alpha) {
    const { width, height } = this.game.viewport;
    const { world } = this.game;
    if (world) {
      // Same view as the first frame of the race: the camera sits playerZ behind the start line.
      const movers = this.traffic
        ? trafficMovers(this.traffic.vehicles, { alpha, time: this.time, roadHalf: world.track.roadWidth / 2, player: { z: 0, x: 0 } })
        : [];
      world.render(ctx, this.game.viewport, -world.renderer.playerZ, 0, 0, this.game.tuning.viewFollow, movers);
      const { view } = world.renderer;
      drawCar(ctx, this.game.carArt, view.cx, height - 10, (CAR_WIDTH * view.unit) / view.cameraHeight);
      world.renderer.drawNear(ctx);
      ctx.fillStyle = 'rgba(11, 13, 18, 0.45)';
      ctx.fillRect(0, 0, width, height);
    } else {
      fillVerticalGradient(ctx, 0, 0, width, height, '#0b0d12', '#1a2036');
    }

    const index = Math.min(LABELS.length - 1, Math.floor(this.time / STEP_SECONDS));
    const local = (this.time % STEP_SECONDS) / STEP_SECONDS;
    const size = 120 * (1.15 - 0.3 * local);
    ctx.globalAlpha = 1 - 0.5 * local;
    drawText(ctx, LABELS[index], width / 2, height * 0.45, {
      size,
      color: index === LABELS.length - 1 ? '#5dff8a' : '#e8ecf4',
    });
    ctx.globalAlpha = 1;

    drawText(ctx, 'Hold the phone the way you want to drive', width / 2, height * 0.78, {
      size: 16,
      weight: 500,
      color: '#9aa3b8',
    });
  }
}
