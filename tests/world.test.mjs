import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { buildTrack, headingAt } from '../js/game/track.js';
import { World } from '../js/game/world.js';
import { ChaseCamera } from '../js/game/camera.js';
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

test('a bend in the road turns the backdrop, spread slightly by layer', () => {
  const world = fakeWorld(bendy);
  const o = offsetsAt(world, 100 * 200); // well inside the bend
  assert.ok(o.sky > 0, 'a right bend moves the backdrop to the left, which is a positive offset');
  const { hills, skyParallax } = world.theme;
  const reference = o.hills[0] / hills[0].parallax; // offset of something exactly at the view's rate
  near(o.hills[1], reference * hills[1].parallax, 1e-6);
  near(o.sky, reference * skyParallax, 1e-6);
  assert.ok(o.sky < o.hills[0] && o.hills[0] < o.hills[1], 'sky slowest, nearest hills fastest');

  const lefty = fakeWorld({ sections: [{ hold: 40 }, { enter: 10, hold: 80, leave: 10, curve: -4 }], closeLoop: false });
  const l = offsetsAt(lefty, 100 * 200);
  assert.ok(l.sky < 0 && l.hills[0] < 0 && l.hills[1] < 0, 'a left bend moves the backdrop the other way');
});

test('the backdrop turns when the car reaches the bend, not before', () => {
  const world = fakeWorld(bendy);
  const { playerZ } = makeView(viewport);
  const bendStart = 40 * 200;
  assert.equal(offsetsAt(world, bendStart - playerZ - 100).hills[1], 0, 'the car is still on the straight');
  assert.ok(offsetsAt(world, bendStart - playerZ + 30 * 200).hills[1] > 0);
});

test('the offset is the road heading at the car times the view share and the layer factor', () => {
  const track = desert();
  const world = fakeWorld(track);
  const view = makeView(viewport);
  const pixelsPerRadian = view.cameraDepth * view.unit;
  for (const position of [3000, 61234, 150000]) {
    const o = offsetsAt(world, position, 0, 0, 0.4);
    const heading = headingAt(track, position + view.playerZ) * 0.4;
    near(o.sky, heading * world.theme.skyParallax * pixelsPerRadian, 1e-6);
    near(o.hills[0], heading * world.theme.hills[0].parallax * pixelsPerRadian, 1e-6);
  }
});

test('driving straight while the road bends one way and back leaves the backdrop standing still', () => {
  const track = buildTrack({
    sections: [{ hold: 40 }, { enter: 15, hold: 10, leave: 15, curve: 2 }, { enter: 15, hold: 10, leave: 15, curve: -2 }, { hold: 60 }],
    closeLoop: false,
  });
  const world = fakeWorld(track);
  const view = makeView(viewport);
  const camera = new ChaseCamera();
  const worldHeading = 0; // the car never turns
  const dt = 1 / 60;
  let most = 0;
  let turned = 0;
  for (let z = 20 * 200; z < 140 * 200; z += 12000 * dt) {
    const road = headingAt(track, z);
    camera.update(dt, 0, worldHeading - road, road);
    const o = offsetsAt(world, z - view.playerZ, 0, camera.yaw, camera.follow);
    most = Math.max(most, Math.abs(o.hills[0]), Math.abs(o.hills[1]), Math.abs(o.sky));
    turned = Math.max(turned, Math.abs(road));
  }
  assert.ok(turned > 0.2, `the road did turn (${turned.toFixed(2)} rad)`);
  assert.ok(most < 8, `the backdrop moved ${most.toFixed(1)} px`);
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

test('how much the view follows the car scales the road-driven movement', () => {
  const world = fakeWorld(bendy);
  const position = 70 * 200;
  assert.deepEqual(offsetsAt(world, position, 0, 0, 0), { sky: 0, hills: [0, 0] });
  const half = offsetsAt(world, position, 0, 0, 0.2);
  const full = offsetsAt(world, position, 0, 0, 0.4);
  near(half.hills[1], full.hills[1] / 2);
});

test('the backdrop is continuous across the lap seam', () => {
  const track = desert();
  const world = fakeWorld(track);
  const before = offsetsAt(world, track.length - 5);
  const after = offsetsAt(world, track.length + 5);
  assert.ok(Math.abs(after.hills[1] - before.hills[1]) < 8, `jump of ${after.hills[1] - before.hills[1]} px over 10 units`);
});
