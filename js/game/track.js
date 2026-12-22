// Track data: turns a JSON track definition into a list of road segments.
// The format is documented in docs/TRACK_FORMAT.md.
//
// A track is a closed loop of short segments. Each segment knows its start/end height, how much it
// bends the road, whether it is a "dark" or "light" stripe, and which roadside sprites stand on it.
// The renderer and (later) the car physics both read this same structure.

import { clamp, createRng, mod } from '../core/math.js';
import { THEME_NAMES } from '../render/themes.js';
import { SPRITE_NAMES } from '../render/sprites.js';

export class TrackError extends Error {
  constructor(message) {
    super(`Invalid track: ${message}`);
    this.name = 'TrackError';
  }
}

export const TRACK_DEFAULTS = Object.freeze({
  segmentLength: 200, // world units along the road per segment
  roadWidth: 3200, // full width of the road in world units
  rumbleLength: 3, // segments per light/dark stripe
  lanes: 3,
  laps: 3, // laps in a race
  seed: 1,
  theme: 'forest',
  closeLoop: true, // add a final climb/descent so the lap ends at the height it started
});

const MAX_CURVE = 12;
const MAX_HILL = 150;

const easeIn = (a, b, t) => a + (b - a) * t * t;
const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);

function isInt(value) {
  return Number.isInteger(value) && value >= 0;
}

function normalizeSection(section, index) {
  const where = `sections[${index}]`;
  if (typeof section !== 'object' || section === null) throw new TrackError(`${where} must be an object`);

  let { enter, hold, leave } = section;
  if (section.length !== undefined) {
    if (!isInt(section.length) || section.length < 1) throw new TrackError(`${where}.length must be a whole number >= 1`);
    enter = Math.round(section.length * 0.25);
    leave = Math.round(section.length * 0.25);
    hold = section.length - enter - leave;
  }
  enter ??= 0;
  hold ??= 0;
  leave ??= 0;
  for (const [key, value] of Object.entries({ enter, hold, leave })) {
    if (!isInt(value)) throw new TrackError(`${where}.${key} must be a whole number >= 0`);
  }
  if (enter + hold + leave < 1) throw new TrackError(`${where} needs a length (or enter/hold/leave) of at least 1`);

  const curve = section.curve ?? 0;
  const hill = section.hill ?? 0;
  if (!Number.isFinite(curve) || Math.abs(curve) > MAX_CURVE) {
    throw new TrackError(`${where}.curve must be a number between -${MAX_CURVE} and ${MAX_CURVE}`);
  }
  if (!Number.isFinite(hill) || Math.abs(hill) > MAX_HILL) {
    throw new TrackError(`${where}.hill must be a number between -${MAX_HILL} and ${MAX_HILL}`);
  }
  return { enter, hold, leave, curve, hill };
}

function checkSprite(name, where) {
  if (!SPRITE_NAMES.includes(name)) {
    throw new TrackError(`${where}: unknown sprite "${name}" (available: ${SPRITE_NAMES.join(', ')})`);
  }
}

function normalize(definition) {
  if (typeof definition !== 'object' || definition === null) throw new TrackError('definition must be an object');
  const options = { ...TRACK_DEFAULTS, ...definition };

  if (!THEME_NAMES.includes(options.theme)) {
    throw new TrackError(`unknown theme "${options.theme}" (available: ${THEME_NAMES.join(', ')})`);
  }
  for (const key of ['segmentLength', 'roadWidth', 'rumbleLength', 'lanes']) {
    if (!Number.isFinite(options[key]) || options[key] <= 0) throw new TrackError(`${key} must be a positive number`);
  }
  if (!Number.isInteger(options.rumbleLength) || !Number.isInteger(options.lanes)) {
    throw new TrackError('rumbleLength and lanes must be whole numbers');
  }
  if (!Number.isInteger(options.laps) || options.laps < 1 || options.laps > 20) {
    throw new TrackError('laps must be a whole number between 1 and 20');
  }
  if (!Array.isArray(options.sections) || options.sections.length === 0) {
    throw new TrackError('sections must be a non-empty array');
  }
  options.sections = options.sections.map(normalizeSection);

  options.scenery = options.scenery ?? [];
  options.props = options.props ?? [];
  if (!Array.isArray(options.scenery) || !Array.isArray(options.props)) {
    throw new TrackError('scenery and props must be arrays');
  }
  options.scenery.forEach((rule, i) => {
    checkSprite(rule.sprite, `scenery[${i}]`);
    if (rule.every !== undefined && (!Number.isInteger(rule.every) || rule.every < 1)) {
      throw new TrackError(`scenery[${i}].every must be a whole number >= 1`);
    }
    if (rule.side !== undefined && !['both', 'left', 'right'].includes(rule.side)) {
      throw new TrackError(`scenery[${i}].side must be "both", "left" or "right"`);
    }
  });
  options.props.forEach((prop, i) => {
    checkSprite(prop.sprite, `props[${i}]`);
    if (!isInt(prop.at)) throw new TrackError(`props[${i}].at must be a whole segment number`);
    if (!Number.isFinite(prop.offset)) throw new TrackError(`props[${i}].offset must be a number`);
  });
  return options;
}

