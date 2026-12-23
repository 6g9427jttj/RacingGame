// Other road users seen from behind: a painted rear face (cars use the player's car art in other
// colours) plus simple flat sides, so that a vehicle alongside is a solid body and not a picture
// that vanishes. Everything is drawn in code.

import { CAR_COLORS, TAIL_LIGHTS, createCarArt } from './car-art.js';
import { roundedRect } from './ui.js';

/** Size of the rear face of each kind of vehicle, in world units. */
export const VEHICLE_SHAPES = Object.freeze({
  car: Object.freeze({ width: 640, height: 400 }),
  van: Object.freeze({ width: 700, height: 730 }),
  truck: Object.freeze({ width: 780, height: 1160 }),
});

const PAINT = {
  white: { body: '#e6e9ee', dark: '#aeb4c1', light: '#ffffff' },
  silver: { body: '#b6bcc8', dark: '#7f8796', light: '#dde1e9' },
  blue: { body: '#2f6fe0', dark: '#1d479a', light: '#6fa0ff' },
  green: { body: '#2fae5b', dark: '#1d7339', light: '#6fe39a' },
};

const GLASS = '#1b2233';
const TYRE = '#14161c';
const CHASSIS = '#23262f';
const SHADOW = 'rgba(0, 0, 0, 0.3)';
const REAR_FROM = 500; // the rear face is drawn once it is at least this far from the camera

// Light positions as fractions of the rear face: [left, right].
const LIGHTS = {
  car: TAIL_LIGHTS,
  van: [
    { x: 0.04, y: 0.48, w: 0.07, h: 0.23 },
    { x: 0.89, y: 0.48, w: 0.07, h: 0.23 },
  ],
  truck: [
    { x: 0.08, y: 0.768, w: 0.15, h: 0.04 },
    { x: 0.77, y: 0.768, w: 0.15, h: 0.04 },
  ],
};

// ---- rear faces ---------------------------------------------------------------------------

function canvasFor(width, height, quality) {
  const canvas = document.createElement('canvas');
  canvas.width = width * quality;
  canvas.height = height * quality;
  const ctx = canvas.getContext('2d');
  ctx.scale(quality, quality);
  return { canvas, ctx };
}

function box(ctx, color, x, y, w, h, radius = 0) {
  ctx.fillStyle = color;
  if (radius > 0) {
    roundedRect(ctx, x, y, w, h, radius);
    ctx.fill();
  } else ctx.fillRect(x, y, w, h);
}

function paintVanRear(paint, quality) {
  const { canvas, ctx } = canvasFor(200, 210, quality);
  box(ctx, TYRE, 8, 168, 36, 42, 8);
  box(ctx, TYRE, 156, 168, 36, 42, 8);
  const body = ctx.createLinearGradient(0, 2, 0, 186);
  body.addColorStop(0, paint.light);
  body.addColorStop(0.18, paint.body);
  body.addColorStop(1, paint.dark);
  box(ctx, body, 4, 2, 192, 184, 16);
  box(ctx, GLASS, 20, 24, 74, 60, 7);
  box(ctx, GLASS, 106, 24, 74, 60, 7);
  box(ctx, 'rgba(0, 0, 0, 0.35)', 99, 14, 2, 164); // the gap between the two doors
  box(ctx, CHASSIS, 86, 108, 10, 5, 2);
  box(ctx, CHASSIS, 104, 108, 10, 5, 2);
  box(ctx, '#7d1a1a', 8, 100, 14, 50, 3);
  box(ctx, '#7d1a1a', 178, 100, 14, 50, 3);
  box(ctx, '#e9edf5', 74, 148, 52, 17, 3);
  box(ctx, '#20232c', 4, 172, 192, 18, 6);
  return canvas;
}

