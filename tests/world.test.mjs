import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { buildTrack, headingAt } from '../js/game/track.js';
import { World } from '../js/game/world.js';
import { getTheme } from '../js/render/themes.js';
import { RoadRenderer, makeView } from '../js/render/road.js';

const viewport = { width: 780, height: 360 };
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} is not within ${eps} of ${b}`);

/** A World without the canvas parts (sprites, backdrop), recording what the road renderer is given. */
function fakeWorld(definition) {
  const track = typeof definition.segments === 'object' ? definition : buildTrack(definition);
  const world = Object.create(World.prototype);
  world.track = track;
  world.theme = getTheme(track.theme);
  world.renderer = new RoadRenderer();
  world.offsets = { sky: 0, hills: world.theme.hills.map(() => 0) };
  world.lastCall = null;
  world.renderer.render = (ctx, vp, options) => {
    world.lastCall = options;
  };
  return world;
}

const offsetsAt = (world, ...args) => {
  world.render(null, viewport, ...args);
  return { sky: world.offsets.sky, hills: [...world.offsets.hills] };
};

const bendy = { sections: [{ hold: 40 }, { enter: 10, hold: 80, leave: 10, curve: 4 }, { hold: 40 }], closeLoop: false };
const desert = () => buildTrack(JSON.parse(readFileSync(new URL('../tracks/desert.json', import.meta.url), 'utf8')));

test('on a straight road with the camera straight, the backdrop does not move', () => {
  const world = fakeWorld({ sections: [{ hold: 500 }] });
  for (const position of [0, 5000, 50000]) {
    const o = offsetsAt(world, position);
    assert.equal(o.sky, 0);
    assert.deepEqual(o.hills, [0, 0]);
  }
});

test('the backdrop depends only on where the camera is and where it looks, not on what was drawn before', () => {
  const world = fakeWorld(desert());
  const first = offsetsAt(world, 40000, 0.2, 0.05);
  offsetsAt(world, 90000, -0.5, -0.2); // draw something else in between
  offsetsAt(world, 100, 0, 0);
  const again = offsetsAt(world, 40000, 0.2, 0.05);
  assert.deepEqual(again, first);
});

test('a bend in the road moves the layers by their own fraction: far layers follow the road more slowly', () => {
  const world = fakeWorld(bendy);
  const o = offsetsAt(world, 100 * 200); // well inside the bend
  assert.ok(o.sky > 0, 'a right bend moves the backdrop to the left, which is a positive offset');
  const { hills, skyParallax } = world.theme;
  const reference = o.hills[0] / hills[0].parallax; // offset of something at "100%"
  near(o.hills[1], reference * hills[1].parallax, 1e-6);
  near(o.sky, reference * skyParallax, 1e-6);
  assert.ok(o.sky < o.hills[0] && o.hills[0] < o.hills[1], 'sky slowest, nearest hills fastest');
  assert.ok(o.hills[1] > 0);

  const lefty = fakeWorld({ sections: [{ hold: 40 }, { enter: 10, hold: 80, leave: 10, curve: -4 }], closeLoop: false });
  const l = offsetsAt(lefty, 100 * 200);
  assert.ok(l.sky < 0 && l.hills[0] < 0 && l.hills[1] < 0, 'a left bend moves the backdrop the other way');
});

test('the backdrop follows the camera, not the car ahead: it does not move before the camera reaches the bend', () => {
  const world = fakeWorld(bendy);
  const bendStart = 40 * 200;
  // the camera is still on the straight, so even though the car (about 9 segments ahead) is in the bend, nothing moves
  assert.equal(offsetsAt(world, bendStart - 100).hills[1], 0);
  assert.ok(offsetsAt(world, bendStart + 30 * 200).hills[1] > 0);
});

test('the offset is exactly the camera heading times the layer fraction', () => {
  const track = desert();
  const world = fakeWorld(track);
  const view = makeView(viewport);
  const pixelsPerRadian = view.cameraDepth * view.unit;
  for (const position of [3000, 61234, 150000]) {
    const o = offsetsAt(world, position);
    const heading = headingAt(track, position);
    near(o.sky, heading * world.theme.skyParallax * pixelsPerRadian, 1e-6);
    near(o.hills[0], heading * world.theme.hills[0].parallax * pixelsPerRadian, 1e-6);
  }
});

test('turning the camera pans every layer by the same amount, which is also how far the road moves', () => {
  const world = fakeWorld(bendy);
  const view = makeView(viewport);
  const position = 60 * 200;
  const base = offsetsAt(world, position, 0, 0);
  for (const yaw of [0.1, -0.2]) {
    const o = offsetsAt(world, position, 0, yaw);
    const pan = Math.tan(yaw) * view.cameraDepth * view.unit;
    near(o.sky - base.sky, pan);
    near(o.hills[0] - base.hills[0], pan);
    near(o.hills[1] - base.hills[1], pan);
    // the road renderer shifts by exactly the opposite of what the layers shift: same direction on screen
    assert.equal(world.lastCall.yaw, yaw);
  }
});

test('the background strength setting scales the road-driven movement but never the camera pan', () => {
  const world = fakeWorld(bendy);
  const position = 70 * 200;
  const off = offsetsAt(world, position, 0, 0, 0);
  assert.deepEqual(off, { sky: 0, hills: [0, 0] });
  const half = offsetsAt(world, position, 0, 0, 0.5);
  const full = offsetsAt(world, position, 0, 0, 1);
  near(half.hills[1], full.hills[1] / 2);
  const panned = offsetsAt(world, position, 0, 0.1, 0);
  assert.ok(panned.sky > 0 && panned.hills[0] === panned.sky, 'the pan is kept with the background frozen');
});

test('the backdrop is continuous across the lap seam', () => {
  const track = desert();
  const world = fakeWorld(track);
  const before = offsetsAt(world, track.length - 5);
  const after = offsetsAt(world, track.length + 5);
  assert.ok(Math.abs(after.hills[1] - before.hills[1]) < 8, `jump of ${after.hills[1] - before.hills[1]} px over 10 units`);
});
