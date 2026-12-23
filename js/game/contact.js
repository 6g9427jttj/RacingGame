// What happens when the player's car touches another vehicle. Pure logic (no DOM).
//
//   rear  the player has run into the back of it: a crash if fast, otherwise just a bump
//   side  the two have touched flanks: the car is pushed off and loses a little speed
//
// Traffic coming from behind keeps its own distance (see traffic.js), so it is not handled here.

import { KMH, PLAYER_SIZE } from './traffic.js';

/** Running into somebody this much faster than they are going is a crash. */
export const CRASH_CLOSING_SPEED = 30 * KMH;

/**
 * @param {Array} vehicles from Traffic.vehicles, after their update
 * @param {{z: number, x: number}} player the car now
 * @param {{z: number, x: number}} before the car one step ago
 * @param {number} roadHalf half the road width in world units
 * @returns {Array<{kind: 'rear'|'side', side: -1|1, vehicle: object}>} side: 1 = the car is to its right
 */
export function findContacts(vehicles, player, before, roadHalf) {
  const contacts = [];
  for (const v of vehicles) {
    const reach = PLAYER_SIZE.halfWidth + v.halfWidth;
    const dx = (player.x - v.x) * roadHalf;
    if (Math.abs(dx) >= reach) continue;
    const front = player.z + PLAYER_SIZE.length;
    if (player.z >= v.z + v.length || front <= v.z) continue;

    const wasBehind = before.z + PLAYER_SIZE.length <= v.prevZ + 1; // the car was behind it
    const wasAhead = v.prevZ + v.length <= before.z + 1;
    const wasInLine = Math.abs(before.x - v.prevX) * roadHalf < reach;
    let kind;
    if (wasBehind) {
      // Cutting a corner: whichever overlap is smaller says from which direction they met.
      kind = wasInLine || front - v.z <= reach - Math.abs(dx) ? 'rear' : 'side';
    } else if (wasInLine) {
      if (wasAhead) continue; // it came up from behind: that is the traffic's business
      kind = player.z <= v.z ? 'rear' : 'side';
    } else {
      kind = 'side';
    }
    contacts.push({ kind, side: dx >= 0 ? 1 : -1, vehicle: v });
  }
  return contacts;
}

/**
 * Moves the car out of whatever it touched and applies the consequences.
 * @param {import('./car.js').Car} car
 * @param {ReturnType<typeof findContacts>} contacts
 * @param {{roadHalf: number, crashes?: boolean}} options crashes false: nothing worse than a bump
 * @returns {'crash' | 'scrape' | 'bump' | null} the worst thing that happened, for effects
 */
export function resolveContacts(car, contacts, { roadHalf, crashes = true }) {
  let result = null;
  for (const { kind, side, vehicle: v } of contacts) {
    if (kind === 'rear') {
      const closing = car.speed - v.speed;
      car.z = Math.min(car.z, v.z - PLAYER_SIZE.length - 1);
      if (crashes && car.canCrash && closing > CRASH_CLOSING_SPEED) {
        car.crash({ clearX: car.x, speed: Math.min(car.speed * car.params.crashSpeed, v.speed * 0.7), yaw: 0 });
        result = 'crash';
      } else {
        car.speed = Math.min(car.speed, v.speed * 0.95);
        if (closing > 5 * KMH) result ??= 'bump';
      }
    } else {
      const clearX = v.x + (side * (PLAYER_SIZE.halfWidth + v.halfWidth + 30)) / roadHalf;
      if (car.sideswipe(side, clearX) && result !== 'crash') result = 'scrape';
    }
  }
  return result;
}
