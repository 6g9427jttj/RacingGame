// Tuning panel (developer tool): sliders for every driving-feel number. Open the game with ?tune=1.
// Opening the panel pauses the game; changes apply live and are remembered on the device.

import { resetTuning, saveTuning, TUNING_DEFAULTS } from './tuning.js';

const SLIDERS = [
  { key: 'maxSpeed', label: 'Top speed', min: 6000, max: 12000, step: 250, unit: ' u/s', digits: 0 },
  { key: 'accel', label: 'Acceleration', min: 1000, max: 9000, step: 250, unit: '', digits: 0 },
  { key: 'braking', label: 'Brake strength', min: 4000, max: 24000, step: 500, unit: '', digits: 0 },
  { key: 'coast', label: 'Coasting drag', min: 0, max: 8000, step: 200, unit: '', digits: 0 },
  { key: 'sideSpeed', label: 'Direct: side speed', min: 0.8, max: 2.5, step: 0.05, unit: '', digits: 2 },
  { key: 'bendPush', label: 'Direct: bend push', min: 0.05, max: 0.3, step: 0.01, unit: '', digits: 2 },
  { key: 'sideLag', label: 'Direct: steering lag', min: 0.01, max: 0.3, step: 0.01, unit: ' s', digits: 2 },
  { key: 'turnRate', label: 'Classic: turn rate', min: 0.4, max: 2.4, step: 0.05, unit: ' rad/s', digits: 2 },
  { key: 'turnSpeed', label: 'Full steering from', min: 500, max: 8000, step: 250, unit: ' u/s', digits: 0 },
  { key: 'align', label: 'Classic: steering aid', min: 0, max: 3, step: 0.05, unit: ' /s', digits: 2 },
  { key: 'offRoadDecel', label: 'Off-road drag', min: 0, max: 12000, step: 500, unit: '', digits: 0 },
  { key: 'offRoadLimit', label: 'Off-road speed', min: 500, max: 8000, step: 250, unit: '', digits: 0 },
  { key: 'cameraLag', label: 'Camera lag (side)', min: 0.02, max: 0.4, step: 0.01, unit: ' s', digits: 2 },
  { key: 'cameraYawLag', label: 'Camera lag (turn)', min: 0.01, max: 0.5, step: 0.01, unit: ' s', digits: 2 },
  { key: 'viewFollow', label: 'View turns with car', min: 0, max: 1, step: 0.05, unit: '×', digits: 2 },
];

export function createTuningPanel(game) {
  const tuning = game.tuning;
  const refreshers = [];

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'tune-toggle';
  toggle.textContent = 'Tune';

  const panel = document.createElement('aside');
  panel.className = 'tune-panel';
  panel.hidden = true;

  const bar = document.createElement('div');
  bar.className = 'tune-panel__bar';
  const title = document.createElement('strong');
  title.textContent = 'Driving feel';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn btn--small';
  close.textContent = 'Close';
  bar.append(title, close);
  panel.append(bar);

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
      range.value = tuning[config.key];
      const changed = tuning[config.key] !== TUNING_DEFAULTS[config.key];
      output.textContent = `${Number(tuning[config.key]).toFixed(config.digits)}${config.unit}`;
      label.classList.toggle('is-changed', changed);
    };
    range.addEventListener('input', () => {
      tuning[config.key] = Number(range.value);
      show();
      saveTuning(tuning);
    });
    refreshers.push(show);
    show();
    label.append(name, range, output);
    panel.append(label);
  }

  const autoLabel = document.createElement('label');
  autoLabel.className = 'slider slider--check';
  const auto = document.createElement('input');
  auto.type = 'checkbox';
  auto.addEventListener('change', () => {
    tuning.autoAccelerate = auto.checked;
    saveTuning(tuning);
  });
  refreshers.push(() => {
    auto.checked = tuning.autoAccelerate;
  });
  refreshers[refreshers.length - 1]();
  const autoText = document.createElement('span');
  autoText.textContent = 'Accelerate automatically';
  autoLabel.append(auto, autoText);
  panel.append(autoLabel);

  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'btn btn--small';
  reset.textContent = 'Reset all to defaults';
  reset.addEventListener('click', () => {
    resetTuning(tuning);
    for (const refresh of refreshers) refresh();
  });
  panel.append(reset);

  const open = () => {
    panel.hidden = false;
    toggle.hidden = true;
    game.pause('tuning');
  };
  const shut = () => {
    panel.hidden = true;
    toggle.hidden = false;
    game.resume('tuning');
  };
  toggle.addEventListener('click', open);
  close.addEventListener('click', shut);

  document.body.append(toggle, panel);
  return { open, close: shut, panel, toggle };
}
