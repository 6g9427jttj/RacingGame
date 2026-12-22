import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

import { buildTrack, findSegment, heightAt, TrackError } from '../js/game/track.js';
import { SPRITE_NAMES } from '../js/render/sprites.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const LEN = 200;

const flat = (extra = {}) => ({ sections: [{ hold: 100 }], ...extra });

test('segments are numbered and spaced contiguously', () => {
  const track = buildTrack({ sections: [{ hold: 10 }, { enter: 5, hold: 5, leave: 5, curve: 2 }] });
  assert.equal(track.segments.length, 25);
  assert.equal(track.length, 25 * LEN);
  track.segments.forEach((segment, i) => {
    assert.equal(segment.index, i);
    assert.equal(segment.z, i * LEN);
  });
});

test('"length" splits into roughly 25% / 50% / 25%', () => {
  const track = buildTrack({ sections: [{ length: 40, curve: 4 }], closeLoop: false });
  assert.equal(track.segments.length, 40);
  assert.equal(track.segments[8].curve < 4, true, 'still easing in');
  assert.equal(track.segments[9].curve, 4, 'fully bent after the 10 entry segments');
  assert.equal(track.segments[10].curve, 4, 'hold starts after 10 segments');
  assert.equal(track.segments[29].curve, 4, 'hold ends after 30 segments');
  assert.equal(track.segments[39].curve, 0, 'ends straight');
});

test('curve eases in, holds and eases out; positive means right', () => {
  const track = buildTrack({ sections: [{ enter: 10, hold: 10, leave: 10, curve: 3 }], closeLoop: false });
  const curves = track.segments.map((s) => s.curve);
  assert.ok(curves[0] > 0 && curves[0] < curves[4] && curves[4] < curves[9]);
  assert.equal(curves[9], 3);
  assert.deepEqual(curves.slice(10, 20), Array(10).fill(3));
  assert.ok(curves[20] < 3 && curves[28] < curves[20]);
  assert.equal(curves[29], 0);
  assert.ok(curves.every((c) => c >= 0 && c <= 3));
});

test('heights are continuous and each section ends exactly at its target', () => {
  const track = buildTrack({
    sections: [{ enter: 10, hold: 5, leave: 10, hill: 12 }, { enter: 10, hold: 0, leave: 10, hill: -7 }],
    closeLoop: false,
  });
  assert.equal(track.segments[0].y1, 0);
  for (let i = 1; i < track.segments.length; i += 1) {
    assert.equal(track.segments[i].y1, track.segments[i - 1].y2, `gap before segment ${i}`);
  }
  assert.equal(track.segments[24].y2, 12 * LEN);
  assert.ok(Math.abs(track.segments[44].y2 - 5 * LEN) < 1e-9);
});

test('a hill is smooth: the slope eases in and out instead of jumping', () => {
  const track = buildTrack({ sections: [{ enter: 20, hold: 0, leave: 20, hill: 10 }], closeLoop: false });
  const slopes = track.segments.map((s) => s.y2 - s.y1);
  assert.ok(slopes[0] < slopes[10], 'starts gently');
  assert.ok(slopes[39] < slopes[29], 'ends gently');
  assert.ok(slopes.every((slope) => slope >= 0));
});

test('closeLoop returns the lap to ground level without a jump', () => {
  const open = buildTrack({ sections: [{ enter: 10, hold: 0, leave: 10, hill: 9 }], closeLoop: false });
  const closed = buildTrack({ sections: [{ enter: 10, hold: 0, leave: 10, hill: 9 }] });
  assert.equal(open.segments.at(-1).y2, 9 * LEN);
  assert.equal(closed.segments.at(-1).y2, 0);
  assert.ok(closed.segments.length > open.segments.length);
  // slope at the return stays drivable
  const steepest = Math.max(...closed.segments.slice(open.segments.length).map((s) => Math.abs(s.y2 - s.y1)));
  assert.ok(steepest / LEN < 1, `return slope too steep (${steepest / LEN})`);
});

test('closeLoop adds nothing when the lap already ends at ground level', () => {
  const track = buildTrack({ sections: [{ hold: 10 }] });
  assert.equal(track.segments.length, 10);
});

test('light and dark stripes alternate every rumbleLength segments', () => {
  const track = buildTrack(flat({ rumbleLength: 3 }));
  const pattern = track.segments.slice(0, 12).map((s) => (s.dark ? 'D' : 'L')).join('');
  assert.equal(pattern, 'LLLDDDLLLDDD');
});

test('findSegment wraps around the loop in both directions', () => {
  const track = buildTrack({ sections: [{ hold: 50 }] });
  assert.equal(findSegment(track, 0).index, 0);
  assert.equal(findSegment(track, 199.9).index, 0);
  assert.equal(findSegment(track, 200).index, 1);
  assert.equal(findSegment(track, track.length).index, 0);
  assert.equal(findSegment(track, track.length + 450).index, 2);
  assert.equal(findSegment(track, -1).index, 49);
});

