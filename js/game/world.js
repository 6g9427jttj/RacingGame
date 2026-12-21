// World: everything needed to draw one track (track data, theme, sprites, backdrop, road renderer)
// plus the scrolling state of the backdrop. The race and the track lab both use it.

import { buildTrack, findSegment, loadTrack } from './track.js';
import { getTheme } from '../render/themes.js';
import { createSprites } from '../render/sprites.js';
import { Background } from '../render/background.js';
import { RoadRenderer } from '../render/road.js';

/** Folder that holds the track JSON files (resolved from this module so it works from any page). */
export const TRACKS_URL = new URL('../../tracks/', import.meta.url);

export async function loadTrackIndex() {
  const response = await fetch(new URL('index.json', TRACKS_URL));
  if (!response.ok) throw new Error(`Could not load the track list (HTTP ${response.status})`);
  return response.json();
}

/** Loads a track by id (see tracks/index.json). Rejects with a readable error if it is missing or invalid. */
export async function loadWorld(id, options = {}) {
  const index = await loadTrackIndex();
  const wanted = id ?? index.default;
  const entry = index.tracks.find((track) => track.id === wanted);
  if (!entry) {
    const ids = index.tracks.map((track) => track.id).join(', ');
    throw new Error(`Unknown track "${wanted}". Available: ${ids}`);
  }
  const track = await loadTrack(new URL(entry.file, TRACKS_URL));
  track.id = entry.id;
  return new World(track, options);
}

export class World {
  /**
   * @param {object} track a track built by buildTrack()
   * @param {{spriteQuality?: number, renderer?: object}} options
   */
  constructor(track, { spriteQuality = 1.5, renderer = {} } = {}) {
    this.track = track;
    this.theme = getTheme(track.theme);

    const used = new Set();
    for (const segment of track.segments) for (const item of segment.sprites) used.add(item.sprite);
    this.sprites = createSprites([...used], spriteQuality);

    this.background = new Background(this.theme);
    this.renderer = new RoadRenderer(renderer);
    this.offsets = { sky: 0, hills: this.theme.hills.map(() => 0) };
  }

  static fromDefinition(definition, options) {
    return new World(buildTrack(definition), options);
  }

  /**
   * Scrolls the sky and hills sideways while the road bends. Call once per simulation step with the
   * distance driven in that step. Right bends (positive curve) move the scenery to the left.
   */
  advance(position, distance) {
    const segment = findSegment(this.track, position + this.renderer.playerZ);
    const segments = (distance / this.track.segmentLength) * segment.curve;
    this.offsets.sky += this.theme.skySpeed * segments;
    this.theme.hills.forEach((layer, i) => {
      this.offsets.hills[i] += layer.speed * segments;
    });
  }

  render(ctx, viewport, position, x = 0) {
    this.renderer.render(ctx, viewport, {
      track: this.track,
      position,
      x,
      theme: this.theme,
      sprites: this.sprites,
      background: this.background,
      offsets: this.offsets,
    });
  }
}
