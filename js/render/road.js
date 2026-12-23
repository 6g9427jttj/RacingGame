// Pseudo-3D road renderer (OutRun style).
//
// Camera model: the camera floats `cameraHeight` above the road, a little behind the car. A point in
// camera space (x right, y up, z forward) lands on the screen at
//
//     scale = cameraDepth / z
//     screenX = centerX + scale * x * unit
//     screenY = horizonY - scale * y * unit
//
// `unit` is the number of screen units between the horizon and the bottom edge, which makes the
// projection isotropic (one world unit is the same length horizontally and vertically). The camera
// depth comes from the field of view, and the car sits at z = cameraHeight * cameraDepth, which is
// exactly where the flat road meets the bottom edge of the screen.
//
// Drawing is done in two passes to keep it cheap on phones:
//   1. Project every segment near-to-far, cull what is behind the camera, back-facing or hidden
//      behind a hill crest, and clip the bottom edge of partly hidden segments.
//   2. Draw in batched layers (all dark stripes in one path, all light stripes in another, ...) so
//      the whole road costs about seven fills instead of five fills per segment. Sprites follow,
//      far to near, clipped at the hill crest.
//
// Turning the view (`yaw`) pivots around the player's car, like a camera that swings round behind it:
// the road at the car stays where it is and things move more the farther away they are, up to
// cameraDepth * unit * tan(yaw) for the backdrop. It is a shear of the scene (x minus distance past
// the car times tan(yaw)), so straight lines stay straight.
//
// Moving things (other vehicles) are placed with the same projection and drawn between the sprites,
// far to near. Each is `{ z, x, length, draw(ctx, project, distance) }`: z = distance along the
// track of its rear, x = sideways position in road half-widths. `project(along, across, up)` gives
// the screen point that is `along` units ahead of its rear, `across` units right of its centre line
// and `up` units above the road. Those nearer than the player's car are held back for drawNear(),
// which is called after the car has been drawn.

import { clamp, mod } from '../core/math.js';
import { findSegment, heightAt } from '../game/track.js';
import { hexToRgb } from './themes.js';

export function cameraDepthFor(fovDegrees) {
  return 1 / Math.tan((fovDegrees * Math.PI) / 360);
}

/**
 * Screen layout for a viewport. Pure, so it can be unit-tested.
 * horizon is the horizon's height as a fraction of the screen (0.46 = just above the middle).
 */
export function makeView(viewport, { cameraHeight = 1000, fov = 60, horizon = 0.46 } = {}) {
  const cy = viewport.height * horizon;
  const cameraDepth = cameraDepthFor(fov);
  return {
    cx: viewport.width / 2,
    cy,
    unit: viewport.height - cy,
    cameraDepth,
    cameraHeight,
    playerZ: cameraHeight * cameraDepth,
  };
}

/** Projects a camera-space point. Allocates, so it is meant for tests and tools, not the hot path. */
export function projectPoint(camX, camY, camZ, view) {
  const scale = view.cameraDepth / camZ;
  return {
    scale,
    x: view.cx + scale * camX * view.unit,
    y: view.cy - scale * camY * view.unit,
  };
}

const NEAR_PLANE = 400; // moving things are cut off this close to the camera

const farthestFirst = (a, b) => b.distance - a.distance;

const HAZE_UP = 34; // logical units of haze above its centre line
const HAZE_DOWN = 44; // ... and below it

function quad(ctx, xb, yb, wb, xf, yf, wf) {
  ctx.moveTo(xb - wb, yb);
  ctx.lineTo(xb + wb, yb);
  ctx.lineTo(xf + wf, yf);
  ctx.lineTo(xf - wf, yf);
  ctx.closePath();
}

export class RoadRenderer {
  constructor({ drawDistance = 240, cameraHeight = 1000, fov = 60, horizon = 0.46 } = {}) {
    this.cameraHeight = cameraHeight;
    this.fov = fov;
    this.horizon = horizon;
    this.stats = { segments: 0, sprites: 0, ms: 0 };
    this.view = null;
    this.#hazeKey = '';
    this.#hazeGradient = null;
    this.setDrawDistance(drawDistance);
  }

