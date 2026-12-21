// Canvas scaling.
//
// The canvas fills the window. The game draws in "logical" units with a fixed height
// (designHeight, default 360) and a width that follows the screen's aspect ratio, so the same
// code works on a 16:9 phone and a 20:9 phone; only the amount of side space differs.
// The backing store is scaled by the device pixel ratio (capped) so lines stay crisp.

export class Viewport {
  /** Logical size of the drawing area. */
  width = 640;
  height = 360;
  /** Canvas pixels per logical unit. */
  scale = 1;
  dpr = 1;
  /** Canvas size in CSS pixels. */
  cssWidth = 1;
  cssHeight = 1;
  /** Notch / home-indicator insets converted to logical units. */
  safe = { top: 0, right: 0, bottom: 0, left: 0 };

  #canvas;
  #designHeight;
  #maxDpr;
  #probe;

  constructor(canvas, { designHeight = 360, maxDpr = 2 } = {}) {
    this.#canvas = canvas;
    this.#designHeight = designHeight;
    this.#maxDpr = maxDpr;

    // Hidden element whose padding resolves the CSS safe-area insets so we can read them in JS.
    this.#probe = document.createElement('div');
    this.#probe.style.cssText =
      'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
      'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
    document.body.append(this.#probe);

    this.resize();
  }

  /** Caps the canvas resolution (device pixels per CSS pixel). Lower = faster, softer image. */
  setMaxDpr(value) {
    this.#maxDpr = Math.max(0.5, value);
    return this.resize();
  }

  get maxDpr() {
    return this.#maxDpr;
  }

  /** Re-measure the window. Call on resize/orientation changes. Returns true if anything changed. */
  resize() {
    const canvas = this.#canvas;
    const cssWidth = Math.max(1, canvas.clientWidth || window.innerWidth);
    const cssHeight = Math.max(1, canvas.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, this.#maxDpr);
    const pixelWidth = Math.max(1, Math.round(cssWidth * dpr));
    const pixelHeight = Math.max(1, Math.round(cssHeight * dpr));

    const changed = canvas.width !== pixelWidth || canvas.height !== pixelHeight;
    if (changed) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    this.dpr = dpr;
    this.scale = pixelHeight / this.#designHeight;
    this.width = pixelWidth / this.scale;
    this.height = this.#designHeight;

    const style = getComputedStyle(this.#probe);
    const toLogical = (value) => ((parseFloat(value) || 0) * this.#designHeight) / cssHeight;
    this.safe = {
      top: toLogical(style.paddingTop),
      right: toLogical(style.paddingRight),
      bottom: toLogical(style.paddingBottom),
      left: toLogical(style.paddingLeft),
    };
    return changed;
  }

  /** Sets the context transform so drawing uses logical units. Call at the start of every frame. */
  apply(ctx) {
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
  }

  /** Converts window (client) coordinates to logical coordinates. */
  toLogical(clientX, clientY) {
    const rect = this.#canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) * this.width) / this.cssWidth,
      y: ((clientY - rect.top) * this.height) / this.cssHeight,
    };
  }
}