function paintTruckRear(paint, quality) {
  const { canvas, ctx } = canvasFor(200, 297, quality);
  box(ctx, TYRE, 10, 238, 40, 59, 8);
  box(ctx, TYRE, 150, 238, 40, 59, 8);
  box(ctx, CHASSIS, 10, 212, 180, 34);
  box(ctx, paint.dark, 2, 2, 196, 212, 4); // frame
  box(ctx, paint.body, 8, 8, 184, 200);
  box(ctx, paint.dark, 8, 154, 184, 20); // stripe
  box(ctx, 'rgba(0, 0, 0, 0.45)', 99, 8, 2, 200); // doors
  for (const x of [34, 66, 134, 166]) {
    box(ctx, 'rgba(0, 0, 0, 0.28)', x - 1, 8, 3, 200); // locking rods
    box(ctx, CHASSIS, x - 6, 184, 13, 6, 2);
  }
  box(ctx, '#7d1a1a', 16, 228, 30, 12, 2);
  box(ctx, '#7d1a1a', 154, 228, 30, 12, 2);
  box(ctx, '#e9edf5', 84, 229, 32, 13, 2);
  box(ctx, '#9aa1ae', 16, 262, 168, 9, 3); // underride guard
  return canvas;
}

const cache = new Map();

/** The painted rear face of a vehicle type in a colour (made once, then reused). */
export function getVehicleArt(type, color, quality = 2) {
  const key = `${type}:${color}`;
  let art = cache.get(key);
  if (art) return art;
  const paint = (type === 'car' ? CAR_COLORS[color] : PAINT[color]) ?? PAINT.white;
  let image;
  if (type === 'truck') image = paintTruckRear(paint, quality);
  else if (type === 'van') image = paintVanRear(paint, quality);
  else image = createCarArt(color, quality);
  art = { type, paint, image, lights: LIGHTS[type], ...VEHICLE_SHAPES[type] };
  cache.set(key, art);
  return art;
}

// ---- drawing -------------------------------------------------------------------------------

function poly(ctx, color, points) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fill();
}

/**
 * The flank that faces the camera. `at(f, up, inset)` is the screen point a fraction f of the way
 * from the rear to the front, `up` above the road and `inset` in from the side of the body.
 */
const FLANKS = {
  car(ctx, paint, at) {
    poly(ctx, paint.dark, [at(0, 60), at(1, 75), at(1, 185), at(0.9, 215), at(0, 215)]);
    for (const [a, b] of [[0.12, 0.3], [0.7, 0.88]]) {
      poly(ctx, TYRE, [at(a, 0), at(b, 0), at(b, 120), at((a + b) / 2, 160), at(a, 120)]);
    }
  },
  van(ctx, paint, at) {
    poly(ctx, paint.dark, [at(0, 90), at(1, 100), at(1, 450), at(0.86, 710), at(0, 728)]);
    poly(ctx, GLASS, [at(0.74, 450), at(0.93, 450), at(0.85, 640), at(0.74, 650)]);
    for (const [a, b] of [[0.1, 0.27], [0.72, 0.89]]) {
      poly(ctx, TYRE, [at(a, 0), at(b, 0), at(b, 145), at((a + b) / 2, 190), at(a, 145)]);
    }
  },
  truck(ctx, paint, at) {
    poly(ctx, CHASSIS, [at(0, 200), at(0.84, 200), at(0.84, 335), at(0, 335)]); // reaches under the cab
    poly(ctx, paint.body, [at(0, 335), at(0.76, 335), at(0.76, 1150), at(0, 1150)]);
    poly(ctx, paint.dark, [at(0, 480), at(0.76, 480), at(0.76, 560), at(0, 560)]);
    poly(ctx, paint.dark, [at(0.8, 210), at(1, 210), at(1, 720), at(0.96, 950), at(0.8, 950)]); // cab
    poly(ctx, GLASS, [at(0.89, 640), at(0.98, 640), at(0.95, 870), at(0.89, 870)]);
    for (const [a, b] of [[0.03, 0.11], [0.13, 0.21], [0.66, 0.74], [0.87, 0.95]]) {
      poly(ctx, TYRE, [at(a, 0), at(b, 0), at(b, 180), at((a + b) / 2, 240), at(a, 180)]);
    }
  },
};

