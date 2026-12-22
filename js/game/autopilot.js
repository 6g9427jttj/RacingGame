// A simple automatic driver: returns the steering that keeps a car on the road. Used to roll the car
// out after the finish line, and the starting point for AI rivals and a demo mode.
// Pure logic (no DOM).

import { clamp } from '../core/math.js';

/**
 * Steering (-1..1) that follows the road and drifts the car towards `targetX` (road half-widths).
 * It cancels the turning of the road (`car.roadTurn`, as worked out in the last Car.update) and
 * aims for a small angle towards the target line.
 */
export function autopilotSteer(car, targetX = 0) {
  const p = car.params;
  const grip = clamp(car.speed / p.turnSpeed, 0.2, 1);
  const wantedYaw = clamp(-0.35 * (car.x - targetX), -0.3, 0.3);
  const wantedTurn = car.roadTurn + p.align * wantedYaw + 4 * (wantedYaw - car.yaw);
  return clamp(wantedTurn / (p.turnRate * grip), -1, 1);
}