  #capacity = 0;
  #hazeKey;
  #hazeGradient;
  // Per-segment scratch data (allocated once, reused every frame).
  #xN; #yN; #wN; #sN; // near edge: centre x, y, half width, scale
  #xF; #yF; #wF; // far edge
  #xB; #yB; #wB; // near edge after clipping against hills
  #clip; // lowest visible screen y when this segment is reached
  #cxN; #cdx; // the road centre's sideways position at the near edge and how far it moves across the segment
  #near = []; // moving things nearer than the player's car
  #scene = null; // the camera of the last frame, for moving things
  #visible;
  #segments;

  setDrawDistance(count) {
    this.drawDistance = Math.max(10, Math.floor(count));
    if (this.drawDistance <= this.#capacity) return;
    const n = this.drawDistance;
    this.#capacity = n;
    this.#xN = new Float64Array(n);
    this.#yN = new Float64Array(n);
    this.#wN = new Float64Array(n);
    this.#sN = new Float64Array(n);
    this.#xF = new Float64Array(n);
    this.#yF = new Float64Array(n);
    this.#wF = new Float64Array(n);
    this.#xB = new Float64Array(n);
    this.#yB = new Float64Array(n);
    this.#wB = new Float64Array(n);
    this.#clip = new Float64Array(n);
    this.#cxN = new Float64Array(n);
    this.#cdx = new Float64Array(n);
    this.#visible = new Uint8Array(n);
    this.#segments = new Array(n).fill(null);
  }

  get cameraDepth() {
    return cameraDepthFor(this.fov);
  }

  get playerZ() {
    return this.cameraHeight * this.cameraDepth;
  }

  /**
   * Draws the whole scene.
   *   position  distance along the track of the camera's base (the car is playerZ ahead of it)
   *   x         lateral position, -1 .. 1 = left .. right road edge
   *   yaw       camera heading relative to the road, radians (positive = looking right of the road);
   *             the view pivots around the player's car
   *   offsets   { sky, hills: [] } sideways scroll of the backdrop layers in screen units
   *   movers    moving things to draw (see the top of this file)
   */
  render(ctx, viewport, { track, position, x: playerX = 0, yaw = 0, theme, sprites = null, background, offsets, movers = [] }) {
    const t0 = performance.now();
    const view = makeView(viewport, this);
    this.view = view;
    const { cx, cy, unit, cameraDepth, playerZ: carZ } = view;
    const turn = Math.tan(yaw); // sideways shift per unit of distance past the car
    const W = viewport.width;
    const H = viewport.height;

    background.update(viewport, cy);
    background.draw(ctx, offsets);

    // ---- pass 1: project ------------------------------------------------------------------
    const segments = track.segments;
    const count = segments.length;
    const len = track.segmentLength;
    const half = track.roadWidth / 2;
    const depth = Math.min(this.drawDistance, count - 1);

    const pos = mod(position, track.length);
    const base = findSegment(track, pos);
    const baseIndex = base.index;
    const basePercent = (pos - base.z) / len;
    const camY = heightAt(track, pos + view.playerZ) + view.cameraHeight;
    const camX = playerX * half;

    let curveX = 0;
    let curveDx = -(base.curve * basePercent);
    let maxY = H;
    let visibleCount = 0;

    for (let n = 0; n < depth; n += 1) {
      const seg = segments[(baseIndex + n) % count];
      const looped = seg.index < baseIndex;
      const zN = seg.z + (looped ? track.length : 0) - pos;
      const zF = zN + len;

      this.#segments[n] = seg;
      this.#clip[n] = maxY;
      this.#visible[n] = 0;
      this.#sN[n] = 0;

      const xNear = curveX;
      const xFar = curveX + curveDx;
      curveX = xFar;
      curveDx += seg.curve;
      this.#cxN[n] = xNear;
      this.#cdx[n] = xFar - xNear;

      if (zN <= cameraDepth) continue; // behind the camera

      const sN = cameraDepth / zN;
      const sF = cameraDepth / zF;
      const yN = cy - sN * (seg.y1 - camY) * unit;
      const yF = cy - sF * (seg.y2 - camY) * unit;
      const xN = cx + sN * (xNear - camX - (zN - carZ) * turn) * unit;
      const wN = sN * half * unit;

      this.#sN[n] = sN;
      this.#xN[n] = xN;
      this.#yN[n] = yN;
      this.#wN[n] = wN;

      if (yF >= yN || yF >= maxY) continue; // back face, or hidden behind a nearer crest

      const xF = cx + sF * (xFar - camX - (zF - carZ) * turn) * unit;
      const wF = sF * half * unit;

      // Clip the near edge to the lowest visible line. Edges are straight on screen, so x and the
      // half width can be interpolated linearly along y.
      let yB = yN;
      let xB = xN;
      let wB = wN;
      if (yN > maxY) {
        const t = (yN - maxY) / (yN - yF);
        yB = maxY;
        xB = xN + (xF - xN) * t;
        wB = wN + (wF - wN) * t;
      }

      this.#xF[n] = xF;
      this.#yF[n] = yF;
      this.#wF[n] = wF;
      this.#xB[n] = xB;
      this.#yB[n] = yB;
      this.#wB[n] = wB;
      this.#visible[n] = 1;
      visibleCount += 1;
      maxY = yF;
    }

    // ---- pass 2: draw the ground and road in batched layers --------------------------------
    const { grass, road, rumble, lane } = theme;
    const lanes = track.lanes;
    const rumbleFactor = 1 + 1 / Math.max(6, 2 * lanes);
    const laneFactor = 1 / 32;
    const visible = this.#visible;
    const xB = this.#xB;
    const yB = this.#yB;
    const wB = this.#wB;
    const xF = this.#xF;
    const yF = this.#yF;
    const wF = this.#wF;
    const segs = this.#segments;

    // The ground starts at the horizon, or higher up when the road climbs past it. (Filling only
    // below the horizon left the light stripes see-through on hills.)
    const groundTop = Math.min(cy, maxY) - 1;
    ctx.fillStyle = grass.light;
    ctx.fillRect(0, groundTop, W, H - groundTop);

    ctx.fillStyle = grass.dark;
    ctx.beginPath();
    for (let n = 0; n < depth; n += 1) {
      // Stripes thinner than half a unit would only alias into shimmer, so the far ground stays plain.
      if (visible[n] && segs[n].dark && yB[n] - yF[n] > 0.5) ctx.rect(0, yF[n], W, yB[n] - yF[n]);
    }
    ctx.fill();

    ctx.fillStyle = rumble.dark;
    ctx.beginPath();
    for (let n = 0; n < depth; n += 1) {
      if (visible[n]) quad(ctx, xB[n], yB[n], wB[n] * rumbleFactor, xF[n], yF[n], wF[n] * rumbleFactor);
    }
    ctx.fill();

    ctx.fillStyle = rumble.light;
    ctx.beginPath();
    for (let n = 0; n < depth; n += 1) {
      if (visible[n] && !segs[n].dark) {
        quad(ctx, xB[n], yB[n], wB[n] * rumbleFactor, xF[n], yF[n], wF[n] * rumbleFactor);
      }
    }
    ctx.fill();

    ctx.fillStyle = road.dark;
    ctx.beginPath();
    for (let n = 0; n < depth; n += 1) {
      if (visible[n]) quad(ctx, xB[n], yB[n], wB[n], xF[n], yF[n], wF[n]);
    }
    ctx.fill();

    ctx.fillStyle = road.light;
    ctx.beginPath();
    for (let n = 0; n < depth; n += 1) {
      if (visible[n] && !segs[n].dark) quad(ctx, xB[n], yB[n], wB[n], xF[n], yF[n], wF[n]);
    }
    ctx.fill();

    if (lanes > 1) {
      ctx.fillStyle = lane;
      ctx.beginPath();
      for (let n = 0; n < depth; n += 1) {
        if (!visible[n] || segs[n].dark) continue;
        for (let i = 1; i < lanes; i += 1) {
          const f = -1 + (2 * i) / lanes; // lane line position across the road, -1 .. 1
          quad(
            ctx,
            xB[n] + wB[n] * f,
            yB[n],
            wB[n] * laneFactor,
            xF[n] + wF[n] * f,
            yF[n],
            wF[n] * laneFactor,
          );
        }
      }
      ctx.fill();
    }

    // ---- atmosphere: a soft band of haze hides where the road ends ---------------------------
    // It sits on the horizon, or higher up when the road climbs past it. When the road dips away
    // over a crest it stays on the horizon instead of cutting across the foreground.
    const hazeY = Math.min(cy + 8, Math.max(cy - 40, maxY));
    ctx.save();
    ctx.translate(0, hazeY);
    ctx.fillStyle = this.#haze(ctx, theme.haze);
    ctx.fillRect(0, -HAZE_UP, W, HAZE_UP + HAZE_DOWN);
    ctx.restore();

    // ---- moving things: sort them into the distance ----------------------------------------
    this.#scene = {
      cx,
      carZ,
      turn,
      cy,
      unit,
      cameraDepth,
      camX,
      camY,
      half,
      len,
      depth,
      shift: basePercent * len, // how far the camera is into its first segment
      width: W,
      height: H,
    };
    this.#near.length = 0;
    const far = [];
    for (const mover of movers) {
      const distance = mover.z - position;
      if (distance + mover.length <= NEAR_PLANE || distance >= (depth - 1) * len) continue;
      const segment = clamp(Math.floor((Math.max(distance, NEAR_PLANE) + basePercent * len) / len), 0, depth - 1);
      (distance < view.playerZ ? this.#near : far).push({ mover, distance, segment });
    }
    far.sort(farthestFirst);
    this.#near.sort(farthestFirst);

    // ---- sprites and moving things, far to near, hidden parts clipped at the hill crest ------
    // The farthest third fades out, so trees dissolve into the haze instead of popping in.
    let drawn = 0;
    let next = 0;
    const clip = this.#clip;
    const sN = this.#sN;
    const fadeFrom = depth * 0.65;
    for (let n = depth - 1; n >= 0; n -= 1) {
      // Vehicles standing in this segment are farther away than the scenery at its near edge.
      while (next < far.length && far[next].segment >= n) this.#drawMover(ctx, far[next++]);
      const scale = sN[n];
      if (!sprites || scale === 0) continue;
      const list = segs[n].sprites;
      if (list.length === 0) continue;
      ctx.globalAlpha = n > fadeFrom ? (depth - n) / (depth - fadeFrom) : 1;
      for (let i = 0; i < list.length; i += 1) {
        const item = list[i];
        const art = sprites[item.sprite];
        if (!art) continue;
        const destW = scale * art.width * item.scale * unit;
        if (destW < 0.6 || destW > W * 4) continue;
        const destH = destW * art.aspect;
        const destX = this.#xN[n] + scale * item.offset * half * unit - destW / 2;
        const destY = this.#yN[n] - destH;
        if (destX >= W || destX + destW <= 0) continue;
        const hidden = Math.max(0, destY + destH - clip[n]);
        if (hidden >= destH) continue;
        const image = art.image;
        const keep = 1 - hidden / destH;
        ctx.drawImage(image, 0, 0, image.width, image.height * keep, destX, destY, destW, destH - hidden);
        drawn += 1;
      }
    }
    ctx.globalAlpha = 1;

    this.stats.segments = visibleCount;
    this.stats.sprites = drawn;
    this.stats.ms = performance.now() - t0;
  }

  /** Draws the moving things that are nearer than the player's car; call after drawing the car. */
  drawNear(ctx) {
    for (const item of this.#near) this.#drawMover(ctx, item);
  }

  #drawMover(ctx, { mover, distance, segment }) {
    const { cx, carZ, turn, cy, unit, cameraDepth, camX, camY, half, len, depth, shift, width, height } = this.#scene;
    const lateral = mover.x * half - camX;
    const project = (along, across, up) => {
      const d = Math.max(NEAR_PLANE, distance + along);
      const t = (d + shift) / len;
      const n = clamp(Math.floor(t), 0, depth - 1);
      const f = t - n;
      const { y1, y2 } = this.#segments[n];
      const s = (cameraDepth / d) * unit;
      return {
        x: cx + s * (this.#cxN[n] + this.#cdx[n] * f + lateral + across - (d - carZ) * turn),
        y: cy - s * (y1 + (y2 - y1) * f + up - camY),
      };
    };

    const clipY = this.#clip[segment];
    const fadeFrom = depth * 0.65;
    ctx.save();
    if (clipY < height) {
      // a crest hides the lower part
      ctx.beginPath();
      ctx.rect(0, 0, width, clipY);
      ctx.clip();
    }
    ctx.globalAlpha = segment > fadeFrom ? (depth - segment) / (depth - fadeFrom) : 1;
    mover.draw(ctx, project, distance);
    ctx.restore();
  }

  #haze(ctx, color) {
    if (color === this.#hazeKey) return this.#hazeGradient;
    const [r, g, b] = hexToRgb(color);
    const gradient = ctx.createLinearGradient(0, -HAZE_UP, 0, HAZE_DOWN);
    gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
    gradient.addColorStop(HAZE_UP / (HAZE_UP + HAZE_DOWN), `rgba(${r}, ${g}, ${b}, 0.88)`);
    gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    this.#hazeKey = color;
    this.#hazeGradient = gradient;
    return gradient;
  }
}
