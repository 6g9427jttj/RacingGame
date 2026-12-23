// Tilt lab: a test page for the steering input. Shows the wheel, the steering value, every
// intermediate number, and lets you tune the feel. Settings are remembered on the device.

import { debug } from '../core/debug.js';
import { storage } from '../core/storage.js';
import { clamp } from '../core/math.js';
import { TiltInput, TILT_DEFAULTS } from '../input/tilt.js';
import { loadTiltSettings, saveTiltSettings } from '../input/tilt-settings.js';
import { KeyboardInput } from '../input/keyboard.js';
import { TouchControls } from '../input/touch.js';
import { InputManager } from '../input/input.js';

debug.init();

const $ = (id) => document.getElementById(id);

const MESSAGES = {
  idle: 'Tap “Enable steering”, then hold the phone in landscape like a steering wheel.',
  waiting: 'Waiting for sensor data…',
  active: 'Steering active. Turn the phone like a wheel: clockwise = right.',
  unsupported: 'This browser does not expose motion sensors. Use the touch buttons or the keyboard.',
  insecure:
    'Motion sensors only work on HTTPS pages. Open the GitHub Pages address instead of a plain http:// one.',
  denied:
    'Motion access was denied. Tap the button to try again. If no prompt appears, close this tab and open the page again.',
  'no-data':
    'No sensor data is arriving (desktop browsers usually have no motion sensor). Use the touch buttons or the keyboard.',
};
const BAD_STATUSES = new Set(['unsupported', 'insecure', 'denied', 'no-data']);

const AXIS_LABEL = {
  '+x': 'landscape, top of phone on the left',
  '-x': 'landscape, top of phone on the right',
  '+y': 'portrait',
  '-y': 'portrait, upside down',
};

const SLIDERS = [
  { key: 'sensitivity', label: 'Sensitivity', min: 0.5, max: 2, step: 0.05, unit: '×', digits: 2 },
  { key: 'deadZone', label: 'Dead zone', min: 0, max: 10, step: 0.5, unit: '°', digits: 1 },
  { key: 'smoothing', label: 'Smoothing', min: 0, max: 200, step: 5, unit: ' ms', digits: 0 },
  { key: 'curve', label: 'Response curve (below 1: small angles steer more)', min: 0.4, max: 2, step: 0.05, unit: '', digits: 2 },
];

// ---- setup ------------------------------------------------------------------------------

const tilt = new TiltInput(loadTiltSettings(storage));
const keyboard = new KeyboardInput();
const touch = new TouchControls({ buttons: ['left', 'right'] });
const input = new InputManager({ tilt, keyboard, touch });

// Handy for experiments from a console or an automated test.
window.__tiltLab = { tilt, input, touch };

const persist = () => saveTiltSettings(storage, tilt.settings, TILT_DEFAULTS);

function buildSliders() {
  const container = $('sliders');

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

    const show = () => {
      output.textContent = `${Number(tilt.settings[config.key]).toFixed(config.digits)}${config.unit}`;
    };
    range.value = tilt.settings[config.key];
    range.addEventListener('input', () => {
      tilt.settings[config.key] = clamp(Number(range.value), config.min, config.max);
      show();
      persist();
    });
    config.sync = () => {
      range.value = tilt.settings[config.key];
      show();
    };
    show();

    label.append(name, range, output);
    container.append(label);
  }

  const invertLabel = document.createElement('label');
  invertLabel.className = 'slider slider--check';
  const invert = document.createElement('input');
  invert.type = 'checkbox';
  invert.checked = tilt.settings.invert;
  invert.addEventListener('change', () => {
    tilt.settings.invert = invert.checked;
    persist();
  });
  const invertText = document.createElement('span');
  invertText.textContent = 'Invert steering';
  invertLabel.append(invert, invertText);
  container.append(invertLabel);

  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'btn';
  reset.textContent = 'Reset settings';
  reset.addEventListener('click', () => {
    Object.assign(tilt.settings, TILT_DEFAULTS);
    invert.checked = tilt.settings.invert;
    for (const config of SLIDERS) config.sync();
    persist();
  });
  container.append(reset);
}

