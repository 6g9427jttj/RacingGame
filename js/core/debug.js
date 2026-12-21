// Debug overlay: FPS, device/feature info, live values from other modules, and a log tail.
// Built so the game can be debugged on a phone without remote inspector tooling.
//
// Enable with ?debug=1 in the URL, or triple-tap the top-left corner of the screen.
// Other modules can use:  debug.set('steer', 0.42)   and   debug.log('hello')

const MAX_LOG_LINES = 30;
const REFRESH_MS = 250;
const TAP_ZONE_PX = 64;
const TRIPLE_TAP_MS = 900;
const STORAGE_KEY = 'racinggame.debug';

const values = new Map();
const logLines = [];

let panel = null;
let fpsEl = null;
let infoEl = null;
let logEl = null;
let visible = false;
let lastRefresh = 0;
let frames = 0;
let fpsWindowStart = performance.now();
let fps = 0;
let tapTimes = [];

function storageGet() {
  try {
    return sessionStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function storageSet(on) {
  try {
    sessionStorage.setItem(STORAGE_KEY, on ? '1' : '0');
  } catch {
    /* storage can be blocked (private mode); the overlay still works for this page load */
  }
}

function format(value) {
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(3);
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  return String(value);
}

function featureLines() {
  const orientation = screen.orientation;
  const standalone =
    window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  return [
    `viewport  ${innerWidth}x${innerHeight} @${(window.devicePixelRatio || 1).toFixed(2)}x`,
    `screen    ${orientation ? `${orientation.type} (${orientation.angle}deg)` : 'n/a'}`,
    `secure    ${format(window.isSecureContext)}   installed ${format(standalone)}`,
    `orient.   ${format('DeviceOrientationEvent' in window)}   motion ${format('DeviceMotionEvent' in window)}`,
    `permission API ${format(
      typeof window.DeviceOrientationEvent !== 'undefined' &&
        typeof window.DeviceOrientationEvent.requestPermission === 'function'
    )}`,
    `wakeLock  ${format('wakeLock' in navigator)}   fullscreen ${format(
      Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled)
    )}   vibrate ${format('vibrate' in navigator)}`,
    `audio     ${format('AudioContext' in window || 'webkitAudioContext' in window)}   gamepad ${format(
      'getGamepads' in navigator
    )}`,
  ];
}

function renderLog() {
  if (!logEl) return;
  logEl.replaceChildren(
    ...logLines.map(({ level, text }) => {
      const line = document.createElement('div');
      line.className = level;
      line.textContent = text;
      return line;
    })
  );
}

function refresh(now) {
  if (!visible || now - lastRefresh < REFRESH_MS) return;
  lastRefresh = now;
  fpsEl.textContent = `${fps} fps`;
  const live = [...values].map(([key, value]) => `${key.padEnd(9)} ${format(value)}`);
  infoEl.textContent = [...live, ...(live.length ? [''] : []), ...featureLines()].join('\n');
  renderLog();
}

function addLog(level, args) {
  const text = args
    .map((arg) => {
      if (arg instanceof Error) return arg.stack || arg.message;
      if (typeof arg === 'object' && arg !== null) {
        try {
          return JSON.stringify(arg);
        } catch {
          return String(arg);
        }
      }
      return String(arg);
    })
    .join(' ');
  logLines.push({ level, text });
  if (logLines.length > MAX_LOG_LINES) logLines.shift();
}

function captureConsole() {
  for (const level of ['log', 'info', 'warn', 'error']) {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      addLog(level === 'info' ? 'log' : level, args);
      original(...args);
    };
  }
  window.addEventListener('error', (event) => {
    addLog('error', [`${event.message} (${event.filename?.split('/').pop()}:${event.lineno})`]);
  });
  window.addEventListener('unhandledrejection', (event) => {
    addLog('error', ['Unhandled promise rejection:', event.reason]);
  });
}

function buildPanel() {
  panel = document.createElement('div');
  panel.className = 'dbg';
  panel.hidden = true;
  fpsEl = document.createElement('div');
  fpsEl.className = 'dbg__fps';
  infoEl = document.createElement('div');
  logEl = document.createElement('div');
  logEl.className = 'dbg__log';
  panel.append(fpsEl, infoEl, logEl);
  document.body.append(panel);
}

function onPointerDown(event) {
  if (event.clientX > TAP_ZONE_PX || event.clientY > TAP_ZONE_PX) return;
  const now = performance.now();
  tapTimes = tapTimes.filter((t) => now - t < TRIPLE_TAP_MS);
  tapTimes.push(now);
  if (tapTimes.length >= 3) {
    tapTimes = [];
    debug.toggle();
  }
}

export const debug = {
  /** Call once at startup. Safe to call before anything else exists. */
  init() {
    captureConsole();
    buildPanel();
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    const byUrl = new URLSearchParams(location.search).get('debug') === '1';
    this.setVisible(byUrl || storageGet());
  },

  /** Call once per rendered frame; drives the FPS counter and the periodic refresh. */
  frame(now = performance.now()) {
    frames += 1;
    if (now - fpsWindowStart >= 500) {
      fps = Math.round((frames * 1000) / (now - fpsWindowStart));
      frames = 0;
      fpsWindowStart = now;
    }
    refresh(now);
  },

  /** Show a live key/value line, e.g. debug.set('steer', 0.42). Pass undefined to remove it. */
  set(key, value) {
    if (value === undefined) values.delete(key);
    else values.set(key, value);
  },

  /** Redraws the panel right now (used when frames are not being rendered, e.g. while paused). */
  refresh() {
    lastRefresh = 0;
    fps = 0;
    refresh(performance.now());
  },

  log(...args) {
    addLog('log', args);
    console.log(...args);
  },

  toggle() {
    this.setVisible(!visible);
  },

  setVisible(on) {
    visible = Boolean(on);
    if (panel) panel.hidden = !visible;
    storageSet(visible);
    lastRefresh = 0;
  },

  get isVisible() {
    return visible;
  },
};
