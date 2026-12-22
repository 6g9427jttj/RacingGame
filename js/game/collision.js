// Collisions between the car and the solid roadside objects (trees, rocks, cacti, signs, ...).
// Pure logic (no DOM), so it is unit tested and can be reused for rivals.
//
// Every road segment carries a list of sprites. Each has a lateral position `offset` (in road
// half-widths: +-1 is the road edge) and a scale; the sprite definitions say how wide the object's
// solid core is (`hit`, half-width in world units, before scaling). The car touches an object when
// their sideways gap is smaller than the two half-widths added together and the car is in the
// same segment as the object.
//
// The segments between the car's old and new distance are all checked, so a fast car cannot skip
// over a tree between two simulation steps.

import { mod } from '../core/math.js';
import { SPRITE_DEFS } from '../render/sprites.js';

/** Half of the car's collision width, in world units. The car art is 640 wide; the hit box is narrower so grazing a tree feels fair. */
export const CAR_HIT_HALF = 200;

/**
 * Finds the first solid object touched while the car moved from distance zFrom to zTo, at sideways
 * position x (road half-widths).
 *
 * @returns {null | {sprite: string, offset: number, reach: number, clearX: number}}
 *   reach   how close (in road half-widths) the car's centre may come to the object's centre
 *   clearX  a sideways position at which the car is clear of the object, on the side it came from
 */
export function findCollision(track, zFrom, zTo, x, { carHalf = CAR_HIT_HALF, defs = SPRITE_DEFS } = {}) {
  const half = track.roadWidth / 2;
  const count = track.segments.length;
  const first = Math.floor(Math.min(zFrom, zTo) / track.segmentLength);
  const last = Math.floor(Math.max(zFrom, zTo) / track.segmentLength);

  for (let i = first; i <= last; i += 1) {
    const list = track.segments[mod(i, count)].sprites;
    for (let k = 0; k < list.length; k += 1) {
      const item = list[k];
      const def = defs[item.sprite];
      if (!def || !def.solid) continue;
      const reach = (def.hit * item.scale + carHalf) / half;
      const gap = x - item.offset;
      if (Math.abs(gap) < reach) {
        const side = gap < 0 ? -1 : 1; // the car stays on the side it came from
        return { sprite: item.sprite, offset: item.offset, reach, clearX: item.offset + side * (reach + 0.04) };
      }
    }
  }
  return null;
}