function addScenery(segments, options, sectionStarts) {
  const count = segments.length;
  const rng = createRng(options.seed);

  for (const rule of options.scenery) {
    const from = clamp(rule.from ?? 0, 0, count - 1);
    const to = clamp(rule.to ?? count - 1, from, count - 1);
    const every = rule.every ?? 4;
    const chance = rule.chance ?? 1;
    const offset = rule.offset ?? 1.3;
    const spread = rule.spread ?? 1;
    const scaleMin = rule.scaleMin ?? 1;
    const scaleMax = rule.scaleMax ?? scaleMin;
    const jitter = rule.jitter ?? Math.floor(every / 2);
    const sides = rule.side === 'left' ? [-1] : rule.side === 'right' ? [1] : [-1, 1];

    for (let i = from; i <= to; i += every) {
      for (const side of sides) {
        // Always consume the same random numbers so edits to one rule do not reshuffle the others
        // more than necessary, and skipped slots stay deterministic.
        const roll = rng();
        const distance = offset + rng() * spread;
        const scale = scaleMin + rng() * (scaleMax - scaleMin);
        const shift = Math.floor(rng() * (jitter + 1));
        if (roll > chance) continue;
        const target = Math.min(count - 1, i + shift);
        segments[target].sprites.push({ sprite: rule.sprite, offset: side * distance, scale });
      }
    }
  }

  for (const prop of options.props) {
    if (prop.at >= count) continue;
    segments[prop.at].sprites.push({ sprite: prop.sprite, offset: prop.offset, scale: prop.scale ?? 1 });
  }

  if (options.autoSigns) {
    const minCurve = options.autoSigns.minCurve ?? 3;
    const lead = options.autoSigns.lead ?? 24;
    for (const start of sectionStarts) {
      const curve = start.curve;
      if (Math.abs(curve) < minCurve) continue;
      const at = Math.max(0, start.index - lead);
      // The sign stands on the outside of the bend and points the way the road turns.
      segments[at].sprites.push({
        sprite: curve > 0 ? 'sign_right' : 'sign_left',
        offset: curve > 0 ? -1.2 : 1.2,
        scale: 1,
      });
    }
  }
}

/** Builds a track object from a JSON definition. Throws TrackError with a readable message. */
export function buildTrack(definition) {
  const options = normalize(definition);
  const { segmentLength: len, rumbleLength } = options;
  const segments = [];
  const sectionStarts = [];
  let lastY = 0;

  const add = (curve, y2) => {
    const index = segments.length;
    segments.push({
      index,
      z: index * len,
      y1: lastY,
      y2,
      curve,
      dark: Math.floor(index / rumbleLength) % 2 === 1,
      sprites: [],
    });
    lastY = y2;
  };

  const addRoad = (enter, hold, leave, curve, endY) => {
    const startY = lastY;
    const total = enter + hold + leave;
    let done = 0;
    for (let n = 0; n < enter; n += 1) {
      done += 1;
      add(easeIn(0, curve, (n + 1) / enter), easeInOut(startY, endY, done / total));
    }
    for (let n = 0; n < hold; n += 1) {
      done += 1;
      add(curve, easeInOut(startY, endY, done / total));
    }
    for (let n = 0; n < leave; n += 1) {
      done += 1;
      add(easeInOut(curve, 0, (n + 1) / leave), easeInOut(startY, endY, done / total));
    }
  };

  for (const section of options.sections) {
    sectionStarts.push({ index: segments.length, curve: section.curve });
    addRoad(section.enter, section.hold, section.leave, section.curve, lastY + section.hill * len);
  }

  if (options.closeLoop && Math.abs(lastY) > 1e-6) {
    // About a 1:4 average grade keeps the return slope drivable.
    const n = clamp(Math.ceil((Math.abs(lastY) / len) * 4), 20, 200);
    const third = Math.floor(n / 3);
    addRoad(third, n - 2 * third, third, 0, 0);
  }

  addScenery(segments, options, sectionStarts);

  // Heading of the road at the start of every segment, in radians (positive = turned right).
  // The renderer bends the road by adding `curve` to the sideways slope once per segment, so one
  // segment turns the road by curve / segmentLength.
  const headings = new Float64Array(segments.length + 1);
  for (let i = 0; i < segments.length; i += 1) headings[i + 1] = headings[i] + segments[i].curve / len;

  return {
    name: options.name ?? 'Untitled',
    theme: options.theme,
    segmentLength: len,
    roadWidth: options.roadWidth,
    rumbleLength,
    lanes: options.lanes,
    laps: options.laps,
    segments,
    length: segments.length * len,
    headings,
  };
}

/** The segment that contains distance `z` along the track (wraps around the loop). */
export function findSegment(track, z) {
  return track.segments[Math.floor(mod(z, track.length) / track.segmentLength)];
}

/** Road height at distance `z` along the track. */
export function heightAt(track, z) {
  const segment = findSegment(track, z);
  const t = (mod(z, track.length) - segment.z) / track.segmentLength;
  return segment.y1 + (segment.y2 - segment.y1) * t;
}

/**
 * Direction of the road at distance `z`, in radians, accumulated along the whole drive: it keeps
 * counting up (or down) lap after lap, so it can feed anything that must turn smoothly with the
 * road, such as the sky. A right bend increases it.
 */
export function headingAt(track, z) {
  const laps = Math.floor(z / track.length);
  const local = z - laps * track.length;
  const index = Math.min(track.segments.length - 1, Math.floor(local / track.segmentLength));
  const segment = track.segments[index];
  const fraction = (local - segment.z) / track.segmentLength;
  const lapTurn = track.headings[track.segments.length];
  return laps * lapTurn + track.headings[index] + (segment.curve / track.segmentLength) * fraction;
}

export async function loadTrack(url) {
  const response = await fetch(url);
  if (!response.ok) throw new TrackError(`could not load ${url} (HTTP ${response.status})`);
  let definition;
  try {
    definition = await response.json();
  } catch {
    throw new TrackError(`${url} is not valid JSON`);
  }
  return buildTrack(definition);
}
