// Turns the simulated traffic into things the road renderer can draw.

import { PLAYER_SIZE } from '../game/traffic.js';
import { drawVehicle, getVehicleArt } from './vehicle-art.js';

/**
 * @param {Array} vehicles from Traffic.vehicles
 * @param {{alpha?: number, time?: number, roadHalf: number, player?: {z: number, x: number}}} options
 *   alpha   how far between the last two simulation steps this frame is
 *   time    seconds, drives the blinking of the indicators
 *   player  the car's position, so that whoever is right behind it is not drawn over it
 */
export function trafficMovers(vehicles, { alpha = 1, time = 0, roadHalf, player = null }) {
  const blinkOn = Math.floor(time * 3) % 2 === 0;
  const movers = [];
  for (const v of vehicles) {
    const z = v.prevZ + (v.z - v.prevZ) * alpha;
    const x = v.prevX + (v.x - v.prevX) * alpha;
    // Somebody right behind would only hide the car (a truck: the whole road). The warning arrow
    // at the bottom of the screen stands in for them.
    if (player && z < player.z - 200 && Math.abs(x - player.x) * roadHalf < PLAYER_SIZE.halfWidth + v.halfWidth) continue;
    movers.push({
      z,
      x,
      length: v.length,
      draw: (ctx, project, distance) =>
        drawVehicle(ctx, getVehicleArt(v.type, v.color), project, {
          distance,
          length: v.length,
          braking: v.braking,
          blinker: v.blinker,
          blinkOn,
        }),
    });
  }
  return movers;
}
