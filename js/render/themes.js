// Colour themes. A track names its theme; the renderer, background and sprites read from it.
// Pure data (no DOM), so it can be validated in tests.
//
// hills: back-to-front silhouette layers drawn on the horizon.
//   color     fill colour
//   min, max  lowest and highest point as a fraction of the sky height (horizon = 0)
//   shape     'rolling' (soft hills) or 'mesa' (flat-topped plateaus)
//   treeline  true: ragged pine silhouettes along the top edge
//   seed      changes the shape
//   parallax  how much of the road's turning this layer follows (1 = as fast as something at infinity
//             would really move; farther layers move less)

export const THEMES = {
  forest: {
    label: 'Pine valley',
    sky: [
      [0, '#2c7be0'],
      [0.6, '#8cc8ff'],
      [1, '#e2f2ff'],
    ],
    sun: { x: 0.72, y: 0.5, radius: 0.1, color: '#fff7d6', glow: 'rgba(255, 246, 205, 0.35)' },
    cloud: 'rgba(255, 255, 255, 0.92)',
    hills: [
      { color: '#8db3d1', min: 0.1, max: 0.5, shape: 'rolling', treeline: false, seed: 3, parallax: 0.3 },
      { color: '#3f7f59', min: 0.02, max: 0.26, shape: 'rolling', treeline: true, seed: 8, parallax: 0.5 },
    ],
    skyParallax: 0.15,
    grass: { light: '#3da34b', dark: '#359443' },
    road: { light: '#5d626a', dark: '#565b63' },
    rumble: { light: '#f1f1f1', dark: '#d23c3c' },
    lane: '#ececec',
    haze: '#d5eaf8',
  },

  desert: {
    label: 'Dune run',
    sky: [
      [0, '#2573c9'],
      [0.55, '#9ecbf2'],
      [1, '#ffe3b8'],
    ],
    sun: { x: 0.3, y: 0.42, radius: 0.14, color: '#fff1c4', glow: 'rgba(255, 214, 150, 0.45)' },
    cloud: 'rgba(255, 244, 232, 0.85)',
    hills: [
      { color: '#d79f78', min: 0.08, max: 0.46, shape: 'mesa', treeline: false, seed: 5, parallax: 0.3 },
      { color: '#c4764a', min: 0.02, max: 0.22, shape: 'rolling', treeline: false, seed: 11, parallax: 0.5 },
    ],
    skyParallax: 0.15,
    grass: { light: '#e2b370', dark: '#d9a762' },
    road: { light: '#6b645f', dark: '#645d58' },
    rumble: { light: '#f4efe6', dark: '#c0452e' },
    lane: '#efe8da',
    haze: '#ffe2bb',
  },
};

export const THEME_NAMES = Object.freeze(Object.keys(THEMES));

export function getTheme(name) {
  const theme = THEMES[name];
  if (!theme) throw new Error(`Unknown theme "${name}". Available: ${THEME_NAMES.join(', ')}`);
  return theme;
}

/** '#rrggbb' to [r, g, b]. */
export function hexToRgb(hex) {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}
