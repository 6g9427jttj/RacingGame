// World: everything needed to draw one track (track data, theme, sprites, backdrop, road renderer)
// plus the scrolling state of the backdrop. The race and the track lab both use it.

import { buildTrack, headingAt, loadTrack } from './track.js';
import { ChaseCameraDefaults } from './camera.js';
import { getTheme } from '../render/themes.js';
import { createSprites } from '../render/sprites.js';
import { Background } from '../render/background.js';
import { RoadRenderer, makeView } from '../render/road.js';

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
   * Draws the scene as seen from `position` (the camera's distance along the track).
   *   x         the camera's sideways position on the road, -1 .. 1 = road edges
   *   yaw       how far the view is turned away from the road direction, radians
   *   follow    how much of the car's turning the view takes over (see game/camera.js)
   *   movers    moving things such as other vehicles (see render/road.js)
   *
   * The backdrop is a pure function of position and yaw, with no state that is stepped over time. It
   * shows the direction the view looks in the world: the road's heading at the car (times `follow`,
   * because that is all the camera takes over) plus the view's angle to the road. So it turns with the
   * road when the car follows a bend, turns with the steering on a straight, and stands still when
   * the car drives straight while the road curves away. A theme's `parallax` numbers only spread the
   * layers a little apart to give the picture depth.
   */
  render(ctx, viewport, position, x = 0, yaw = 0, follow = ChaseCameraDefaults.follow, movers = []) {
    const view = makeView(viewport, this.renderer);
    const pixelsPerRadian = view.cameraDepth * view.unit;
    const heading = headingAt(this.track, position + view.playerZ) * follow;
    const pan = Math.tan(yaw);
    this.offsets.sky = (heading * this.theme.skyParallax + pan) * pixelsPerRadian;
    this.theme.hills.forEach((layer, i) => {
      this.offsets.hills[i] = (heading * layer.parallax + pan) * pixelsPerRadian;
    });

    this.renderer.render(ctx, viewport, {
      track: this.track,
      position,
      x,
      yaw,
      theme: this.theme,
      sprites: this.sprites,
      background: this.background,
      offsets: this.offsets,
      movers,
    });
  }
}
