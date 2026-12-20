// Entry point. Part 0 only draws a placeholder screen; later parts replace it
// (Part 2 introduces the real game loop, scaling and state machine).

import { debug } from './core/debug.js';

debug.init();

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function draw() {
  const w = window.innerWidth;
  const h = window.innerHeight;

  ctx.fillStyle = '#0b0d12';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#e8ecf4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.fillText('RacingGame', w / 2, h / 2 - 16);
  ctx.fillStyle = '#8b93a7';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('Part 0: skeleton running. Triple-tap the top-left corner for debug info.', w / 2, h / 2 + 18);
}

function loop(now) {
  draw();
  debug.frame(now);
  requestAnimationFrame(loop);
}

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);
resize();
requestAnimationFrame(loop);
console.log('RacingGame booted');