test('heightAt interpolates inside a segment', () => {
  const track = buildTrack({ sections: [{ enter: 10, hold: 0, leave: 10, hill: 4 }], closeLoop: false });
  const segment = track.segments[5];
  const mid = heightAt(track, segment.z + LEN / 2);
  assert.ok(Math.abs(mid - (segment.y1 + segment.y2) / 2) < 1e-9);
  assert.equal(heightAt(track, 0), 0);
});

// ---- scenery --------------------------------------------------------------------------------

const sceneryTrack = (seed) =>
  buildTrack({
    seed,
    sections: [{ hold: 400 }],
    scenery: [{ sprite: 'pine', every: 4, side: 'both', offset: 1.5, spread: 3, chance: 0.8, scaleMin: 0.8, scaleMax: 1.4 }],
  });

test('scenery is deterministic for a seed and differs between seeds', () => {
  const a = sceneryTrack(5).segments.map((s) => s.sprites);
  const b = sceneryTrack(5).segments.map((s) => s.sprites);
  const c = sceneryTrack(6).segments.map((s) => s.sprites);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test('scenery respects side, offset range, scale range and chance', () => {
  const track = sceneryTrack(5);
  const all = track.segments.flatMap((s) => s.sprites);
  assert.ok(all.length > 100, 'plenty of trees');
  assert.ok(all.length < 200, 'chance < 1 thins them out');
  for (const item of all) {
    assert.equal(item.sprite, 'pine');
    assert.ok(Math.abs(item.offset) >= 1.5 && Math.abs(item.offset) <= 4.5);
    assert.ok(item.scale >= 0.8 && item.scale <= 1.4);
  }
  assert.ok(all.some((i) => i.offset < 0) && all.some((i) => i.offset > 0));
});

test('a left-only rule never places anything on the right', () => {
  const track = buildTrack({ sections: [{ hold: 100 }], scenery: [{ sprite: 'bush', every: 2, side: 'left' }] });
  const offsets = track.segments.flatMap((s) => s.sprites.map((i) => i.offset));
  assert.ok(offsets.length > 0 && offsets.every((o) => o < 0));
});

test('props are placed on the segment and offset given', () => {
  const track = buildTrack(flat({ props: [{ sprite: 'billboard', at: 20, offset: -2.1, scale: 1.2 }] }));
  assert.deepEqual(track.segments[20].sprites, [{ sprite: 'billboard', offset: -2.1, scale: 1.2 }]);
});

test('auto signs warn before a hard bend, on the outside of the bend', () => {
  const track = buildTrack({
    sections: [{ hold: 60 }, { enter: 10, hold: 10, leave: 10, curve: 6 }, { hold: 40 }, { enter: 10, hold: 10, leave: 10, curve: -6 }, { hold: 10 }, { hold: 20, curve: 1 }],
    autoSigns: { minCurve: 4, lead: 24 },
  });
  const right = track.segments[60 - 24].sprites;
  assert.equal(right.length, 1);
  assert.equal(right[0].sprite, 'sign_right');
  assert.ok(right[0].offset < 0, 'outside of a right bend is the left side');
  const left = track.segments[60 + 30 + 40 - 24].sprites;
  assert.equal(left[0].sprite, 'sign_left');
  assert.ok(left[0].offset > 0);
  const signs = track.segments.flatMap((s) => s.sprites).filter((s) => s.sprite.startsWith('sign'));
  assert.equal(signs.length, 2, 'gentle bends get no sign');
});

// ---- validation -----------------------------------------------------------------------------

const rejects = (definition, pattern) => assert.throws(() => buildTrack(definition), (error) => {
  assert.ok(error instanceof TrackError, `expected TrackError, got ${error}`);
  assert.match(error.message, pattern);
  return true;
});

test('invalid definitions are rejected with a readable message', () => {
  rejects(null, /object/);
  rejects({}, /sections/);
  rejects({ sections: [] }, /sections/);
  rejects(flat({ theme: 'moon' }), /unknown theme "moon"/);
  rejects(flat({ roadWidth: -5 }), /roadWidth/);
  rejects({ sections: [{ enter: -1, hold: 5 }] }, /sections\[0\]\.enter/);
  rejects({ sections: [{ enter: 0, hold: 0, leave: 0 }] }, /length/);
  rejects({ sections: [{ hold: 5, curve: 99 }] }, /curve/);
  rejects({ sections: [{ hold: 5, hill: 'tall' }] }, /hill/);
  rejects({ sections: [{ length: 0 }] }, /length/);
  rejects(flat({ scenery: [{ sprite: 'unicorn' }] }), /unknown sprite "unicorn"/);
  rejects(flat({ scenery: [{ sprite: 'pine', side: 'up' }] }), /side/);
  rejects(flat({ scenery: [{ sprite: 'pine', every: 0 }] }), /every/);
  rejects(flat({ props: [{ sprite: 'pine', at: 1.5, offset: 1 }] }), /props\[0\]\.at/);
});

// ---- shipped tracks -------------------------------------------------------------------------

test('every track listed in tracks/index.json exists and builds', () => {
  const index = read('tracks/index.json');
  assert.ok(index.tracks.some((t) => t.id === index.default), 'default track is listed');
  for (const entry of index.tracks) {
    assert.ok(existsSync(new URL(`../tracks/${entry.file}`, import.meta.url)), `${entry.file} exists`);
    const definition = read(`tracks/${entry.file}`);
    const track = buildTrack(definition);

    assert.equal(definition.name, entry.name, `${entry.id}: index name matches the track name`);
    assert.ok(track.segments.length >= 1200 && track.segments.length <= 2500, `${entry.id}: lap length ${track.segments.length}`);
    assert.equal(track.segments.at(-1).y2, 0, `${entry.id}: lap closes at ground level`);
    assert.equal(track.segments[0].y1, 0);
    for (let i = 1; i < track.segments.length; i += 1) {
      assert.equal(track.segments[i].y1, track.segments[i - 1].y2);
    }
    const slope = Math.max(...track.segments.map((s) => Math.abs(s.y2 - s.y1))) / LEN;
    assert.ok(slope < 1.2, `${entry.id}: steepest slope ${slope.toFixed(2)} per segment`);
    const sprites = new Set(track.segments.flatMap((s) => s.sprites.map((i) => i.sprite)));
    for (const name of sprites) assert.ok(SPRITE_NAMES.includes(name), `${entry.id}: sprite ${name}`);
    assert.ok(track.segments.slice(0, 30).every((s) => s.curve === 0), `${entry.id}: starts on a straight`);
  }
});

// ---- headings: the direction the road points in, used to move the backdrop --------------------

test('headings add up the bends: flat roads never turn, right bends increase the heading', async () => {
  const { headingAt } = await import('../js/game/track.js');
  const flat = buildTrack({ sections: [{ hold: 400 }] });
  assert.equal(flat.headings.length, flat.segments.length + 1);
  assert.equal(headingAt(flat, 5000), 0);

  const bendy = buildTrack({ sections: [{ hold: 40 }, { enter: 10, hold: 60, leave: 10, curve: 4 }, { hold: 40 }], closeLoop: false });
  assert.equal(bendy.headings[0], 0);
  let previous = 0;
  for (let i = 1; i < bendy.headings.length; i += 1) {
    assert.ok(bendy.headings[i] >= previous - 1e-12, 'a right bend never decreases the heading');
    previous = bendy.headings[i];
  }
  const total = bendy.segments.reduce((sum, segment) => sum + segment.curve / bendy.segmentLength, 0);
  assert.ok(Math.abs(bendy.headings.at(-1) - total) < 1e-9);
  assert.ok(total > 0.5, 'the test bend really turns the road');

  const left = buildTrack({ sections: [{ hold: 20 }, { enter: 10, hold: 30, leave: 10, curve: -4 }], closeLoop: false });
  assert.ok(left.headings.at(-1) < -0.4);
});

test('headingAt is continuous, also across segment borders and the lap seam', async () => {
  const { headingAt } = await import('../js/game/track.js');
  const track = buildTrack(JSON.parse(readFileSync(new URL('../tracks/desert.json', import.meta.url), 'utf8')));
  const step = 37; // not a divisor of the segment length, so every kind of position is covered
  let worst = 0;
  for (let z = -3 * track.length; z < 3 * track.length; z += step) {
    worst = Math.max(worst, Math.abs(headingAt(track, z + step) - headingAt(track, z)));
  }
  // the sharpest bend is below 0.1 rad per segment (200 units)
  assert.ok(worst < (step / track.segmentLength) * 0.1, `largest jump ${worst}`);
});

test('headingAt keeps counting up over laps: a lap adds exactly the total turn of the lap', async () => {
  const { headingAt } = await import('../js/game/track.js');
  const track = buildTrack(JSON.parse(readFileSync(new URL('../tracks/desert.json', import.meta.url), 'utf8')));
  const lapTurn = track.headings[track.segments.length];
  assert.ok(Math.abs(lapTurn) > 1, 'the desert lap turns a lot in total');
  for (const z of [0, 1234, 40000, track.length - 1]) {
    assert.ok(Math.abs(headingAt(track, z + track.length) - headingAt(track, z) - lapTurn) < 1e-9);
    assert.ok(Math.abs(headingAt(track, z - track.length) - headingAt(track, z) + lapTurn) < 1e-9);
  }
  assert.ok(Math.abs(headingAt(track, track.length) - lapTurn) < 1e-9);
});
