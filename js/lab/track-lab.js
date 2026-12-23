// Track lab: flies through a track automatically so the road renderer, hills, curves and scenery can
// be judged by eye, and measures how long drawing takes on the device you open it on.
//
// URL options: ?track=desert   ?dpr=1.5   ?speed=9000   ?distance=300   ?x=0.4 (fixed lateral position)

import { ChaseCameraDefaults } from '../game/camera.js';
import { debug } from '../core/debug.js';
import { clamp } from '../core/math.js';
import { GameLoop } from '../core/loop.js';
import { Viewport } from '../core/viewport.js';
import { findSegment } from '../game/track.js';
import { loadTrackIndex, loadWorld } from '../game/world.js';

debug.init();

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const number = (name, fallback) => {
  const value = parseFloat(params.get(name));
  return Number.isFinite(value) ? value : fallback;
};

const canvas = $('game');
const ctx = canvas.getContext('2d', { alpha: false });
const viewport = new Viewport(canvas, { maxDpr: number('dpr', 2) });

const state = {
  world: null,
  position: 0,
  prevPosition: 0,
  speed: number('speed', 7200), // world units per second
  drawDistance: number('distance', 240),
  sweep: !params.has('x'), // slowly swing left/right so lateral movement is visible too
  x: number('x', 0),
  time: 0,
  paused: false,
  frameMs: 0, // smoothed time spent drawing
};

// Exposed for experiments from a console or an automated test.
window.__trackLab = { state, viewport, params };

function showError(message) {
  const element = $('error');
  element.hidden = !message;
  element.textContent = message ?? '';
}

async function load(id) {
  try {
    showError(null);
    const world = await loadWorld(id);
    world.renderer.setDrawDistance(state.drawDistance);
    state.world = world;
    state.position = 0;
    state.prevPosition = 0;
    state.time = 0;
    world.offsets.sky = 0;
    world.offsets.hills.fill(0);
    for (const button of document.querySelectorAll('[data-track]')) {
      button.classList.toggle('is-on', button.dataset.track === world.track.id);
    }
    window.__trackLab.world = world;
  } catch (error) {
    showError(error.message);
    debug.log(error.message);
  }
}

// ---- controls ---------------------------------------------------------------------------

const SLIDERS = [
  { key: 'speed', label: 'Speed', min: 0, max: 20000, step: 200, unit: ' u/s', digits: 0 },
  { key: 'drawDistance', label: 'Draw distance', min: 60, max: 400, step: 10, unit: ' seg', digits: 0 },
  { key: 'dpr', label: 'Resolution', min: 0.5, max: 3, step: 0.25, unit: '×', digits: 2 },
];

function buildSliders() {
  for (const config of SLIDERS) {
    const label = document.createElement('label');
    label.className = 'slider';
    const name = document.createElement('span');
    name.textContent = config.label;
    const range = document.createElement('input');
    range.type = 'range';
    range.min = config.min;
    range.max = config.max;
    range.step = config.step;
    const output = document.createElement('output');

    const read = () => (config.key === 'dpr' ? viewport.maxDpr : state[config.key]);
    const show = () => {
      output.textContent = `${Number(read()).toFixed(config.digits)}${config.unit}`;
    };
    range.value = read();
    range.addEventListener('input', () => {
      const value = clamp(Number(range.value), config.min, config.max);
      if (config.key === 'dpr') viewport.setMaxDpr(value);
      else state[config.key] = value;
      if (config.key === 'drawDistance') state.world?.renderer.setDrawDistance(value);
      show();
    });
    show();
    label.append(name, range, output);
    $('sliders').append(label);
  }

  const sweepLabel = document.createElement('label');
  sweepLabel.className = 'slider slider--check';
  const sweep = document.createElement('input');
  sweep.type = 'checkbox';
  sweep.checked = state.sweep;
  sweep.addEventListener('change', () => {
    state.sweep = sweep.checked;
  });
  const text = document.createElement('span');
  text.textContent = 'Sway left and right';
  sweepLabel.append(sweep, text);
  $('sliders').append(sweepLabel);
}

async function buildTrackButtons() {
  const index = await loadTrackIndex();
  for (const entry of index.tracks) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn';
    button.dataset.track = entry.id;
    button.textContent = entry.name;
    button.addEventListener('click', () => load(entry.id));
    $('trackButtons').append(button);
  }
  return index;
}

$('toggleBtn').addEventListener('click', () => {
  const body = $('panelBody');
  body.hidden = !body.hidden;
  $('toggleBtn').textContent = body.hidden ? 'Show' : 'Hide';
});
$('pauseBtn').addEventListener('click', () => {
  state.paused = !state.paused;
  $('pauseBtn').textContent = state.paused ? 'Resume' : 'Pause';
});
$('restartBtn').addEventListener('click', () => {
  state.position = 0;
  state.prevPosition = 0;
  state.time = 0;
});
window.addEventListener('resize', () => viewport.resize());

// ---- loop -------------------------------------------------------------------------------

function update(dt) {
  const { world } = state;
  if (!world || state.paused) return;
  state.prevPosition = state.position;
  state.time += dt;
  const distance = state.speed * dt;
  state.position = (state.position + distance) % world.track.length;
  if (state.position < state.prevPosition) state.prevPosition -= world.track.length;
}

function render(alpha) {
  const { world } = state;
  viewport.apply(ctx);
  if (!world) {
    ctx.fillStyle = '#0b0d12';
    ctx.fillRect(0, 0, viewport.width, viewport.height);
    return;
  }
  const position = state.prevPosition + (state.position - state.prevPosition) * alpha;
  // The sway moves the camera left and right and turns it the way a car would while doing that.
  const x = state.sweep ? Math.sin(state.time * 0.7) * 0.6 : state.x;
  const sideways = state.sweep ? Math.cos(state.time * 0.7) * 0.42 : 0; // road half-widths per second
  const half = world.track.roadWidth / 2;
  const yaw = state.speed > 500 ? Math.asin(clamp((sideways * half) / state.speed, -1, 1)) : 0;
  world.render(ctx, viewport, position, x, yaw * ChaseCameraDefaults.follow);
  state.frameMs += (world.renderer.stats.ms - state.frameMs) * 0.1;
  debug.set('draw ms', state.frameMs.toFixed(2));
  debug.frame();
  updateReadout(x);
}

let lastReadout = 0;
function updateReadout(x) {
  const now = performance.now();
  if (now - lastReadout < 200) return;
  lastReadout = now;
  const { world } = state;
  const segment = findSegment(world.track, state.position + world.renderer.playerZ);
  const stats = world.renderer.stats;
  $('readout').textContent = [
    `track       ${world.track.name} (${world.track.segments.length} segments)`,
    `position    ${Math.round(state.position)}  segment ${segment.index}`,
    `curve       ${segment.curve.toFixed(2)}   hill ${(segment.y2 - segment.y1).toFixed(0)}`,
    `x           ${x.toFixed(2)}`,
    `draw        ${state.frameMs.toFixed(2)} ms  (${stats.segments} segments, ${stats.sprites} sprites)`,
    `canvas      ${canvas.width}x${canvas.height}  dpr ${viewport.dpr.toFixed(2)}`,
  ].join('\n');
}

const loop = new GameLoop({ update, render });

buildSliders();
const index = await buildTrackButtons();
await load(params.get('track') ?? index.default);
loop.start();
