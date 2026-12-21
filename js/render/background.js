// Sky and distant hills: pre-rendered, horizontally tileable layers that scroll sideways when the
// road bends (parallax). Rebuilt only when the screen size changes.

import { createRng, mod } from '../core/math.js';

const TAU = Math.PI * 2;
const SKY_HEIGHT_PAD = 3; // logical units drawn below the horizon so no gap shows behind the ground

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  return canvas;
}

/** Periodic profile in [0, 1]: sine waves with whole-number frequencies tile seamlessly. */
function profileFor(layer) {
  const rng = createRng(layer.seed * 9973);
  const waves = [
    { f: 2 + Math.floor(rng() * 2), amp: 0.5, phase: rng() * TAU },
    { f: 5 + Math.floor(rng() * 3), amp: 0.3, phase: rng() * TAU },
    { f: 11 + Math.floor(rng() * 4), amp: 0.2, phase: rng() * TAU },
  ];
  return (t) => {
    let sum = 0;
    for (const wave of waves) sum += wave.amp * Math.sin(TAU * wave.f * t + wave.phase);
    const base = 0.5 + 0.5 * sum; // 0..1
    if (layer.shape === 'mesa') {
      const raised = Math.min(1, Math.max(0, (base - 0.42) * 5));
      return 0.15 + 0.85 * raised;
    }
    return base;
  };
}

function paintSky(ctx, w, h, theme, rng) {
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  for (const [stop, color] of theme.sky) gradient.addColorStop(stop, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);

  const sun = theme.sun;
  if (sun) {
    const x = sun.x * w;
    const y = sun.y * h;
    const r = sun.radius * h;
    const glow = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 4);
    glow.addColorStop(0, sun.glow);
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
    ctx.fillStyle = sun.color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  // Clouds: clusters of soft ellipses; drawn again one tile to each side so they wrap.
  ctx.fillStyle = theme.cloud;
  const clouds = Math.max(4, Math.round(w / (h * 1.2)));
  for (let i = 0; i < clouds; i += 1) {
    const cx = ((i + rng() * 0.6) / clouds) * w;
    const cy = h * (0.12 + rng() * 0.4);
    const size = h * (0.1 + rng() * 0.1);
    for (const shift of [-w, 0, w]) {
      for (let blob = 0; blob < 5; blob += 1) {
        const bx = cx + shift + (blob - 2) * size * 0.7 + (rng() - 0.5) * size * 0.3;
        const by = cy + (rng() - 0.5) * size * 0.25;
        ctx.beginPath();
        ctx.ellipse(bx, by, size * (0.55 + rng() * 0.3), size * (0.28 + rng() * 0.12), 0, 0, TAU);
        ctx.fill();
      }
    }
  }
}

function paintHills(ctx, w, h, layer, rng) {
  const profile = profileFor(layer);
  const lo = layer.min * h;
  const hi = layer.max * h;
  ctx.fillStyle = layer.color;
  ctx.beginPath();
  ctx.moveTo(0, h);
  const step = Math.max(2, Math.round(w / 600));
  for (let x = 0; x <= w; x += step) {
    const t = x / w;
    ctx.lineTo(x, h - (lo + (hi - lo) * profile(t)));
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  if (layer.treeline) {
    // Pine silhouettes along the ridge. Drawn at both seams so the tile still wraps.
    const trees = Math.round(w / (h * 0.16));
    const treeRng = createRng(layer.seed * 31 + 7);
    for (let i = 0; i < trees; i += 1) {
      const x = (i / trees) * w + treeRng() * (w / trees);
      const ridge = h - (lo + (hi - lo) * profile(x / w));
      const treeH = h * (0.07 + treeRng() * 0.06);
      const half = treeH * 0.28;
      for (const shift of [-w, 0, w]) {
        ctx.beginPath();
        ctx.moveTo(x + shift, ridge - treeH);
        ctx.lineTo(x + shift + half, ridge + 2);
        ctx.lineTo(x + shift - half, ridge + 2);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  void rng;
}

export class Background {
  #theme;
  #key = '';
  #sky = null;
  #hills = [];
  #tile = 0;
  #height = 0;

  constructor(theme) {
    this.#theme = theme;
  }

  /** Rebuilds the textures if the screen size changed. horizonY is the horizon in logical units. */
  update(viewport, horizonY) {
    const tile = Math.ceil(Math.max(viewport.width * 1.5, 900));
    const height = horizonY + SKY_HEIGHT_PAD;
    const key = `${tile}|${height}|${viewport.scale.toFixed(3)}`;
    if (key === this.#key) return;
    this.#key = key;
    this.#tile = tile;
    this.#height = height;

    const pxW = Math.round(tile * viewport.scale);
    const pxH = Math.round(height * viewport.scale);

    const skyCanvas = makeCanvas(pxW, pxH);
    paintSky(skyCanvas.getContext('2d'), pxW, pxH, this.#theme, createRng(42));
    this.#sky = skyCanvas;

    this.#hills = this.#theme.hills.map((layer) => {
      const canvas = makeCanvas(pxW, pxH);
      // Hill heights are fractions of the sky, so they stay proportioned on any screen.
      paintHills(canvas.getContext('2d'), pxW, pxH, layer, createRng(layer.seed));
      return { canvas, speed: layer.speed };
    });
  }

  /**
   * Draws the sky and hills above the horizon.
   * offsets: { sky, hills: number[] } scroll positions in tiles (any real number).
   */
  draw(ctx, offsets) {
    this.#blit(ctx, this.#sky, offsets.sky);
    this.#hills.forEach((layer, i) => this.#blit(ctx, layer.canvas, offsets.hills[i] ?? 0));
  }

  #blit(ctx, canvas, offset) {
    const x = -mod(offset, 1) * this.#tile;
    ctx.drawImage(canvas, x, 0, this.#tile, this.#height);
    ctx.drawImage(canvas, x + this.#tile, 0, this.#tile, this.#height);
  }

  get hillSpeeds() {
    return this.#theme.hills.map((layer) => layer.speed);
  }

  get skySpeed() {
    return this.#theme.skySpeed;
  }
}
