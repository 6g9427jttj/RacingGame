// Entry point: creates the game and starts it.

import { debug } from './core/debug.js';
import { Game } from './game/game.js';

debug.init();

const params = new URLSearchParams(location.search);
const game = new Game({
  canvas: document.getElementById('game'),
  rotateOverlay: document.getElementById('rotateOverlay'),
  pauseOverlay: document.getElementById('pauseOverlay'),
  // ?anyorientation=1 lets you develop in a portrait-shaped desktop window.
  allowAnyOrientation: params.get('anyorientation') === '1',
  // ?track=desert picks a track by id (see tracks/index.json).
  trackId: params.get('track'),
  // ?traffic=0..3 picks the kind of race (0 = empty road); ?seed=7 makes the traffic repeat.
  mode: params.get('traffic'),
  seed: params.get('seed'),
});

// Handy for poking at the game from the console when the debug overlay is on.
if (params.get('debug') === '1') window.__game = game;

game.start();

// ?tune=1 adds a panel with sliders for the driving feel (loaded only when asked for).
if (params.get('tune') === '1') {
  import('./game/tuning-panel.js').then((module) => module.createTuningPanel(game));
}
console.log('RacingGame booted');
