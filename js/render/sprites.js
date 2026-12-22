// Roadside sprites, drawn with code so the repo needs no image files.
//
// Each definition says how wide the object is in world units (the road is ~3200 wide), how big
// the texture is, and how to paint it. `solid` / `hit` are used by the race rules in Part 5
// (hit = half-width of the collision area, in world units).
//
// The definitions are plain data + functions and touch no DOM at import time, so track
// validation can use the name list in Node.

import { createRng } from '../core/math.js';
import { roundedRect } from './ui.js';

function pine(ctx, w, h) {
  const cx = w / 2;
  ctx.fillStyle = '#5a391d';
  ctx.fillRect(cx - w * 0.07, h * 0.82, w * 0.14, h * 0.18);

  for (let i = 0; i < 4; i += 1) {
    const top = h * (0.03 + i * 0.19);
    const bottom = top + h * 0.36;
    const half = w * (0.2 + i * 0.085);
    const gradient = ctx.createLinearGradient(cx - half, 0, cx + half, 0);
    gradient.addColorStop(0, '#3a8f54');
    gradient.addColorStop(0.55, '#2c7a45');
    gradient.addColorStop(1, '#1f5f35');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(cx, top);
    ctx.lineTo(cx + half, bottom);
    ctx.lineTo(cx - half, bottom);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.beginPath();
    ctx.moveTo(cx, bottom - h * 0.05);
    ctx.lineTo(cx + half, bottom);
    ctx.lineTo(cx - half, bottom);
    ctx.closePath();
    ctx.fill();
  }
}

function oak(ctx, w, h) {
  const cx = w / 2;
  ctx.fillStyle = '#5a391d';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.07, h);
  ctx.lineTo(cx - w * 0.04, h * 0.5);
  ctx.lineTo(cx + w * 0.04, h * 0.5);
  ctx.lineTo(cx + w * 0.07, h);
  ctx.closePath();
  ctx.fill();

  const blobs = [
    [0.5, 0.32, 0.3],
    [0.3, 0.42, 0.24],
    [0.7, 0.42, 0.24],
    [0.42, 0.22, 0.2],
    [0.62, 0.24, 0.2],
  ];
  for (const [bx, by, br] of blobs) {
    const x = w * bx;
    const y = h * by;
    const r = w * br;
    const gradient = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    gradient.addColorStop(0, '#6cc062');
    gradient.addColorStop(1, '#2f7d3d');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function bush(ctx, w, h) {
  const blobs = [
    [0.3, 0.62, 0.26],
    [0.55, 0.5, 0.3],
    [0.78, 0.64, 0.22],
  ];
  for (const [bx, by, br] of blobs) {
    const x = w * bx;
    const y = h * by;
    const r = w * br;
    const gradient = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r);
    gradient.addColorStop(0, '#5fb35a');
    gradient.addColorStop(1, '#2a7338');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
  ctx.fillRect(w * 0.05, h * 0.9, w * 0.9, h * 0.1);
}

function rock(ctx, w, h) {
  const shape = [
    [0.04, 1],
    [0, 0.62],
    [0.18, 0.3],
    [0.46, 0.06],
    [0.78, 0.2],
    [1, 0.6],
    [0.96, 1],
  ];
  ctx.beginPath();
  shape.forEach(([x, y], i) => (i ? ctx.lineTo(w * x, h * y) : ctx.moveTo(w * x, h * y)));
  ctx.closePath();
  ctx.fillStyle = '#7f838c';
  ctx.fill();

  ctx.fillStyle = '#a2a6af';
  ctx.beginPath();
  ctx.moveTo(w * 0.18, h * 0.3);
  ctx.lineTo(w * 0.46, h * 0.06);
  ctx.lineTo(w * 0.78, h * 0.2);
  ctx.lineTo(w * 0.5, h * 0.42);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.beginPath();
  ctx.moveTo(w * 0.78, h * 0.2);
  ctx.lineTo(w, h * 0.6);
  ctx.lineTo(w * 0.96, h);
  ctx.lineTo(w * 0.62, h);
  ctx.lineTo(w * 0.5, h * 0.42);
  ctx.closePath();
  ctx.fill();
}

function cactus(ctx, w, h) {
  const cx = w / 2;
  const body = '#3f8d4d';
  const shade = '#2f7640';
  const bar = (x, y, bw, bh, color) => {
    ctx.fillStyle = color;
    roundedRect(ctx, x, y, bw, bh, bw / 2);
    ctx.fill();
  };
  bar(cx - w * 0.12, h * 0.04, w * 0.24, h * 0.96, body);
  bar(cx + w * 0.02, h * 0.04, w * 0.1, h * 0.96, shade);
  // left arm
  bar(w * 0.08, h * 0.46, cx - w * 0.08, w * 0.16, body);
  bar(w * 0.08, h * 0.22, w * 0.16, h * 0.32, body);
  // right arm
  bar(cx, h * 0.34, w * 0.4, w * 0.16, body);
  bar(w * 0.76, h * 0.14, w * 0.16, h * 0.28, shade);
}

function arrowSign(direction) {
  return (ctx, w, h) => {
    const cx = w / 2;
    ctx.fillStyle = '#8a8f99';
    ctx.fillRect(cx - w * 0.03, h * 0.45, w * 0.06, h * 0.55);

    const size = w * 0.86;
    const top = h * 0.04;
    ctx.fillStyle = '#ffffff';
    roundedRect(ctx, cx - size / 2, top, size, size * 0.8, w * 0.05);
    ctx.fill();
    ctx.fillStyle = '#f2b705';
    roundedRect(ctx, cx - size / 2 + w * 0.03, top + w * 0.03, size - w * 0.06, size * 0.8 - w * 0.06, w * 0.04);
    ctx.fill();

    // chevron arrow
    const d = direction;
    const midY = top + size * 0.4;
    ctx.strokeStyle = '#1b1b1b';
    ctx.lineWidth = w * 0.09;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - d * size * 0.2, midY - size * 0.22);
    ctx.lineTo(cx + d * size * 0.2, midY);
    ctx.lineTo(cx - d * size * 0.2, midY + size * 0.22);
    ctx.stroke();
  };
}