/** What stands on a car's lower body: the side of its cabin. */
function carCabin(ctx, paint, at) {
  poly(ctx, paint.body, [at(0.05, 215, 10), at(0.2, 372, 45), at(0.6, 372, 45), at(0.82, 215, 10)]);
  poly(ctx, GLASS, [at(0.13, 228, 18), at(0.23, 350, 40), at(0.57, 350, 40), at(0.72, 228, 18)]);
}

// How far the painted body of the rear face stays inside its width; the sides line up with that.
const EDGE = { car: 30, van: 14, truck: 8 };

// Surfaces seen from above (the camera is higher than cars and vans): [height, from, to, inset].
const TOPS = {
  car: [215, 0, 0.95, 30], // boot and bonnet
  van: [728, 0, 0.84, 14], // roof
};

function top(ctx, color, art, project, start, length, [up, from, to, inset]) {
  const near = Math.max(start, from * length);
  const far = to * length;
  if (far <= near) return;
  const half = art.width / 2 - inset;
  poly(ctx, color, [project(near, -half, up), project(near, half, up), project(far, half, up), project(far, -half, up)]);
}

function drawBody(ctx, art, project, start, length) {
  const { type, paint } = art;
  const outer = art.width / 2;
  const half = outer - EDGE[type];
  poly(ctx, SHADOW, [project(start, -outer * 1.1, 0), project(start, outer * 1.1, 0), project(length, outer, 0), project(length, -outer, 0)]);

  // The flank that faces the camera is the one whose far end appears inside its near end.
  let side = 0;
  if (project(length, -half, 0).x < project(start, -half, 0).x) side = -1;
  else if (project(length, half, 0).x > project(start, half, 0).x) side = 1;
  const at = (f, up, inset = 0) => project(Math.max(start, f * length), side * (half - inset), up);

  if (side !== 0) FLANKS[type](ctx, paint, at);
  if (TOPS[type]) top(ctx, paint.body, art, project, start, length, TOPS[type]);
  if (type === 'car') {
    if (side !== 0) carCabin(ctx, paint, at);
    top(ctx, paint.light, art, project, start, length, [372, 0.2, 0.6, 75]); // roof
  }
}

function lamp(ctx, rect, left, top, width, height, color, glow, minimum) {
  const w = Math.max(minimum, rect.w * width);
  const h = Math.max(minimum, rect.h * height);
  const x = left + rect.x * width;
  const y = top + rect.y * height;
  ctx.fillStyle = glow;
  ctx.fillRect(x - w * 0.5, y - h * 0.5, w * 2, h * 2);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/**
 * Draws one vehicle. `project` comes from the road renderer.
 *   distance  how far its rear is from the camera
 *   blinker   -1 left, 1 right, 0 off; blinkOn says whether the lamp is lit right now
 */
export function drawVehicle(ctx, art, project, { distance, length, braking = false, blinker = 0, blinkOn = true }) {
  const start = Math.max(0, REAR_FROM - distance); // only what is in front of the camera
  if (start < length) drawBody(ctx, art, project, start, length);
  if (distance < REAR_FROM) return;

  const half = art.width / 2;
  const bottomLeft = project(0, -half, 0);
  const topRight = project(0, half, art.height);
  const left = bottomLeft.x;
  const top = topRight.y;
  const width = topRight.x - left;
  const height = bottomLeft.y - top;
  if (width < 1) return;
  ctx.drawImage(art.image, left, top, width, height);

  if (braking) {
    for (const rect of art.lights) lamp(ctx, rect, left, top, width, height, '#ff5348', 'rgba(255, 70, 60, 0.35)', 1.5);
  }
  if (blinker !== 0 && blinkOn) {
    // The outer half of the tail light on the side it is moving to, in amber.
    const full = art.lights[blinker < 0 ? 0 : 1];
    const rect = { ...full, x: blinker < 0 ? full.x : full.x + full.w / 2, w: full.w / 2 };
    lamp(ctx, rect, left, top, width, height, '#ffb020', 'rgba(255, 176, 32, 0.5)', 2.5);
  }
}