// ---- rendering --------------------------------------------------------------------------

const signed = (value, digits = 2) => `${value < 0 ? '-' : '+'}${Math.abs(value).toFixed(digits)}`;

function renderStatus() {
  const status = tilt.status;
  const element = $('status');
  element.textContent = MESSAGES[status];
  element.classList.toggle('status--ok', status === 'active');
  element.classList.toggle('status--bad', BAD_STATUSES.has(status));

  const enable = $('enableBtn');
  enable.disabled = status === 'waiting' || status === 'active';
  enable.textContent = status === 'denied' ? 'Try again' : 'Enable steering';
  $('calibrateBtn').disabled = status !== 'active';

  if (BAD_STATUSES.has(status)) touch.show();
  $('touchBtn').classList.toggle('is-on', touch.visible);
  $('lab').classList.toggle('lab--touch', touch.visible);
}

function renderReadout() {
  const sample = tilt.sample;
  const fixed = (value) => (value === null ? '   n/a' : value.toFixed(1).padStart(6));
  const orientation = screen.orientation;
  const lines = [
    `status      ${tilt.status}${tilt.stalled ? ' (stalled)' : ''}`,
    `input       ${input.source}   steer ${signed(input.steer)}`,
    `wheel angle ${signed(tilt.angle, 1)}°   raw roll ${signed(tilt.roll, 1)}°   neutral ${signed(tilt.neutral, 1)}°`,
    `held as     ${tilt.axis ? AXIS_LABEL[tilt.axis] : 'n/a'}`,
    `screen up   device axis ${tilt.axis ?? 'n/a'}   gravity in screen plane ${tilt.plane.toFixed(2)}`,
    `page vs phone ${tilt.misaligned ? 'MISMATCH' : 'match'}`,
    `beta ${fixed(sample.beta)}  gamma ${fixed(sample.gamma)}  alpha ${fixed(sample.alpha)}`,
    `screen.orientation ${orientation ? `${orientation.type} ${orientation.angle}°` : 'n/a'}`,
    `sensor rate ${tilt.rate.toFixed(0)} Hz   permission prompt: ${TiltInput.needsPermission ? 'yes (iOS)' : 'no'}`,
  ];
  $('readout').textContent = lines.join('\n');
}

function renderControls() {
  const steer = input.steer;
  const angle = input.source === 'tilt' ? tilt.angle : steer * 45;
  $('wheelRotor').setAttribute('transform', `rotate(${clamp(angle, -120, 120).toFixed(2)})`);

  const fill = $('meterFill').style;
  fill.left = `${steer >= 0 ? 50 : 50 + steer * 50}%`;
  fill.width = `${Math.abs(steer) * 50}%`;
  $('valueText').textContent = signed(steer);
}

// ---- events -----------------------------------------------------------------------------

$('enableBtn').addEventListener('click', async () => {
  $('enableBtn').disabled = true;
  await tilt.enable();
  renderStatus();
});

$('calibrateBtn').addEventListener('click', () => {
  const ok = tilt.calibrate();
  $('status').textContent = ok
    ? 'Neutral set: this pose is now “straight ahead”.'
    : 'Hold the phone upright (not flat) and try again.';
});

$('touchBtn').addEventListener('click', () => {
  touch.toggle();
  renderStatus();
});

tilt.onstatuschange = renderStatus;

// ---- loop -------------------------------------------------------------------------------

const MISMATCH_WARN_MS = 1500;
let misalignedSince = null;
let last = performance.now();

function renderWarning(now) {
  if (tilt.active && tilt.misaligned) misalignedSince ??= now;
  else misalignedSince = null;
  $('warning').hidden = misalignedSince === null || now - misalignedSince < MISMATCH_WARN_MS;
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;

  input.update(dt);
  renderWarning(now);
  renderControls();
  renderReadout();
  debug.set('steer', input.steer);
  debug.frame(now);
  requestAnimationFrame(frame);
}

buildSliders();
renderStatus();
requestAnimationFrame(frame);