function billboard(ctx, w, h) {
  ctx.fillStyle = '#6f747d';
  ctx.fillRect(w * 0.18, h * 0.5, w * 0.05, h * 0.5);
  ctx.fillRect(w * 0.77, h * 0.5, w * 0.05, h * 0.5);

  const gradient = ctx.createLinearGradient(0, 0, w, 0);
  gradient.addColorStop(0, '#1d2f6b');
  gradient.addColorStop(1, '#2d56b8');
  ctx.fillStyle = '#e8e8e8';
  roundedRect(ctx, w * 0.04, h * 0.02, w * 0.92, h * 0.56, w * 0.02);
  ctx.fill();
  ctx.fillStyle = gradient;
  roundedRect(ctx, w * 0.07, h * 0.06, w * 0.86, h * 0.48, w * 0.015);
  ctx.fill();

  ctx.fillStyle = '#ff4d4d';
  ctx.beginPath();
  ctx.moveTo(w * 0.07, h * 0.42);
  ctx.lineTo(w * 0.93, h * 0.3);
  ctx.lineTo(w * 0.93, h * 0.38);
  ctx.lineTo(w * 0.07, h * 0.5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${h * 0.2}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RACE!', w / 2, h * 0.2);
}

// The start / finish gantry: two posts and a chequered banner across the road. The car drives under it.
function gantry(ctx, w, h) {
  const post = w * 0.035;
  ctx.fillStyle = '#4b505a';
  ctx.fillRect(w * 0.06, h * 0.1, post, h * 0.9);
  ctx.fillRect(w * 0.94 - post, h * 0.1, post, h * 0.9);
  ctx.fillStyle = '#2b2f36';
  ctx.fillRect(w * 0.06, h * 0.1, post * 0.4, h * 0.9);
  ctx.fillRect(w * 0.94 - post, h * 0.1, post * 0.4, h * 0.9);

  const left = w * 0.04;
  const top = h * 0.02;
  const bannerW = w * 0.92;
  const bannerH = h * 0.34;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(left, top, bannerW, bannerH);
  const cell = bannerH / 3;
  ctx.fillStyle = '#16181d';
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col * cell < bannerW; col += 1) {
      if ((row + col) % 2 === 0) ctx.fillRect(left + col * cell, top + row * cell, Math.min(cell, bannerW - col * cell), cell);
    }
  }
  ctx.fillStyle = '#d63a3a';
  ctx.fillRect(left, top + bannerH, bannerW, h * 0.035);
}

export const SPRITE_DEFS = {
  pine: { width: 1000, texW: 200, texH: 420, draw: pine, solid: true, hit: 150 },
  oak: { width: 1200, texW: 240, texH: 300, draw: oak, solid: true, hit: 160 },
  bush: { width: 700, texW: 200, texH: 120, draw: bush, solid: false, hit: 0 },
  rock: { width: 700, texW: 200, texH: 130, draw: rock, solid: true, hit: 280 },
  cactus: { width: 520, texW: 140, texH: 340, draw: cactus, solid: true, hit: 90 },
  sign_left: { width: 420, texW: 160, texH: 280, draw: arrowSign(-1), solid: true, hit: 50 },
  sign_right: { width: 420, texW: 160, texH: 280, draw: arrowSign(1), solid: true, hit: 50 },
  billboard: { width: 1600, texW: 400, texH: 300, draw: billboard, solid: true, hit: 120 },
  gantry: { width: 4400, texW: 880, texH: 240, draw: gantry, solid: false, hit: 0 },
};

export const SPRITE_NAMES = Object.freeze(Object.keys(SPRITE_DEFS));

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Paints the requested sprites into canvases.
 * Returns { [name]: { image, width, aspect, solid, hit } } where width is in world units and
 * aspect is height / width.
 */
export function createSprites(names = SPRITE_NAMES, quality = 1) {
  const atlas = {};
  for (const name of names) {
    const def = SPRITE_DEFS[name];
    if (!def) throw new Error(`Unknown sprite "${name}"`);
    const w = Math.round(def.texW * quality);
    const h = Math.round(def.texH * quality);
    const canvas = makeCanvas(w, h);
    const ctx = canvas.getContext('2d');
    def.draw(ctx, w, h, createRng(name.length * 7919));
    atlas[name] = { image: canvas, width: def.width, aspect: h / w, solid: def.solid, hit: def.hit };
  }
  return atlas;
}
