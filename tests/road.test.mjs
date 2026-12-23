import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildTrack } from '../js/game/track.js';
import { getTheme } from '../js/render/themes.js';
import { RoadRenderer, cameraDepthFor, makeView, projectPoint } from '../js/render/road.js';

const viewport = { width: 780, height: 360 };
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} is not within ${eps} of ${b}`);

test('camera depth follows the field of view', () => {
  near(cameraDepthFor(90), 1);
  near(cameraDepthFor(60), 1 / Math.tan(Math.PI / 6));
  assert.ok(cameraDepthFor(40) > cameraDepthFor(70), 'a narrower view zooms in');
});

test('the road under the car lands on the bottom edge, centred', () => {
  const view = makeView(viewport, { cameraHeight: 1000, fov: 60, horizon: 0.46 });
  const p = projectPoint(0, -view.cameraHeight, view.playerZ, view);
  near(p.x, viewport.width / 2);
  near(p.y, viewport.height);
  near(p.scale, 1 / view.cameraHeight);
});

test('points far away converge on the horizon at the screen centre', () => {
  const view = makeView(viewport);
  const p = projectPoint(1500, -view.cameraHeight, 1e9, view);
  near(p.x, viewport.width / 2, 1e-3);
  near(p.y, viewport.height * 0.46, 1e-3);
});

test('projection is isotropic: equal world distances give equal screen distances', () => {
  const view = makeView(viewport);
  const a = projectPoint(0, 0, 4000, view);
  const right = projectPoint(500, 0, 4000, view);
  const up = projectPoint(0, 500, 4000, view);
  near(right.x - a.x, a.y - up.y);
});

test('things to the right project to the right, higher things project higher', () => {
  const view = makeView(viewport);
  const a = projectPoint(0, 0, 3000, view);
  assert.ok(projectPoint(100, 0, 3000, view).x > a.x);
  assert.ok(projectPoint(0, 100, 3000, view).y < a.y);
  assert.ok(projectPoint(0, 0, 6000, view).y < a.y === (a.y > view.cy), 'farther points are nearer the horizon');
});

// ---- renderer with a recording canvas context -----------------------------------------------

function mockContext() {
  const calls = {};
  const target = { fillStyle: '', globalAlpha: 1 };
  return new Proxy(target, {
    get(object, name) {
      if (name in object) return object[name];
      if (name === '__calls') return calls;
      if (name === 'createLinearGradient') return () => ({ addColorStop() {} });
      return (...args) => {
        calls[name] = (calls[name] ?? 0) + 1;
        (calls.log ??= []).push([name, ...args]);
      };
    },
    set(object, name, value) {
      object[name] = value;
      return true;
    },
  });
}

const stubBackground = { update() {}, draw() {} };
const sprites = { bush: { image: { width: 20, height: 12 }, width: 700, aspect: 0.6 } };

function draw(definition, { position = 0, x = 0, withSprites = true } = {}) {
  const track = buildTrack(definition);
  const renderer = new RoadRenderer({ drawDistance: 200 });
  const ctx = mockContext();
  renderer.render(ctx, viewport, {
    track,
    position,
    x,
    theme: getTheme(track.theme),
    sprites: withSprites ? sprites : null,
    background: stubBackground,
    offsets: { sky: 0, hills: [0, 0] },
  });
  return { renderer, ctx, track };
}

test('a flat straight road is fully visible and drawn in a handful of fills', () => {
  const { renderer, ctx } = draw({ sections: [{ hold: 600 }], lanes: 3 });
  assert.ok(renderer.stats.segments > 150, `only ${renderer.stats.segments} segments visible`);
  // ground, dark grass, rumble x2, road x2, lanes, haze: a fixed small number, whatever the distance
  const fills = (ctx.__calls.fill ?? 0) + (ctx.__calls.fillRect ?? 0);
  assert.ok(fills <= 10, `${fills} fill calls`);
});

test('a hill crest hides the road behind it', () => {
  const road = [{ hold: 20 }, { enter: 15, hold: 0, leave: 15, hill: 30 }, { enter: 5, hold: 0, leave: 5, hill: -30 }, { hold: 300 }];
  const hilly = draw({ sections: road, closeLoop: false });
  const flat = draw({ sections: [{ hold: 400 }], closeLoop: false });
  assert.ok(hilly.renderer.stats.segments < flat.renderer.stats.segments - 40,
    `${hilly.renderer.stats.segments} visible with a crest vs ${flat.renderer.stats.segments} flat`);
});

test('scenery behind a crest is hidden but scenery in view is drawn', () => {
  const hill = [{ hold: 10 }, { enter: 10, hold: 0, leave: 10, hill: 30 }, { enter: 4, hold: 0, leave: 4, hill: -30 }, { hold: 200 }];
  const open = draw({ sections: [{ hold: 250 }], closeLoop: false, props: [{ sprite: 'bush', at: 80, offset: 1.5 }] });
  const hidden = draw({ sections: hill, closeLoop: false, props: [{ sprite: 'bush', at: 80, offset: 1.5 }] });
  const front = draw({ sections: hill, closeLoop: false, props: [{ sprite: 'bush', at: 12, offset: 1.5 }] });
  assert.equal(open.renderer.stats.sprites, 1, 'visible on flat ground');
  assert.equal(hidden.renderer.stats.sprites, 0, 'hidden behind the crest');
  assert.equal(front.renderer.stats.sprites, 1, 'in front of the crest');
});

test('sprites far away fade out and nothing is drawn past the draw distance', () => {
  const { renderer } = draw({ sections: [{ hold: 600 }], closeLoop: false, props: [{ sprite: 'bush', at: 450, offset: 1.5 }] });
  assert.equal(renderer.stats.sprites, 0);
});

test('looping: drawing near the end of the lap continues onto the start', () => {
  const track = buildTrack({ sections: [{ hold: 300 }], props: [{ sprite: 'bush', at: 10, offset: 1.5 }] });
  const renderer = new RoadRenderer({ drawDistance: 200 });
  renderer.render(mockContext(), viewport, {
    track,
    position: track.length - 40 * 200,
    theme: getTheme(track.theme),
    sprites,
    background: stubBackground,
    offsets: { sky: 0, hills: [0, 0] },
  });
  assert.equal(renderer.stats.sprites, 1, 'the bush just past the start line is drawn');
  assert.ok(renderer.stats.segments > 150);
});

test('steering moves the road the opposite way on screen', () => {
  const left = draw({ sections: [{ hold: 300 }] }, { x: -0.5 });
  const right = draw({ sections: [{ hold: 300 }] }, { x: 0.5 });
  const firstQuadX = (ctx) => ctx.__calls.log.find((entry) => entry[0] === 'moveTo' && entry[2] > 300)?.[1];
  assert.ok(firstQuadX(right.ctx) < firstQuadX(left.ctx), 'camera right of centre shows the road further left');
});

// ---- camera yaw and the ground fill -----------------------------------------------------------

function roadXs(ctx) {
  return ctx.__calls.log.filter((entry) => entry[0] === 'moveTo').map((entry) => entry[1]);
}

function drawYawed(yaw, definition = { sections: [{ hold: 300 }] }) {
  const track = buildTrack(definition);
  const renderer = new RoadRenderer({ drawDistance: 200 });
  const ctx = mockContext();
  renderer.render(ctx, viewport, {
    track, position: 0, x: 0, yaw, theme: getTheme(track.theme), sprites: null, background: stubBackground, offsets: { sky: 0, hills: [0, 0] },
  });
  return ctx;
}

test('turning the view pivots around the car: the road at the car stays put, the distance swings', () => {
  const view = makeView(viewport);
  const spots = [['car', view.playerZ], ['mid', 6000], ['far', 30000]];
  const straight = drawMovers(spots);
  straight.renderer.drawNear(mockContext());
  for (const yaw of [0.05, -0.12, 0.3]) {
    const turned = drawMovers(spots, undefined, { yaw });
    turned.renderer.drawNear(mockContext());
    const horizonShift = -view.cameraDepth * view.unit * Math.tan(yaw);
    for (const [name, distance] of spots) {
      const before = straight.log.find((m) => m.name === name).rear.x;
      const after = turned.log.find((m) => m.name === name).rear.x;
      // looking right moves things left, by more the farther they are
      near(after - before, horizonShift * (1 - view.playerZ / distance), 1e-6);
    }
  }
});

test('turning the view keeps the road under the car and bends the far end away', () => {
  const view = makeView(viewport);
  const straight = roadXs(drawYawed(0));
  const turned = roadXs(drawYawed(0.2));
  assert.equal(turned.length, straight.length);
  const shifts = turned.map((value, i) => value - straight[i]);
  const most = -view.cameraDepth * view.unit * Math.tan(0.2);
  assert.ok(shifts.every((d) => d <= 1e-6 + Math.abs(most) && d >= most - 1e-6), 'never more than the horizon moves');
  assert.ok(Math.min(...shifts) < most * 0.9, 'the far road moves nearly as much as the horizon');
});

test('the ground is filled from the horizon or from the top of the road, whichever is higher', () => {
  // Climbing a long steep hill puts the end of the road well above the horizon line. The ground colour
  // must reach up to there, or the dark stripes would be drawn over sky and the light ones left see-through.
  const hill = { sections: [{ hold: 20 }, { enter: 40, hold: 60, leave: 40, hill: 60 }, { hold: 200 }], closeLoop: false };
  const view = makeView(viewport);
  const { ctx } = draw(hill, { position: 30 * 200, withSprites: false });
  const fills = ctx.__calls.log.filter((entry) => entry[0] === 'fillRect' && entry[3] === viewport.width && entry[2] + entry[4] === viewport.height);
  assert.ok(fills.length > 0, 'a ground fill that reaches the bottom of the screen exists');
  const groundTop = fills[0][2];
  const roadTops = ctx.__calls.log.filter((e) => e[0] === 'moveTo' || e[0] === 'lineTo').map((e) => e[2]);
  assert.ok(groundTop <= Math.min(...roadTops), `ground starts at ${groundTop}, road reaches up to ${Math.min(...roadTops)}`);
  assert.ok(groundTop <= view.cy - 1 + 1e-9);

  // and on flat land it starts at the horizon
  const flat = draw({ sections: [{ hold: 600 }] }, { withSprites: false });
  const flatFill = flat.ctx.__calls.log.find((entry) => entry[0] === 'fillRect' && entry[3] === viewport.width && entry[2] + entry[4] === viewport.height);
  near(flatFill[2], view.cy - 1);
});

// ---- moving things (vehicles) ----------------------------------------------------------------

/** Renders a road with movers that record when they are drawn and where the camera puts them. */
function drawMovers(specs, definition = { sections: [{ hold: 600 }] }, camera = {}) {
  const track = buildTrack(definition);
  const renderer = new RoadRenderer({ drawDistance: 200 });
  const ctx = mockContext();
  const log = [];
  const movers = specs.map(([name, z, x = 0]) => ({
    z,
    x,
    length: 900,
    draw: (_ctx, project, distance) => log.push({ name, distance, rear: project(0, 0, 0), side: project(0, 320, 0), front: project(900, 0, 0) }),
  }));
  renderer.render(ctx, viewport, {
    track, position: 0, theme: getTheme(track.theme), sprites: null, background: stubBackground, offsets: { sky: 0, hills: [0, 0] }, movers, ...camera,
  });
  return { renderer, ctx, log };
}

test('a vehicle is placed with the same projection as the road', () => {
  const view = makeView(viewport);
  const { log } = drawMovers([['level', view.playerZ]]);
  assert.equal(log.length, 1);
  const { rear, side, front } = log[0];
  near(rear.x, view.cx, 1e-6);
  near(rear.y, viewport.height, 1e-6); // where the player's car stands
  near(side.x - view.cx, (320 * view.unit) / view.cameraHeight, 1e-6);
  assert.ok(front.y < rear.y && front.y > view.cy, 'its front is farther up the road, below the horizon');
});

test('vehicles are drawn far to near; those nearer than the car wait for drawNear', () => {
  const { renderer, log } = drawMovers([['near', 900], ['far', 9000], ['middle', 4000]]);
  assert.deepEqual(log.map((m) => m.name), ['far', 'middle']);
  renderer.drawNear(mockContext());
  assert.deepEqual(log.map((m) => m.name), ['far', 'middle', 'near']);
});

test('vehicles behind the camera or past the draw distance are left out', () => {
  const { renderer, log } = drawMovers([['gone', -600], ['beyond', 200 * 200 + 500], ['straddling', -300]]);
  renderer.drawNear(mockContext());
  assert.deepEqual(log.map((m) => m.name), ['straddling'], 'one whose front is still ahead counts');
});

test('a crest hides the lower part of a vehicle beyond it', () => {
  const hill = [{ hold: 10 }, { enter: 10, hold: 0, leave: 10, hill: 30 }, { enter: 4, hold: 0, leave: 4, hill: -30 }, { hold: 200 }];
  const { ctx, log } = drawMovers([['beyond', 50 * 200]], { sections: hill, closeLoop: false });
  assert.equal(log.length, 1);
  const clips = ctx.__calls.log.filter((entry) => entry[0] === 'rect' && entry[1] === 0 && entry[2] === 0);
  assert.equal(clips.length, 1);
  assert.ok(clips[0][4] < viewport.height, 'clipped above the bottom of the screen');
});
