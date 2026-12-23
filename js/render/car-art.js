// The car, seen from behind. Painted once into a canvas (like the roadside sprites) and drawn with a
// few per-frame effects: lean, bounce, shadow, lit brake lights. The traffic's cars use the same art
// in other colours (see vehicle-art.js).

import { roundedRect } from './ui.js';

export const CAR_TEXTURE = { width: 240, height: 150 };
/** Car width in world units (a lane is about 1070 wide). */
export const CAR_WIDTH = 640;

// Where the tail lights are, as fractions of the texture, so brake lights can be lit on top of it.
export const TAIL_LIGHTS = [
  { x: 0.1, y: 0.56, w: 0.22, h: 0.1 },
  { x: 0.68, y: 0.56, w: 0.22, h: 0.1 },
];

export const CAR_COLORS = {
  red: { body: '#e8403c', dark: '#a82a27', light: '#ff7a6e' },
  blue: { body: '#2f6fe0', dark: '#1d479a', light: '#6fa0ff' },
  yellow: { body: '#f2c230', dark: '#b88d12', light: '#ffe27a' },
  green: { body: '#2fae5b', dark: '#1d7339', light: '#6fe39a' },
  purple: { body: '#8b4be0', dark: '#5a2c9a', light: '#b98aff' },
  white: { body: '#e3e6ec', dark: '#a9aebb', light: '#ffffff' },
  silver: { body: '#a7adba', dark: '#6f7582', light: '#d5d9e2' },
  black: { body: '#3a4050', dark: '#1d2029', light: '#646c80' },
};

/** Paints the car into a canvas. quality scales the texture size. */
export function createCarArt(colorName = 'red', quality = 2) {
  const color = CAR_COLORS[colorName] ?? CAR_COLORS.red;
  const canvas = document.createElement('canvas');
  canvas.width = CAR_TEXTURE.width * quality;
  canvas.height = CAR_TEXTURE.height * quality;
  const ctx = canvas.getContext('2d');
  ctx.scale(quality, quality);
  const { width: w, height: h } = CAR_TEXTURE;

  // Tyres.
  ctx.fillStyle = '#14161c';
  roundedRect(ctx, 4, 88, 42, 58, 10);
  ctx.fill();
  roundedRect(ctx, w - 46, 88, 42, 58, 10);
  ctx.fill();
  ctx.fillStyle = '#2a2e38';
  roundedRect(ctx, 10, 94, 12, 46, 5);
  ctx.fill();
  roundedRect(ctx, w - 22, 94, 12, 46, 5);
  ctx.fill();

  // Lower body.
  const lower = ctx.createLinearGradient(0, 70, 0, 138);
  lower.addColorStop(0, color.light);
  lower.addColorStop(0.25, color.body);
  lower.addColorStop(1, color.dark);
  ctx.fillStyle = lower;
  roundedRect(ctx, 12, 70, w - 24, 66, 16);
  ctx.fill();

  // Cabin and roof.
  ctx.fillStyle = color.dark;
  ctx.beginPath();
  ctx.moveTo(40, 76);
  ctx.lineTo(62, 14);
  ctx.quadraticCurveTo(w / 2, 4, w - 62, 14);
  ctx.lineTo(w - 40, 76);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = color.body;
  ctx.beginPath();
  ctx.moveTo(50, 74);
  ctx.lineTo(68, 20);
  ctx.quadraticCurveTo(w / 2, 11, w - 68, 20);
  ctx.lineTo(w - 50, 74);
  ctx.closePath();
  ctx.fill();

  // Rear window with a soft reflection.
  const glass = ctx.createLinearGradient(0, 24, 0, 70);
  glass.addColorStop(0, '#39425a');
  glass.addColorStop(1, '#161a26');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(60, 68);
  ctx.lineTo(75, 29);
  ctx.quadraticCurveTo(w / 2, 22, w - 75, 29);
  ctx.lineTo(w - 60, 68);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.beginPath();
  ctx.moveTo(84, 30);
  ctx.lineTo(112, 30);
  ctx.lineTo(92, 66);
  ctx.lineTo(70, 66);
  ctx.closePath();
  ctx.fill();

  // Spoiler.
  ctx.fillStyle = color.dark;
  roundedRect(ctx, 30, 62, 12, 12, 3);
  ctx.fill();
  roundedRect(ctx, w - 42, 62, 12, 12, 3);
  ctx.fill();
  roundedRect(ctx, 18, 56, w - 36, 10, 4);
  ctx.fill();

  // Tail lights (unlit), plate, bumper and exhausts.
  ctx.fillStyle = '#7d1a1a';
  for (const light of TAIL_LIGHTS) {
    roundedRect(ctx, light.x * w, light.y * h, light.w * w, light.h * h, 4);
    ctx.fill();
  }
  ctx.fillStyle = '#e9edf5';
  roundedRect(ctx, w / 2 - 26, 100, 52, 18, 3);
  ctx.fill();
  ctx.fillStyle = '#c3c9d6';
  ctx.fillRect(w / 2 - 20, 106, 40, 3);
  ctx.fillStyle = '#20232c';
  roundedRect(ctx, 26, 122, w - 52, 10, 5);
  ctx.fill();
  ctx.fillStyle = '#0c0d11';
  ctx.beginPath();
  ctx.arc(70, 130, 7, 0, Math.PI * 2);
  ctx.arc(w - 70, 130, 7, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

/**
 * Draws the car with its feet (the bottom edge) at (x, y).
 * state: { lean (steering, -1..1), yaw (radians the car is turned away from the camera's view, so
 * positive = pointing to the right), bounce (screen units, +down), braking }
 */
export function drawCar(ctx, art, x, y, width, { lean = 0, yaw = 0, bounce = 0, braking = false } = {}) {
  const height = width * (CAR_TEXTURE.height / CAR_TEXTURE.width);

  // Shadow stays on the ground while the body bounces and leans.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.beginPath();
  ctx.ellipse(x, y - height * 0.03, width * 0.54, height * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(x + lean * width * 0.03, y + bounce);
  ctx.rotate(lean * 0.05);
  // A car turned away from the view is seen slightly from the side: narrower, with the top leaning
  // away from the way it points. A cheap stand-in for a rotated 3D model.
  const turned = Math.max(-0.5, Math.min(0.5, yaw));
  ctx.transform(Math.cos(turned), 0, -Math.sin(turned) * 0.5, 1, 0, 0);
  ctx.drawImage(art, -width / 2, -height, width, height);

  if (braking) {
    for (const light of TAIL_LIGHTS) {
      const lx = -width / 2 + light.x * width;
      const ly = -height + light.y * height;
      const lw = light.w * width;
      const lh = light.h * height;
      const glow = ctx.createRadialGradient(lx + lw / 2, ly + lh / 2, 0, lx + lw / 2, ly + lh / 2, lw * 0.9);
      glow.addColorStop(0, 'rgba(255, 70, 60, 0.75)');
      glow.addColorStop(1, 'rgba(255, 70, 60, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(lx - lw, ly - lh * 2, lw * 3, lh * 5);
      ctx.fillStyle = '#ff5348';
      roundedRect(ctx, lx, ly, lw, lh, 3);
      ctx.fill();
    }
  }
  ctx.restore();
}
